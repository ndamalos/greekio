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
//   data/catalog/gr-shows.json     the Series row (also what search filters)
//   data/meta/<shard>.json         { id: meta } for every show, sharded by hash of the id
//   data/streams/<shard>.json      { episode id: streams | { resolve } }, sharded the same way
//   data/tt/<tt id>.json           { "S:E": streams } for shows matched to IMDb
//   data/status.json               per-channel counts and errors, read by /status and the nightly checks
//   configure.html                 the install page
//   assets/                        logo tiles and icon
//
// Streams that depend on where the viewer is (ANT1 on demand, MAD TV via Kick) are
// not resolved here: GitHub's runners are in the US. They become { resolve } markers
// that the Worker looks up at play time, only for viewers in Greece (see worker/).
//
// A small cache (.cache/streams.json, kept between nightly runs) avoids re-fetching
// every episode page each night: entries younger than STREAM_CACHE_DAYS are reused.

const fs = require('fs')
const path = require('path')
const { shardOf } = require('../worker/src/shard')

const ROOT = path.join(__dirname, '..')
const OUT = path.join(ROOT, 'dist')
const CACHE_FILE = path.join(ROOT, '.cache', 'streams.json')
const CACHE_DAYS = Number(process.env.STREAM_CACHE_DAYS || 3)
// Channels left out of the hosted build. ERTFLIX's API refuses GitHub's runners and
// Cloudflare alike (Dec 2026), so it only works in the local server for now.
const SKIP = (process.env.BUILD_SKIP || 'ertflix').split(',').map(s => s.trim()).filter(Boolean)
// Resolved by the Worker at play time (geo-dependent or short-lived URLs).
const WORKER_RESOLVE = ['ant1', 'mad']
const LIMITS = { skai: 2, default: 6 } // requests at a time, per channel
const MAX_SHOWS = Number(process.env.BUILD_MAX_SHOWS || 0) // per channel, 0 = all (for quick test builds)

process.env.AVAILABILITY = 'off'
if (!process.env.BASE_URL) process.env.BASE_URL = 'https://greekio.ndamalos.workers.dev'

const chModule = require('../src/channels')
for (const k of SKIP) {
  const i = chModule.channels.findIndex(c => c.key === k)
  if (i >= 0) chModule.channels.splice(i, 1)
}
const { channels, channelFor, liveItems, liveGroup } = chModule
const addon = require('../src/addon')
const imdb = require('../src/lib/imdb')
const { configurePage } = require('../src/configure')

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

const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`timeout: ${what}`)), ms))])

const cache = (() => { try { return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')) } catch { return {} } })()
const fresh = (e) => e && Date.now() - e.t < CACHE_DAYS * 864e5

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
  write('configure.html', configurePage(addon.manifest, []))

  // Live: every feed, its extras group, and a fixed URL or a resolve marker.
  const live = []
  for (const m of liveItems()) {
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

  // Series: list, then each show's meta and every episode's streams.
  const metaShards = {}
  const streamShards = {}
  const putStream = (id, v) => { const s = shardOf(id); (streamShards[s] = streamShards[s] || {})[id] = v }
  const shows = []
  for (const c of channels.filter(ch => ch.listSeries)) {
    let list = []
    try { list = await withTimeout(c.listSeries(), 10 * 60e3, `${c.key} listSeries`) } catch (e) { err(c.key, `listSeries: ${e.message}`) }
    if (MAX_SHOWS) list = list.slice(0, MAX_SHOWS)
    const limit = LIMITS[c.key] || LIMITS.default
    console.log(`${c.key}: ${list.length} shows`)
    const kept = await pool(list, limit, async (card) => {
      let meta
      try { meta = (await withTimeout(addon.meta({ id: card.id }), 5 * 60e3, `meta ${card.id}`)).meta } catch (e) { err(c.key, `meta ${card.id}: ${e.message}`); return null }
      if (!meta || !Array.isArray(meta.videos)) return null
      const videos = []
      for (const v of meta.videos) {
        if (WORKER_RESOLVE.includes(c.key)) { putStream(v.id, { resolve: c.key }); videos.push(v); continue }
        let streams = []
        try { streams = await withTimeout(episodeStreams(v.id), 60e3, `stream ${v.id}`) } catch (e) { err(c.key, `stream ${v.id}: ${e.message}`) }
        if (streams && streams.length) { putStream(v.id, streams); videos.push(v) } else st(c.key).hiddenEpisodes++
      }
      if (!videos.length) return null
      const m = { ...meta, videos }
      const s = shardOf(m.id); (metaShards[s] = metaShards[s] || {})[m.id] = m
      st(c.key).shows++
      st(c.key).episodes += videos.length
      return card
    })
    shows.push(...kept.filter(Boolean))
  }
  // The Series row uses IMDb ids where matched (one Stremio entry per show).
  write('data/catalog/gr-shows.json', { metas: addon.withImdbIds(shows) })
  for (const [s, v] of Object.entries(metaShards)) write(`data/meta/${s}.json`, v)

  // IMDb-matched shows: tt:S:E -> our streams (same logic as the server's imdbStreams).
  const built = new Set(shows.map(s => s.id))
  const tts = [...new Set(shows.map(s => imdb.imdbFor(s.id)).filter(Boolean))]
  let ttCount = 0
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
    if (Object.keys(out).length) { write(`data/tt/${tt}.json`, out); ttCount++ }
  })
  status.imdbShows = ttCount

  for (const [s, v] of Object.entries(streamShards)) write(`data/streams/${s}.json`, v)
  status.seconds = Math.round((Date.now() - started) / 1000)
  write('data/status.json', status)

  fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true })
  fs.writeFileSync(CACHE_FILE, JSON.stringify(cache))
  const total = Object.values(status.channels).reduce((n, c) => n + c.shows, 0)
  console.log(JSON.stringify({ shows: total, imdbShows: ttCount, live: live.length, seconds: status.seconds }))
  for (const [k, c] of Object.entries(status.channels)) console.log(`${k}: ${c.shows} shows, ${c.episodes} episodes, ${c.live || 0} live, ${c.errors.length} errors${c.errors[0] ? ' (first: ' + c.errors[0] + ')' : ''}`)
}

// tt:S:E -> our streams for the same episode (mirrors imdbStreams in src/addon.js).
// Channels resolved by the Worker get a marker with our episode id instead.
async function episodeStreams (id) {
  let streams = fresh(cache[id]) ? cache[id].s : null
  if (!streams) {
    streams = (await addon.stream({ type: 'series', id })).streams
    cache[id] = { s: streams, t: Date.now() }
  }
  return streams
}

async function resolveTt (id) {
  const [tt, s, e] = id.split(':')
  const { index, total } = await imdb.episodeIndex(tt, Number(s), Number(e))
  if (index < 0) return []
  const out = []
  for (const ourId of imdb.oursFor(tt)) {
    const c = channelFor(ourId)
    if (!c) continue
    const eps = imdb.ourEpisodes((await addon.meta({ id: ourId })).meta || {})
    const ep = eps[index]
    if (!ep || !imdb.countsClose(eps.length, total)) continue
    if (WORKER_RESOLVE.includes(c.key)) { out.push({ resolve: c.key, id: ep.id, title: ep.title }); continue }
    const streams = await episodeStreams(ep.id)
    out.push(...streams.map(st => ({ ...st, description: [ep.title, st.description].filter(Boolean).join('\n') })))
  }
  return out
}

main().catch(e => { console.error(e); process.exit(1) })
