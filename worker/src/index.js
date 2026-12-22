// SPDX-License-Identifier: AGPL-3.0-or-later
// Greekio on Cloudflare Workers. Serves the Stremio add-on from the JSON files the
// nightly build writes (scripts/build-static.js -> dist/), plus:
//   /configure          install page (install options)
//   /status             last build: shows per channel, errors
//   /stats, /stats.json usage counts (password: the STATS_PASSWORD secret)
// Install URLs: /manifest.json, or /<options>/manifest.json (see src/lib/options.js).
// Video never passes through here: streams are links to the broadcasters.

import { shardOf } from './shard.js'
import { resolveMarker } from './resolve.js'
import { record, summary, page, authorised, cleanup } from './stats.js'
import { backupCron } from './backup-cron.js'
import options from '../../src/lib/options.js'
import epgNow from '../../src/lib/epg-now.js'
import geo from '../../src/lib/geo.js'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }

const json = (data, maxAge = 0) => new Response(JSON.stringify(data), {
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': maxAge ? `public, max-age=${maxAge}` : 'no-store', ...CORS }
})

// Data files from the static assets, kept briefly per isolate.
const memo = new Map()
async function data (env, origin, rel) {
  const hit = memo.get(rel)
  if (hit && hit.until > Date.now()) return hit.value
  const r = await env.ASSETS.fetch(new Request(`${origin}/data/${rel}`))
  const value = r.ok ? await r.json() : null
  memo.set(rel, { value, until: Date.now() + 10 * 60e3 })
  if (memo.size > 300) memo.delete(memo.keys().next().value)
  return value
}

const normalise = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// "/kids-el/catalog/tv/gr-live.json" -> { opts: {...}, segment: 'kids-el', rest: '/catalog/tv/gr-live.json' }
function splitOptions (path) {
  const m = path.match(/^\/([^/]+)(\/.*)$/)
  const opts = m && options.parse(m[1])
  return opts ? { opts, segment: m[1], rest: m[2] } : { opts: options.DEFAULTS, segment: '', rest: path }
}

// "search=νησί&skip=0" -> { search: 'νησί', skip: '0' }
function parseExtra (s) {
  const out = {}
  for (const part of (s || '').split('&')) {
    const i = part.indexOf('=')
    if (i > 0) out[decodeURIComponent(part.slice(0, i))] = decodeURIComponent(part.slice(i + 1))
  }
  return out
}

async function manifest (env, origin, opts) {
  const m = await data(env, origin, 'manifest.json')
  const chans = await data(env, origin, 'channels.json')
  const out = chans ? options.manifestFor(m, opts, chans) : { ...m, behaviorHints: { ...m.behaviorHints, configurable: options.isDefault(opts) } }
  return { ...out, logo: `${origin}/assets/greekio.png` }
}

async function catalog (env, origin, type, id, extra, opts, country) {
  if (id === 'gr-live' || id === 'gr-radio') {
    const live = await data(env, origin, 'live.json') || []
    const guide = id === 'gr-live' ? await data(env, origin, 'epg.json') : null
    const blocked = await data(env, origin, 'geo.json')
    return { metas: options.liveFilter(live, opts, id === 'gr-radio' ? 'radio' : 'live').map(f => geo.noteMeta(epgNow.withNow(f.meta, guide, opts.lang), blocked, country, opts.lang)), cacheMaxAge: 300 }
  }
  if (id.startsWith('gr-shows') || id === 'gr-search') {
    const { metas = [], channels = [] } = await data(env, origin, 'catalog/gr-shows.json') || {}
    const shows = metas.map((meta, i) => ({ meta, ch: channels[i] || String(meta.id).split(':')[0] }))
    return { metas: options.seriesCatalog(id, shows, opts, extra.search), cacheMaxAge: 1800 }
  }
  if (id === 'gr-movies') {
    const { metas = [], channels = [] } = await data(env, origin, 'catalog/gr-movies.json') || {}
    const films = metas.map((meta, i) => ({ meta, ch: channels[i] || String(meta.id).split(':')[0] }))
    return { metas: options.movieCatalog(films, opts, extra.search), cacheMaxAge: 1800 }
  }
  return { metas: [], cacheMaxAge: 1800 }
}

async function meta (env, origin, id, opts, country) {
  const shard = await data(env, origin, `meta/${shardOf(id)}.json`) || {}
  if (shard[id]) return { meta: shard[id], cacheMaxAge: 1800 }
  const live = (await data(env, origin, 'live.json') || []).find(f => f.meta.id === id)
  if (!live) return { meta: null, cacheMaxAge: 1800 }
  // Live tiles: "Now / Next" from the guide, so a short cache.
  const m = epgNow.withNow(live.meta, await data(env, origin, 'epg.json'), opts.lang)
  return { meta: geo.noteMeta(m, await data(env, origin, 'geo.json'), country, opts.lang), cacheMaxAge: 300 }
}

async function expand (list, id, country) {
  const out = []
  for (const s of list) out.push(...(s && s.resolve ? await resolveMarker(s, id, country) : [s]))
  return out
}

async function stream (env, origin, type, id, country, opts) {
  const r = await rawStream(env, origin, type, id, country)
  const streams = geo.noteStreams(options.filterQuality(r.streams, opts), id, await data(env, origin, 'geo.json'), country, opts.lang)
  // ANT1 episode abroad: say why there's nothing to play.
  if (r.ant1 && geo.outside('GR', country)) streams.push(geo.ant1Notice(opts.lang))
  return { cacheMaxAge: r.cacheMaxAge, streams }
}

const isAnt1 = (s) => !!s && s.resolve === 'ant1'

async function rawStream (env, origin, type, id, country) {
  if (type === 'tv') {
    const f = (await data(env, origin, 'live.json') || []).find(x => x.meta.id === id)
    if (!f) return { streams: [], cacheMaxAge: 60 }
    return { streams: f.resolve ? await resolveMarker(f, id, country) : f.streams, cacheMaxAge: 60 }
  }
  const tt = id.match(/^(tt\d+):(\d+):(\d+)$/)
  if (tt) {
    const map = await data(env, origin, `tt/${tt[1]}.json`)
    const list = map && map[`${tt[2]}:${tt[3]}`]
    return { streams: list ? await expand(list, id, country) : [], cacheMaxAge: 3600, ant1: !!list && list.some(isAnt1) }
  }
  const v = (await data(env, origin, `streams/${shardOf(id)}.json`) || {})[id]
  if (!v) return { streams: [], cacheMaxAge: 600 }
  return { streams: Array.isArray(v) ? v : await resolveMarker(v, id, country), cacheMaxAge: Array.isArray(v) ? 3600 : 600, ant1: isAnt1(v) }
}

// What a play counts as in the stats: the channel key, or "imdb".
const playKey = (type, id) => type === 'tv' ? id : (id.startsWith('tt') ? 'imdb' : id.split(':')[0])

async function handle (req, env, ctx) {
  const url = new URL(req.url)
  const origin = url.origin
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  let path = url.pathname

  if (path.startsWith('/assets/')) return env.ASSETS.fetch(req)
  if (path === '/' ) return Response.redirect(`${origin}/configure`, 302)

  const { opts, segment, rest } = splitOptions(path)
  path = rest

  // The page reads any options already in its own URL (/<options>/configure).
  if (path === '/configure' || path === '/configure/') {
    const r = await env.ASSETS.fetch(new Request(`${origin}/configure.html`))
    return new Response(await r.text(), { headers: { 'content-type': 'text/html; charset=utf-8' } })
  }
  if (path === '/status' || path === '/status.json') return json(await data(env, origin, 'status.json'))
  if (path === '/stats' || path === '/stats.json') {
    if (!authorised(req, env)) return new Response('Password needed', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="Greekio stats"' } })
    if (!env.DB) return new Response('No stats database', { status: 503 })
    const s = await summary(env)
    if (path === '/stats.json') return json({ ...s, status: await data(env, origin, 'status.json') })
    return new Response(page(s, await data(env, origin, 'status.json')), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
  }

  if (path === '/manifest.json') {
    ctx.waitUntil(record(env, req, 'install', segment || 'default'))
    return json(await manifest(env, origin, opts), 3600)
  }

  // /<resource>/<type>/<id>[/<extra>].json
  const m = path.match(/^\/(catalog|meta|stream)\/([^/]+)\/([^/]+?)(?:\/([^/]+?))?\.json$/)
  if (!m) return json({ error: 'not found' }, 0)
  const [, resource, type, rawId, rawExtra] = m
  const id = decodeURIComponent(rawId)
  const country = req.cf && req.cf.country
  let body
  if (resource === 'catalog') {
    const extra = parseExtra(rawExtra)
    body = await catalog(env, origin, type, id, extra, opts, country)
    ctx.waitUntil(record(env, req, extra.search ? 'search' : null, extra.search ? normalise(extra.search).trim() : null))
  } else if (resource === 'meta') {
    body = await meta(env, origin, id, opts, country)
  } else {
    body = await stream(env, origin, type, id, country, opts)
    // Only a lookup that found a stream is a play (the ANT1 notice isn't one); the rest
    // still count the visitor.
    ctx.waitUntil(record(env, req, body.streams.some(s => !geo.isNotice(s)) ? 'play' : null, playKey(type, id)))
  }
  return json(body, body.cacheMaxAge || 0)
}

export default {
  async fetch (req, env, ctx) {
    try {
      return await handle(req, env, ctx)
    } catch (e) {
      console.log('error', req.url, e.stack || e.message)
      return json({ error: 'internal error' })
    }
  },
  async scheduled (event, env) {
    if (event.cron === '17 2 * * *') await cleanup(env)
    // Starts the nightly build if GitHub's own schedule skipped it.
    try {
      console.log('backup cron', event.cron, await backupCron(event.cron, env))
    } catch (e) {
      console.log('backup cron error', e.message)
    }
  }
}
