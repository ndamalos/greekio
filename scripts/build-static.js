// SPDX-License-Identifier: AGPL-3.0-or-later
// Static build for hosting: runs the add-on's own handlers (src/addon.js) once over
// every channel and writes the answers as JSON files to dist/, which the Cloudflare
// Worker in worker/ serves (see AGENTS.md, "Hosting").
//
//   BASE_URL=https://greekio.ndamalos.workers.dev node scripts/build-static.js
//
// Output (dist/):
//   data/manifest.json             the manifest (the Worker adds logo and config per install)
//   data/live.json                 every live feed: meta, extras group, and url or resolve
//   data/channels.json             [{ key, name, series, main }] built, in row order
//   data/catalog/gr-shows.json     every show for the Series rows and search, with each one's channel
//   data/catalog/gr-movies.json    every film for the Films row and search, with each one's channel
//   data/meta/<shard>.json         { id: meta } for every show and film, sharded by hash of the id
//   data/streams/<shard>.json      { episode or film id: streams | { resolve } }, sharded the same way
//   data/tt/<tt id>.json           { "S:E": streams } for shows matched to IMDb
//   data/geo.json                  { live, hosts }: streams that refuse viewers outside Greece (geo-probe.js)
//   data/status.json               per-channel counts and errors, read by /status and the nightly checks
//   catalog/, meta/, _headers      ready-made answers for default installs, served without the
//                                  Worker (scripts/static-answers.js)
//   configure.html                 the install page
//   assets/                        logo tiles and icon
//
// Streams that depend on where the viewer is (ANT1 on demand, MAD TV via Kick) are
// not resolved here: GitHub's runners are in the US. They become { resolve } markers
// that the Worker looks up at play time, only for viewers in Greece (see worker/).
//
// A small cache (.cache/streams.json, kept between nightly runs) avoids re-fetching
// every episode page each night: entries younger than STREAM_CACHE_DAYS are reused.
// It also keeps each show's last good meta (`meta:<id>`, up to 14 days) for shows that
// can't be refreshed in time, and each channel's last good show list (`list:<key>`) for
// nights when the site or API doesn't answer (scripts/last-good.js).
// The first full build takes longer than one night allows (MEGA alone has thousands
// of episodes), so lookups stop after BUILD_BUDGET_MIN and the cache fills up over
// the next nights; it is saved every 5 minutes so a cut-off job keeps its progress.

const fs = require('fs')
const path = require('path')
const { shardOf } = require('../worker/src/shard')

const ROOT = path.join(__dirname, '..')
const OUT = path.join(ROOT, 'dist')
const CACHE_FILE = path.join(ROOT, '.cache', 'streams.json')
const CACHE_DAYS = Number(process.env.STREAM_CACHE_DAYS || 7)
// Minutes of lookups before the build stops fetching and writes what it has (the
// nightly job has a 120-minute limit, which also covers the deploy).
const BUDGET_MIN = Number(process.env.BUILD_BUDGET_MIN || 75)
// Channels left out of the hosted build. ERTFLIX's API refuses GitHub's runners and
// Cloudflare alike (Dec 2026), so the build reads data/ertflix-snapshot.json instead
// (npm run ertflix-snapshot, run in Greece and committed); without that file it is skipped.
const HAS_ERTFLIX_SNAPSHOT = fs.existsSync(path.join(ROOT, 'data', 'ertflix-snapshot.json'))
if (HAS_ERTFLIX_SNAPSHOT && !process.env.ERTFLIX_SOURCE) process.env.ERTFLIX_SOURCE = 'snapshot'
const SKIP = (process.env.BUILD_SKIP ?? (HAS_ERTFLIX_SNAPSHOT ? '' : 'ertflix')).split(',').map(s => s.trim()).filter(Boolean)
// Resolved by the Worker at play time (geo-dependent or short-lived URLs).
const WORKER_RESOLVE = ['ant1', 'mad']
// Live feeds left out of the hosted build. MAD TV: the Worker gets Kick's playlist
// URL, but it never starts in Stremio or Nuvio (Dec 2026), so it stays hidden.
const HIDE_LIVE = (process.env.BUILD_HIDE_LIVE ?? 'mad:live').split(',').map(s => s.trim()).filter(Boolean)
// Requests at a time, per channel. antenna.gr's robots.txt asks for 20 s between
// requests (lib/robots.js keeps to it), so ANT1 goes one show at a time.
const LIMITS = { skai: 2, ant1: 1, default: 8 }
const META_KEEP_DAYS = 14 // last good show lists, metas and streams stand in this long when they can't be refreshed
const MAX_SHOWS = Number(process.env.BUILD_MAX_SHOWS || 0) // per channel, 0 = all (for quick test builds)
const IMDB_NEW_MAX = Number(process.env.IMDB_NEW_MAX || 30) // new shows matched to IMDb per night
const IMDB_RETRY_DAYS = Number(process.env.IMDB_RETRY_DAYS || 14) // retry an unmatched new show after this
const POSTER_CACHE_DAYS = Number(process.env.POSTER_CACHE_DAYS || 30) // recheck each poster's real format after this

process.env.AVAILABILITY = 'off'
if (!process.env.YOUTUBE_CACHE_FILE) process.env.YOUTUBE_CACHE_FILE = path.join(ROOT, '.cache', 'youtube.json') // one listing for the day's builds (quota)
process.env.EPG = 'off' // the build writes data/epg.json itself; no background refresh
if (!process.env.BASE_URL) process.env.BASE_URL = 'https://greekio.ndamalos.workers.dev'

const chModule = require('../src/channels')
for (const k of SKIP) {
  const i = chModule.channels.findIndex(c => c.key === k)
  if (i >= 0) chModule.channels.splice(i, 1)
}
const { channels, channelFor, liveItems, liveGroup } = chModule
const addon = require('../src/addon')
const imdb = require('../src/lib/imdb')
const poster = require('../src/lib/poster')
const lastGood = require('./last-good')
const geoProbe = require('./geo-probe')
const { configurePage } = require('../src/configure')
const { writeStaticAnswers } = require('./static-answers')

// --- helpers ------------------------------------------------------------------
function write (rel, data) {
  const file = path.join(OUT, rel)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data))
}

// Runs fn over items, at most `limit` at a time.
async function pool (items, limit, fn) {
  const out = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i) }
  }))
  return out
}

// The timer is cleared, or the finished build would wait for it before exiting.
function withTimeout (p, ms, what) {
  let timer
  const late = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`timeout: ${what}`)), ms) })
  return Promise.race([p, late]).finally(() => clearTimeout(timer))
}

const cache = (() => { try { return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')) } catch { return {} } })()
const fresh = (e) => e && Date.now() - e.t < CACHE_DAYS * 864e5
function saveCache () {
  fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true })
  fs.writeFileSync(CACHE_FILE, JSON.stringify(cache))
}
const START = Date.now()
const pastBudget = () => Date.now() - START > BUDGET_MIN * 60e3

// --- build ----------------------------------------------------------------------
async function main () {
  const started = Date.now()
  fs.rmSync(OUT, { recursive: true, force: true })
  fs.cpSync(path.join(ROOT, 'assets'), path.join(OUT, 'assets'), { recursive: true })

  const status = { built: new Date().toISOString(), skipped: SKIP, channels: {} }
  const st = (key) => (status.channels[key] = status.channels[key] || { shows: 0, episodes: 0, hiddenEpisodes: 0, errors: [] })
  const err = (key, msg) => { const s = st(key); if (s.errors.length < 20) s.errors.push(String(msg).slice(0, 300)) }

  // Manifest (the Worker sets logo and the Configure button per install).
  write('data/manifest.json', addon.manifest)

  // Live: every feed, its extras group, and a fixed URL or a resolve marker.
  const live = []
  for (const m of liveItems()) {
    if (HIDE_LIVE.includes(m.id)) continue
    const c = channelFor(m.id)
    const entry = { meta: m, group: liveGroup(m.id) || null }
    if (WORKER_RESOLVE.includes(c.key) && c.key === 'mad') entry.resolve = 'mad'
    else {
      try { entry.streams = await c.getStreams(m.id) } catch (e) { err(c.key, `live ${m.id}: ${e.message}`) }
      if (!entry.streams || !entry.streams.length) { err(c.key, `live ${m.id}: no stream`); continue }
    }
    live.push(entry)
    st(c.key).live = (st(c.key).live || 0) + 1
  }
  write('data/live.json', live)

  // TV guide for "What's on now" on the live tiles (lib/epg.js; the Worker picks now/next).
  const epgErrors = []
  const guide = await require('../src/lib/epg').build(Date.now(), epgErrors).catch(e => { epgErrors.push(e.message); return {} })
  write('data/epg.json', guide)
  status.epg = { channels: Object.keys(guide).length, programmes: Object.values(guide).reduce((n, l) => n + l.length, 0), errors: epgErrors.slice(0, 10) }
  console.log(`epg: ${status.epg.channels} channels, ${status.epg.programmes} programmes, ${epgErrors.length} errors`)

  // Channels in this build (for per-install manifests and the configure page): every
  // channel with series, and live-only channels with at least one feed left.
  const hosted = addon.channelList(channels.filter(c => c.listSeries || live.some(f => channelFor(f.meta.id) === c)))
  write('data/channels.json', hosted)
  write('configure.html', configurePage(addon.manifest, hosted, live.filter(f => f.group === 'radio').map(f => ({ id: f.meta.id.split(':')[1], name: f.meta.name, logo: f.meta.logo }))))

  // Series, per channel and all channels at once (each is a different site):
  // 1. list the shows and fetch each show's meta (episode list), `limit` at a time;
  // 2. look up every episode's streams, `limit` at a time across the whole channel.
  // Lookups stop at the time budget; after that only cached answers are used (even
  // stale ones), and episodes never looked up stay hidden until a later night.
  const metaShards = {}
  const streamShards = {}
  const putStream = (id, v) => { const s = shardOf(id); (streamShards[s] = streamShards[s] || {})[id] = v }
  const shows = []
  const saver = setInterval(saveCache, 5 * 60e3)
  // Films (only ERTFLIX has any, from its snapshot): the Films row, each film's meta and
  // its stream. Films with no stream are left out, like episodes.
  const films = []
  for (const c of channels.filter(ch => ch.listMovies)) {
    let list = []
    try { list = await withTimeout(c.listMovies(), 5 * 60e3, `${c.key} listMovies`) } catch (e) { err(c.key, `listMovies: ${e.message}`) }
    const built = await pool(list, LIMITS[c.key] || LIMITS.default, async (card) => {
      let streams = []
      try { streams = await withTimeout(episodeStreams(card.id), 60e3, `stream ${card.id}`) } catch (e) { err(c.key, `stream ${card.id}: ${e.message}`) }
      if (!streams || !streams.length) { st(c.key).hiddenFilms = (st(c.key).hiddenFilms || 0) + 1; return null }
      let meta = null
      try { meta = (await addon.meta({ id: card.id, type: 'movie' })).meta } catch (e) { err(c.key, `meta ${card.id}: ${e.message}`) }
      if (!meta) return null
      const s = shardOf(meta.id); (metaShards[s] = metaShards[s] || {})[meta.id] = meta
      putStream(card.id, streams)
      st(c.key).films = (st(c.key).films || 0) + 1
      return { meta: card, ch: c.key }
    })
    films.push(...built.filter(Boolean))
    console.log(`${c.key}: ${st(c.key).films || 0} films`)
  }
  // `channels` (same order as metas) lets the Worker leave hidden channels out of the row.
  write('data/catalog/gr-movies.json', { metas: films.map(f => f.meta), channels: films.map(f => f.ch) })

  await Promise.all(channels.filter(ch => ch.listSeries).map(async (c) => {
    let tonight = null
    try { tonight = await withTimeout(c.listSeries(), 10 * 60e3, `${c.key} listSeries`) } catch (e) { err(c.key, `listSeries: ${e.message}`) }
    let { list, kept: keptList } = lastGood.showList(cache, c.key, tonight, META_KEEP_DAYS)
    if (keptList && tonight) err(c.key, 'listSeries: no shows')
    if (keptList) { st(c.key).keptList = true; console.log(`${c.key}: listing failed, using the last good list`) }
    if (MAX_SHOWS) list = list.slice(0, MAX_SHOWS)
    const limit = LIMITS[c.key] || LIMITS.default
    console.log(`${c.key}: ${list.length} shows`)
    // Each show's last good meta is kept in the cache. Shows refreshed longest ago go
    // first; past the time budget, or when a refresh fails, the kept meta stands in, so a
    // slow site (ANT1's crawl delay) refreshes its shows over several nights.
    const kept = (id) => { const e = cache['meta:' + id]; return e && Date.now() - e.t < META_KEEP_DAYS * 864e5 ? e.meta : null }
    list = [...list].sort((a, b) => ((cache['meta:' + a.id] || {}).t || 0) - ((cache['meta:' + b.id] || {}).t || 0))
    const metas = await pool(list, limit, async (card) => {
      const old = kept(card.id)
      if (pastBudget()) {
        st(c.key).skippedShows = (st(c.key).skippedShows || 0) + 1
        return old ? { card, meta: old } : null
      }
      // The site just refused its show list: don't ask it for every show as well.
      if (keptList && old) return { card, meta: old }
      try {
        const meta = (await withTimeout(addon.meta({ id: card.id }), 5 * 60e3, `meta ${card.id}`)).meta
        if (meta && Array.isArray(meta.videos)) { cache['meta:' + card.id] = { t: Date.now(), meta }; return { card, meta } }
        return old ? { card, meta: old } : null
      } catch (e) { err(c.key, `meta ${card.id}: ${e.message}`); return old ? { card, meta: old } : null }
    })
    for (const x of metas) if (x) metaById.set(x.card.id, x.meta)
    const episodes = metas.filter(Boolean).flatMap(({ meta }) => meta.videos)
    const ok = new Set()
    if (WORKER_RESOLVE.includes(c.key)) {
      for (const v of episodes) { putStream(v.id, { resolve: c.key }); ok.add(v.id) }
    } else {
      console.log(`${c.key}: ${episodes.length} episodes to check`)
      await pool(episodes, limit, async (v) => {
        let streams = []
        try { streams = await withTimeout(episodeStreams(v.id), 60e3, `stream ${v.id}`) } catch (e) { err(c.key, `stream ${v.id}: ${e.message}`) }
        if (streams === null) st(c.key).notChecked = (st(c.key).notChecked || 0) + 1
        if (streams && streams.length) { putStream(v.id, streams); ok.add(v.id) } else st(c.key).hiddenEpisodes++
      })
    }
    for (const x of metas) {
      if (!x) continue
      const videos = x.meta.videos.filter(v => ok.has(v.id))
      if (!videos.length) continue
      const m = { ...x.meta, videos }
      const s = shardOf(m.id); (metaShards[s] = metaShards[s] || {})[m.id] = m
      st(c.key).shows++
      st(c.key).episodes += videos.length
      shows.push(x.card)
    }
    console.log(`${c.key}: done after ${Math.round((Date.now() - started) / 60e3)} min`)
  }))
  clearInterval(saver)
  // Keep the channels' order in the Series row.
  const order = new Map(channels.map((c, i) => [c.key, i]))
  shows.sort((a, b) => order.get(channelFor(a.id).key) - order.get(channelFor(b.id).key))
  // Posters some players can't decode (AVIF behind a .jpg name) point at a JPEG copy.
  status.posters = await fixPosters(shows, metaShards, err)
  // New shows get an IMDb match tonight (the committed map only grows when someone runs
  // npm run map-imdb), so they join their Cinemeta entry without waiting for a commit.
  status.imdbNew = await matchNew(shows, metaShards, err)
  // The Series row uses IMDb ids where matched (one Stremio entry per show).
  // `channels` (same order as metas) lets the Worker filter rows by channel; tt ids hide it.
  const keyed = addon.withImdbIdsKeyed(shows)
  write('data/catalog/gr-shows.json', { metas: keyed.map(x => x.meta), channels: keyed.map(x => x.ch) })
  for (const [s, v] of Object.entries(metaShards)) write(`data/meta/${s}.json`, v)

  // IMDb-matched shows: tt:S:E -> our streams (same logic as the server's imdbStreams).
  const built = new Set(shows.map(s => s.id))
  const tts = [...new Set(shows.map(s => imdb.imdbFor(s.id)).filter(Boolean))]
  const ttWritten = []
  await pool(tts, 4, async (tt) => {
    if (!imdb.oursFor(tt).some(id => built.has(id))) return
    let cm
    try { cm = await imdb.cinemeta(tt) } catch (e) { err('imdb', `${tt}: ${e.message}`) }
    if (!cm) return
    const out = {}
    for (const v of imdb.regularEpisodes(cm)) {
      const key = `${v.season}:${v.episode}`
      const id = `${tt}:${key}`
      try {
        const res = await withTimeout(resolveTt(id), 60e3, id)
        if (res.length) out[key] = res
      } catch (e) { err('imdb', `${id}: ${e.message}`) }
    }
    if (Object.keys(out).length) { write(`data/tt/${tt}.json`, out); ttWritten.push(tt) }
  })
  const ttCount = ttWritten.length
  status.imdbShows = ttCount
  // The hosted manifest claims only these tt ids for streams, not every IMDb id: with
  // plain 'tt' every film or episode any user opens in Stremio became a Worker request
  // (free plan: 100k a day), almost all answered with nothing.
  write('data/manifest.json', addon.manifestForTt(addon.manifest, ttWritten))
  // Requests robots.txt disallows (fetched anyway, so nothing is lost) and requests that
  // needed the browser user agent, per site host.
  status.robotsDisallowed = require('../src/lib/robots').report()
  if (staleUsed) status.staleStreams = staleUsed
  status.browserFallback = require('../src/lib/http').fallbackReport()

  for (const [s, v] of Object.entries(streamShards)) write(`data/streams/${s}.json`, v)
  // Streams that refuse this runner (it's in the US): the Worker tells viewers abroad.
  const vod = Object.values(streamShards).flatMap(x => Object.values(x)).filter(Array.isArray).flat().map(x => x.url).filter(Boolean)
  const geo = await withTimeout(geoProbe.probe(live, vod), 5 * 60e3, 'geo probe').catch(e => { console.log(`geo: ${e.message}`); return { live: {}, hosts: {} } })
  write('data/geo.json', geo)
  status.geo = geo
  console.log(`geo: ${JSON.stringify(geo)}`)
  // Last, from the finished data/: the answers Cloudflare serves without the Worker.
  const answers = await writeStaticAnswers(OUT, Object.values(metaShards).flatMap(m => Object.values(m)).map(m => ({ id: m.id, type: m.type || 'series' })))
  status.staticAnswers = answers.files
  for (const f of answers.failed) err('static', f)
  status.seconds = Math.round((Date.now() - started) / 1000)
  write('data/status.json', status)

  saveCache()
  const total = Object.values(status.channels).reduce((n, c) => n + c.shows, 0)
  console.log(JSON.stringify({ shows: total, imdbShows: ttCount, live: live.length, seconds: status.seconds }))
  for (const [k, c] of Object.entries(status.channels)) console.log(`${k}: ${c.shows} shows, ${c.episodes} episodes, ${c.live || 0} live, ${c.errors.length} errors${c.errors[0] ? ' (first: ' + c.errors[0] + ')' : ''}`)
}

// Checks each poster's real format (lib/poster.js) and swaps AVIF/WebP for the site's
// JPEG copy where there is one. Answers are kept in the cache for POSTER_CACHE_DAYS.
async function fixPosters (shows, metaShards, err) {
  const urls = new Set(shows.map(s => s.poster).filter(Boolean))
  for (const shard of Object.values(metaShards)) for (const m of Object.values(shard)) if (m.poster) urls.add(m.poster)
  const out = { checked: 0, replaced: 0, unsafeLeft: 0 }
  const swap = new Map()
  await pool([...urls], 4, async (url) => {
    let e = cache['poster:' + url]
    if (!e || Date.now() - e.t > POSTER_CACHE_DAYS * 864e5) {
      try {
        const r = await withTimeout(poster.safePoster(url), 30e3, `poster ${url}`)
        e = { t: Date.now(), u: r.url, f: r.format }
        cache['poster:' + url] = e
        out.checked++
      } catch (ex) { err('posters', `${url}: ${ex.message}`); return }
    }
    if (e.u !== url) { swap.set(url, e.u); out.replaced++ } else if (poster.UNSAFE.has(e.f)) out.unsafeLeft++
  })
  for (const s of shows) if (swap.has(s.poster)) s.poster = swap.get(s.poster)
  for (const shard of Object.values(metaShards)) for (const m of Object.values(shard)) if (swap.has(m.poster)) m.poster = swap.get(m.poster)
  console.log(`posters: ${urls.size} total, ${out.checked} checked, ${out.replaced} replaced, ${out.unsafeLeft} AVIF/WebP left`)
  return out
}

// Matches shows that neither the committed map nor an earlier night has decided, at most
// IMDB_NEW_MAX a night; a show that found no match is tried again after IMDB_RETRY_DAYS
// (it may have more episodes by then). Results go to .cache/imdb-new.json.
async function matchNew (shows, metaShards, err) {
  const known = imdb.loadNew()
  const due = (id) => {
    if (imdb.committed(id)) return false
    const e = known[id]
    return !e || (e.status !== 'ok' && Date.now() - Date.parse(e.checked || 0) > IMDB_RETRY_DAYS * 864e5)
  }
  const todo = shows.filter(s => due(s.id)).slice(0, IMDB_NEW_MAX)
  let matched = 0
  await pool(todo, 2, async (show) => {
    const meta = (metaShards[shardOf(show.id)] || {})[show.id]
    try {
      const entry = await withTimeout(imdb.resolve(show, channelFor(show.id).key, async () => meta), 2 * 60e3, `imdb ${show.id}`)
      entry.checked = new Date().toISOString().slice(0, 10)
      known[show.id] = entry
      if (entry.status === 'ok') matched++
      console.log(`imdb: ${show.id} "${show.name}" -> ${entry.imdb || '-'} ${entry.status}`)
    } catch (e) { err('imdb', `match ${show.id}: ${e.message}`) }
  })
  if (todo.length) { imdb.saveNew(known); imdb.reload() }
  return { checked: todo.length, matched }
}

// tt:S:E -> our streams for the same episode (mirrors imdbStreams in src/addon.js).
// Channels resolved by the Worker get a marker with our episode id instead.
// Returns null when the episode was never looked up and the time budget is spent.
// When a lookup fails, the last known streams stand in (up to META_KEEP_DAYS).
let staleUsed = 0
async function episodeStreams (id) {
  if (fresh(cache[id])) return cache[id].s
  if (pastBudget()) return cache[id] ? cache[id].s : null
  let streams
  try { streams = (await addon.stream({ type: 'series', id })).streams } catch (e) {
    const old = lastGood.staleStreams(cache, id, META_KEEP_DAYS)
    if (!old) throw e
    staleUsed++
    return old
  }
  // Spread refreshes over the nights: an entry counts as written up to half the
  // cache period earlier, so not every episode expires on the same night.
  cache[id] = { s: streams, t: Date.now() - Math.random() * CACHE_DAYS * 0.5 * 864e5 }
  return streams
}

// Each show's meta as built above, so matching IMDb episodes needs no second fetch.
const metaById = new Map()

async function resolveTt (id) {
  const [tt, s, e] = id.split(':')
  const out = []
  for (const ourId of imdb.oursFor(tt)) {
    const c = channelFor(ourId)
    if (!c || !metaById.has(ourId)) continue // not in tonight's build
    const ep = await imdb.ourEpisodeFor(tt, Number(s), Number(e), metaById.get(ourId))
    if (!ep) continue
    if (WORKER_RESOLVE.includes(c.key)) { out.push({ resolve: c.key, id: ep.id, title: ep.title }); continue }
    const streams = (await episodeStreams(ep.id)) || []
    out.push(...streams.map(st => ({ ...st, description: [ep.title, st.description].filter(Boolean).join('\n') })))
  }
  return out
}

main().catch(e => { console.error(e); process.exit(1) })
