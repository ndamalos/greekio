// SPDX-License-Identifier: AGPL-3.0-or-later
// Full episodes that Greek broadcasters post on their own official YouTube channels
// (Dec 2026: Sigma TV posts whole old series such as Ακτή Ονείρων and 7 Ουρανοί,
// Alpha has "Ολόκληρα Επεισόδια" playlists, Open some full shows).
//
// Only the channels listed in CHANNELS, never anyone else's uploads. A series is one of
// the channel's playlists; a playlist counts when most of its public, embeddable videos
// last at least MIN_SECONDS (clips, trailers and news cuts are shorter). Each episode
// plays as a YouTube video (`ytId` stream), which Stremio and Nuvio open in-app.
//
// Listing uses the YouTube Data API v3 with YOUTUBE_API_KEY (a repo Actions secret, used
// by the nightly build). Without the key this module is empty. Quota: about one unit
// per call, roughly 3,000 a listing against the free 10,000 a day (Dec 2026), so
// builds share one listing for LIST_KEEP_MS, kept in YOUTUBE_CACHE_FILE. The key goes only into
// the request URL: error messages must never include that URL, because build errors
// end up in the public status.json.
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { cached, normalise } = require('../lib/http')

const KEY = 'youtube'
const API = 'https://www.googleapis.com/youtube/v3'
const DAY = 24 * 60 * 60 * 1000
const MIN_SECONDS = 20 * 60
const MAX_PLAYLISTS = 300 // per channel
const MAX_ITEMS = 500 // per playlist
const RETRY_MS = 1000
const LIST_KEEP_MS = 20 * 60 * 60 * 1000 // under a day, so each night's build lists again
const FAILED_MS = 60 * 60 * 1000 // after a failed listing, don't list again for this long

// Official broadcaster channels (ids checked on youtube.com, Dec 2026). `only` keeps
// playlists whose title matches (Alpha mixes clips into other playlists).
const CHANNELS = [
  { id: 'UCIv8T6uoU9IuzkjB8yJDXCg', name: 'Sigma TV' },
  { id: 'UCYKe1v03QBPyApJID8CPjPA', name: 'Alpha TV', only: /ολόκληρ|full episode/i },
  { id: 'UCllCEPTcZ_GplDaFsdq_utA', name: 'OPEN' },
  { id: 'UCpWa_Y5O7U2oQLAz-FRllwg', name: 'MEGA TV' }
]
// Playlist titles that are never one show.
const SKIP = /ειδήσεις|δελτίο|news|live|trailer|τρέιλερ|promo|highlights|best of|shorts/i

const validPlaylist = (s) => /^[A-Za-z0-9_-]{10,64}$/.test(s || '')
const validVideo = (s) => /^[A-Za-z0-9_-]{11}$/.test(s || '')

// "PT1H2M3S" -> 3723
function seconds (iso) {
  const m = String(iso || '').match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/)
  if (!m) return 0
  return (Number(m[1] || 0) * 86400) + (Number(m[2] || 0) * 3600) + (Number(m[3] || 0) * 60) + Number(m[4] || 0)
}

// "Ακτή Ονείρων - Ολόκληρα Επεισόδια" -> "Ακτή Ονείρων"
function showName (title) {
  return String(title || '')
    .replace(/[\s|–-]*\(?(ολόκληρα|ολοκληρα)\s+επεισόδια\)?/gi, '')
    .replace(/[\s|–-]*\(?full\s+episodes?\)?/gi, '')
    .replace(/^[\s|–-]+|[\s|–-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

// Episode number from a video title: "Επεισόδιο 12", "Επ. 12", "Ep. 12", "E12".
function episodeNumber (title) {
  const m = String(title || '').match(/(?:επεισόδιο|επεισοδιο|επ\.?|episode|ep\.?)\s*(\d{1,4})\b/i) ||
    String(title || '').match(/\bE(\d{1,4})\b/)
  return m ? Number(m[1]) : null
}

// Season from a playlist or video title: "Κύκλος 2", "Season 2", "2ος κύκλος", "S2".
function seasonNumber (title) {
  const s = String(title || '')
  const m = s.match(/(?:κύκλος|κυκλος|season|σεζόν|σεζον)\s*(\d{1,2})\b/i) ||
    s.match(/\b(\d{1,2})(?:ος|ου|η)?\s*(?:κύκλος|κυκλος|σεζόν)/i) ||
    s.match(/\bS(\d{1,2})\b/)
  return m ? Number(m[1]) : 1
}

// Region limits: keep what plays in Greece (the add-on's main audience).
function playsInGreece (d) {
  const r = (d.contentDetails && d.contentDetails.regionRestriction) || {}
  if (r.allowed && !r.allowed.includes('GR')) return false
  return !(r.blocked && r.blocked.includes('GR'))
}

const bestThumb = (t) => t && (t.maxres || t.standard || t.high || t.medium || t.default || {}).url

async function api (path, params) {
  const key = process.env.YOUTUBE_API_KEY
  const qs = new URLSearchParams({ ...params, key })
  // Network errors and 5xx get two more tries; a 4xx answer (quota, not found) is final.
  let res
  for (let tries = 1; ; tries++) {
    try { res = await fetch(`${API}/${path}?${qs}`, { headers: { Accept: 'application/json' } }) } catch { res = null }
    if ((res && res.status < 500) || tries === 3) break
    await new Promise(resolve => setTimeout(resolve, RETRY_MS * tries))
  }
  if (!res) throw new Error(`YouTube API ${path}: network error`) // never the URL
  if (!res.ok) {
    let reason = ''
    try { reason = ((await res.json()).error.errors[0] || {}).reason || '' } catch {}
    throw Object.assign(new Error(`YouTube API ${path} ${res.status} ${reason}`.trim()), { status: res.status }) // never the URL
  }
  return res.json()
}

// All pages of a list call, up to `max` items.
async function list (path, params, max) {
  const out = []
  let pageToken
  do {
    const r = await api(path, { ...params, maxResults: '50', ...(pageToken ? { pageToken } : {}) })
    out.push(...(r.items || []))
    pageToken = r.nextPageToken
  } while (pageToken && out.length < max)
  return out.slice(0, max)
}

// Durations, embeddability and privacy for up to 50 videos per call.
async function videoDetails (ids) {
  const out = new Map()
  for (let i = 0; i < ids.length; i += 50) {
    const r = await api('videos', { part: 'contentDetails,status', id: ids.slice(i, i + 50).join(',') })
    for (const v of r.items || []) out.set(v.id, v)
  }
  return out
}

// Pure: one playlist + its items + video details -> series, or null if it isn't full episodes.
function buildSeries (channel, pl, items, details) {
  const title = (pl.snippet && pl.snippet.title) || ''
  if (SKIP.test(title) || (channel.only && !channel.only.test(title))) return null
  const name = showName(title)
  if (!name || /^(σειρές|σειρες|series|επεισόδια)$/i.test(name)) return null
  const playable = items
    .map(it => ({ it, d: details.get(it.contentDetails && it.contentDetails.videoId) }))
    .filter(({ d }) => d && d.status && d.status.privacyStatus === 'public' && d.status.embeddable !== false &&
      playsInGreece(d))
  const full = playable.filter(({ d }) => seconds(d.contentDetails.duration) >= MIN_SECONDS)
  if (full.length < 3 || full.length < playable.length / 2) return null
  const season = seasonNumber(title)
  const seen = new Set()
  const eps = full.map(({ it, d }, i) => {
    let n = episodeNumber(it.snippet && it.snippet.title) || i + 1
    while (seen.has(n)) n++
    seen.add(n)
    return {
      videoId: d.id,
      title: (it.snippet && it.snippet.title) || '',
      season: seasonNumber(it.snippet && it.snippet.title) !== 1 ? seasonNumber(it.snippet.title) : season,
      episode: n,
      released: (it.contentDetails && it.contentDetails.videoPublishedAt) || undefined,
      thumbnail: bestThumb(it.snippet && it.snippet.thumbnails),
      minutes: Math.round(seconds(d.contentDetails.duration) / 60)
    }
  })
  eps.sort((a, b) => a.season - b.season || a.episode - b.episode)
  return {
    playlistId: pl.id,
    channel: channel.name,
    name,
    description: (pl.snippet && pl.snippet.description) || undefined,
    image: bestThumb(pl.snippet && pl.snippet.thumbnails),
    eps
  }
}

// The last full listing on disk, shared by the builds of one day: several merges in a day
// used up the quota (22 Dec 2026). `code` is this file's hash, so a change here lists again.
const codeHash = () => crypto.createHash('sha1').update(fs.readFileSync(__filename)).digest('hex')

function readListing (now = Date.now()) {
  try {
    const e = JSON.parse(fs.readFileSync(process.env.YOUTUBE_CACHE_FILE, 'utf8'))
    return e.code === codeHash() && now - e.t < LIST_KEEP_MS && e.series.length ? e.series : null
  } catch { return null }
}

function saveListing (series) {
  const file = process.env.YOUTUBE_CACHE_FILE
  if (!file || !series.length) return
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify({ t: Date.now(), code: codeHash(), series }))
}

// One listing at a time, and a failed one is remembered: every episode lookup comes
// through here, and listing again for each of them used up the day's quota (17 Dec 2026).
let pending = null
let failed = null
async function allSeries () {
  if (!process.env.YOUTUBE_API_KEY) return []
  if (failed && failed.until > Date.now()) throw failed.error
  pending = pending || listAll()
    .catch(error => { failed = { error, until: Date.now() + FAILED_MS }; throw error })
    .finally(() => { pending = null })
  return pending
}

function listAll () {
  return cached('youtube:series', DAY, async () => {
    const kept = readListing()
    if (kept) return kept
    const out = []
    for (const ch of CHANNELS) {
      const pls = await list('playlists', { part: 'snippet,contentDetails', channelId: ch.id }, MAX_PLAYLISTS)
      for (const pl of pls) {
        const title = (pl.snippet && pl.snippet.title) || ''
        if (!validPlaylist(pl.id) || SKIP.test(title) || (ch.only && !ch.only.test(title))) continue
        if (((pl.contentDetails && pl.contentDetails.itemCount) || 0) < 3) continue
        let items
        try { items = await list('playlistItems', { part: 'snippet,contentDetails', playlistId: pl.id }, MAX_ITEMS) } catch (e) {
          if (e.status === 404) continue // deleted or made private since the playlists were listed
          throw e
        }
        const ids = items.map(it => it.contentDetails && it.contentDetails.videoId).filter(validVideo)
        const s = buildSeries(ch, pl, items, await videoDetails(ids))
        if (s) out.push(s)
      }
    }
    saveListing(out)
    return out
  })
}

const card = (s) => ({
  id: `${KEY}:${s.playlistId}`,
  type: 'series',
  name: s.name,
  poster: s.image,
  posterShape: 'landscape',
  background: s.image,
  description: [s.description, `${s.channel} (official YouTube channel)`].filter(Boolean).join('\n\n')
})

async function listSeries () {
  return (await allSeries()).map(card)
}

async function searchSeries (query) {
  const q = normalise(query)
  return (await allSeries()).filter(s => normalise(s.name).includes(q)).map(card)
}

async function find (playlistId) {
  if (!validPlaylist(playlistId)) return null
  return (await allSeries()).find(s => s.playlistId === playlistId) || null
}

async function getMeta (id) {
  const s = await find(String(id).split(':')[1])
  if (!s) return null
  return {
    ...card(s),
    language: 'ell',
    videos: s.eps.map(e => ({
      id: `${KEY}:${s.playlistId}:${e.videoId}`,
      title: e.title,
      season: e.season,
      episode: e.episode,
      released: e.released,
      thumbnail: e.thumbnail
    }))
  }
}

async function episode (id) {
  const [, pl, vid] = String(id).split(':')
  if (!validVideo(vid)) return null
  const s = await find(pl)
  const e = s && s.eps.find(x => x.videoId === vid)
  return e ? { s, e } : null
}

async function getStreams (id) {
  const hit = await episode(id)
  if (!hit) return []
  return [{
    ytId: hit.e.videoId,
    name: 'YouTube (official channels)',
    description: `${hit.s.channel} (official) · ${hit.e.minutes} min`,
    behaviorHints: { bingeGroup: 'youtube-' + hit.s.playlistId }
  }]
}

// The availability index probes stream URLs; a ytId stream has none, and the API
// already said the video is public and embeddable.
async function hasStream (id) {
  return !!(await episode(id))
}

module.exports = {
  key: KEY,
  name: 'YouTube (official channels)',
  listSeries,
  searchSeries,
  getMeta,
  getStreams,
  hasStream,
  _test: { seconds, showName, episodeNumber, seasonNumber, buildSeries, api }
}
