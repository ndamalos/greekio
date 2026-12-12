// SPDX-License-Identifier: AGPL-3.0-or-later
// Availability index: which episodes, shows and live channels can actually be played.
// It runs in the background, a few requests at a time, and is saved to
// data/availability.json (runtime data, not committed).
//
// - Episode: playable when its channel's getStreams() (or hasStream(), if the module
//   offers one) returns a stream whose url answers (first KB of it loads).
// - Show: hidden only once every episode we list has been checked and none plays,
//   or when it lists no episodes. Unchecked shows stay visible.
// - Live: hidden while its source playlist does not answer.
//
// Refresh: every episode once a day; each show's newest episodes and new ones every hour.
const fs = require('fs')
const path = require('path')
const { UA, uaFetch } = require('./http')

const FILE = path.join(__dirname, '..', '..', 'data', 'availability.json')
const CONCURRENCY = Number(process.env.AVAILABILITY_CONCURRENCY || 2)
const DELAY_MS = 300 // between requests, per worker
const DAY = 24 * 60 * 60 * 1000
const HOUR = 60 * 60 * 1000
const NEWEST = 3 // episodes per show re-checked every hour
const LIVE_EVERY = 15 * 60 * 1000

let state = { shows: {}, live: {} }
try { state = { shows: {}, live: {}, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) } } catch {}
let dirty = false
function save () {
  if (!dirty) return
  fs.mkdirSync(path.dirname(FILE), { recursive: true })
  fs.writeFileSync(FILE, JSON.stringify(state))
  dirty = false
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const now = () => Date.now()

// --- lookups used by the handlers ----------------------------------------------------
// false only when known unplayable; true/undefined otherwise.
function episodePlayable (showId, videoId) {
  const s = state.shows[showId]
  const e = s && s.episodes && s.episodes[videoId]
  return e ? e.ok : undefined
}
function showHidden (showId) {
  const s = state.shows[showId]
  return !!(s && s.complete && s.playable === 0)
}
function liveHidden (id) {
  const l = state.live[id]
  return !!(l && l.ok === false)
}

// Drops episodes known to have no stream from a meta.
function filterMeta (meta) {
  if (!meta || !Array.isArray(meta.videos)) return meta
  return { ...meta, videos: meta.videos.filter(v => episodePlayable(meta.id, v.id) !== false) }
}

// --- checks ------------------------------------------------------------------------
async function hasStream (channel, videoId) {
  if (typeof channel.hasStream === 'function') return !!(await channel.hasStream(videoId))
  const streams = await channel.getStreams(videoId)
  if (!Array.isArray(streams)) return false
  if (streams.some(s => s && (s.ytId || s.infoHash))) return true
  for (const s of streams) if (s && s.url && await urlWorks(s.url, s)) return true
  return false
}

// The url answers: an HLS playlist for .m3u8, otherwise 200/206 on the first KB.
async function urlWorks (url, stream) {
  const headers = { 'User-Agent': UA, Range: 'bytes=0-1023' }
  const extra = stream.behaviorHints && stream.behaviorHints.proxyHeaders && stream.behaviorHints.proxyHeaders.request
  try {
    const r = await uaFetch(url, { headers: { ...headers, ...(extra || {}) }, signal: AbortSignal.timeout(15000) })
    if (!(r.status === 200 || r.status === 206)) { await r.body?.cancel(); return false }
    if (/\.m3u8(\?|$)/i.test(url)) return (await r.text()).includes('#EXTM3U')
    await r.body?.cancel()
    return true
  } catch { return false }
}

function summarise (showId, videos) {
  const s = state.shows[showId]
  const ids = new Set(videos.map(v => v.id))
  for (const id of Object.keys(s.episodes)) if (!ids.has(id)) delete s.episodes[id] // gone from the site
  const checked = videos.filter(v => s.episodes[v.id])
  s.total = videos.length
  s.checkedCount = checked.length
  s.playable = checked.filter(v => s.episodes[v.id].ok).length
  s.complete = checked.length === videos.length
  dirty = true
}

// Quick pass: only the episode list. Shows that list no episodes are settled at once.
async function sweepShow (channel, show) {
  const s = state.shows[show.id] = state.shows[show.id] || { episodes: {} }
  s.name = show.name
  s.channel = channel.key
  let meta
  try { meta = await channel.getMeta(show.id) } catch (e) { s.error = e.message; return }
  const videos = (meta && meta.videos) || []
  if (!videos.length) { s.metaChecked = now(); summarise(show.id, videos) }
}

async function checkShow (channel, show) {
  const s = state.shows[show.id] = state.shows[show.id] || { episodes: {} }
  s.name = show.name
  s.channel = channel.key
  let meta
  try { meta = await channel.getMeta(show.id) } catch (e) { s.error = e.message; return }
  const videos = (meta && meta.videos) || []
  s.metaChecked = now()
  if (!videos.length) { summarise(show.id, videos); return }
  // Newest = last in the list when the list is oldest-first, which is the convention.
  const newest = new Set(videos.slice(-NEWEST).map(v => v.id))
  const due = videos.filter(v => {
    const e = s.episodes[v.id]
    if (!e) return true
    return now() - e.t > (newest.has(v.id) ? HOUR : DAY)
  })
  for (const v of due) {
    let ok
    try { ok = await hasStream(channel, v.id) } catch { ok = null }
    if (ok !== null) s.episodes[v.id] = { ok, t: now() }
    await sleep(DELAY_MS)
  }
  summarise(show.id, videos)
}

async function probe (url) {
  try {
    const r = await uaFetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) })
    // Radio is an endless audio stream: the answer's type is enough, never read the body.
    if (/^audio\//i.test(r.headers.get('content-type') || '')) { await r.body?.cancel(); return r.ok }
    return r.ok && (await r.text()).includes('#EXTM3U')
  } catch { return false }
}

async function checkLive ({ channels, liveItems }) {
  for (const m of liveItems()) {
    const c = channels.find(ch => m.id.startsWith(ch.key + ':'))
    if (!c) continue
    let ok = false
    try {
      const [st] = await c.getStreams(m.id)
      const url = st && st.url
      ok = !!url && await probe(url)
    } catch {}
    state.live[m.id] = { ok, t: now(), name: m.name }
    dirty = true
  }
}

// --- background loop -----------------------------------------------------------------
let running = false
async function cycle (deps) {
  const jobs = []
  for (const c of deps.channels) {
    if (!c.listSeries) continue
    const shows = await c.listSeries().catch(() => [])
    for (const show of shows) jobs.push({ c, show })
  }
  // Pass 1 (first run only): episode lists, so empty shows drop out quickly.
  const unseen = jobs.filter(j => !state.shows[j.show.id])
  await runAll(unseen.map(j => () => sweepShow(j.c, j.show)))
  save()
  // Pass 2: episodes. Never-checked shows first, then the least recently checked.
  jobs.sort((a, b) => ((state.shows[a.show.id] || {}).metaChecked || 0) - ((state.shows[b.show.id] || {}).metaChecked || 0))
  await runAll(jobs.map(({ c, show }) => () => checkShow(c, show).catch(e => console.error('availability', show.id, e.message))))
  save()
}

async function runAll (tasks) {
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (tasks.length) {
      await tasks.shift()().catch(() => {})
      if (now() - lastSave > 30000) { save(); lastSave = now() }
    }
  }))
}
let lastSave = now()

function start (deps) {
  if (running) return
  running = true
  setInterval(save, 30000).unref()
  const liveLoop = async () => { await checkLive(deps).catch(() => {}); save(); setTimeout(liveLoop, LIVE_EVERY).unref() }
  liveLoop()
  const showLoop = async () => {
    const t0 = now()
    await cycle(deps).catch(e => console.error('availability cycle:', e.message))
    const s = stats()
    console.log(`availability: ${s.shows.checked}/${s.shows.total} shows checked, ${s.shows.hidden} hidden; ${s.episodes.playable}/${s.episodes.checked} episodes playable`)
    setTimeout(showLoop, Math.max(0, HOUR - (now() - t0))).unref()
  }
  showLoop()
}

function stats (st = state) {
  const shows = Object.entries(st.shows)
  const eps = shows.flatMap(([, s]) => Object.values(s.episodes || {}))
  return {
    shows: {
      total: shows.length,
      checked: shows.filter(([, s]) => s.complete).length,
      hidden: shows.filter(([, s]) => s.complete && s.playable === 0).length
    },
    episodes: { checked: eps.length, playable: eps.filter(e => e.ok).length },
    live: { total: Object.keys(st.live).length, down: Object.values(st.live).filter(l => !l.ok).length },
    hiddenShows: shows.filter(([, s]) => s.complete && s.playable === 0).map(([id, s]) => `${id} "${s.name}"`),
    downLive: Object.entries(st.live).filter(([, l]) => !l.ok).map(([id, l]) => `${id} "${l.name}"`)
  }
}

module.exports = { FILE, start, stats, filterMeta, episodePlayable, showHidden, liveHidden }
