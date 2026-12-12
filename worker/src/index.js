// SPDX-License-Identifier: AGPL-3.0-or-later
// Greekio on Cloudflare Workers. Serves the Stremio add-on from the JSON files the
// nightly build writes (scripts/build-static.js -> dist/), plus:
//   /configure          install page (optional extras)
//   /status             last build: shows per channel, errors
//   /stats, /stats.json usage counts (password: the STATS_PASSWORD secret)
// Install URLs: /manifest.json, or /<extras>/manifest.json (see src/lib/extras.js).
// Video never passes through here: streams are links to the broadcasters.

import { shardOf } from './shard.js'
import { resolveMarker } from './resolve.js'
import { record, summary, page, authorised, cleanup } from './stats.js'
import extras from '../../src/lib/extras.js'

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

// "/kids-cyprus/catalog/tv/gr-live.json" -> { picked: ['kids','cyprus'], rest: '/catalog/tv/gr-live.json' }
function splitExtras (path) {
  const m = path.match(/^\/([^/]+)(\/.*)$/)
  const keys = m && extras.parse(m[1])
  return keys ? { picked: keys, segment: m[1], rest: m[2] } : { picked: [], segment: '', rest: path }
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

async function manifest (env, origin, picked) {
  const m = await data(env, origin, 'manifest.json')
  const out = { ...m, logo: `${origin}/assets/greekio.png` }
  if (picked.length) out.behaviorHints = { ...m.behaviorHints, configurable: false }
  return out
}

async function catalog (env, origin, type, id, extra, picked) {
  if (id === 'gr-live') {
    const live = await data(env, origin, 'live.json') || []
    return { metas: live.filter(f => !f.group || picked.includes(f.group)).map(f => f.meta), cacheMaxAge: 300 }
  }
  if (id === 'gr-shows') {
    const { metas = [] } = await data(env, origin, 'catalog/gr-shows.json') || {}
    if (!extra.search) return { metas, cacheMaxAge: 1800 }
    const q = normalise(extra.search)
    return { metas: metas.filter(m => normalise(m.name).includes(q)), cacheMaxAge: 1800 }
  }
  return { metas: [], cacheMaxAge: 1800 } // movies: search only, none in the hosted build yet
}

async function meta (env, origin, id) {
  const shard = await data(env, origin, `meta/${shardOf(id)}.json`) || {}
  if (shard[id]) return { meta: shard[id], cacheMaxAge: 1800 }
  const live = (await data(env, origin, 'live.json') || []).find(f => f.meta.id === id)
  return { meta: live ? live.meta : null, cacheMaxAge: 1800 }
}

async function expand (list, id, country) {
  const out = []
  for (const s of list) out.push(...(s && s.resolve ? await resolveMarker(s, id, country) : [s]))
  return out
}

async function stream (env, origin, type, id, country) {
  if (type === 'tv') {
    const f = (await data(env, origin, 'live.json') || []).find(x => x.meta.id === id)
    if (!f) return { streams: [], cacheMaxAge: 60 }
    return { streams: f.resolve ? await resolveMarker(f, id, country) : f.streams, cacheMaxAge: 60 }
  }
  const tt = id.match(/^(tt\d+):(\d+):(\d+)$/)
  if (tt) {
    const map = await data(env, origin, `tt/${tt[1]}.json`)
    const list = map && map[`${tt[2]}:${tt[3]}`]
    return { streams: list ? await expand(list, id, country) : [], cacheMaxAge: 3600 }
  }
  const v = (await data(env, origin, `streams/${shardOf(id)}.json`) || {})[id]
  if (!v) return { streams: [], cacheMaxAge: 600 }
  return { streams: Array.isArray(v) ? v : await resolveMarker(v, id, country), cacheMaxAge: Array.isArray(v) ? 3600 : 600 }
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

  const { picked, segment, rest } = splitExtras(path)
  path = rest

  if (path === '/configure' || path === '/configure/') {
    const r = await env.ASSETS.fetch(new Request(`${origin}/configure.html`))
    let html = await r.text()
    if (picked.length) html = html.replace('</script>', `  for (const k of ${JSON.stringify(picked)}) { const b = f.querySelector('input[value="' + k + '"]'); if (b) b.checked = true }\n  update()\n</script>`)
    return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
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
    return json(await manifest(env, origin, picked), 3600)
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
    body = await catalog(env, origin, type, id, extra, picked)
    ctx.waitUntil(record(env, req, extra.search ? 'search' : null, extra.search ? normalise(extra.search).trim() : null))
  } else if (resource === 'meta') {
    body = await meta(env, origin, id)
  } else {
    body = await stream(env, origin, type, id, country)
    ctx.waitUntil(record(env, req, 'play', playKey(type, id)))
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
  async scheduled (_event, env) {
    await cleanup(env)
  }
}
