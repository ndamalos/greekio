// SPDX-License-Identifier: AGPL-3.0-or-later
// ERTFLIX (ERT's on-demand service): series, shows, documentaries, kids and films.
// ERT's live feeds stay in ert.js; this module only adds the on-demand catalogue.
//
// ertflix.gr runs on Nagra OpenTV. Like the website, the add-on first gets a guest
// token (POST /ias/v2/anonymoustoken), then reads the same catalogue endpoints.
// Only DRM-free videos (".../bpk-vod/vod-nodrm/...") are offered: the rest need Nagra DRM.
const fs = require('fs')
const path = require('path')
const { cached, normalise, UA, siteFetch } = require('../lib/http')

// ERTFLIX's API refuses GitHub's US runners and Cloudflare, so the hosted build reads a
// snapshot instead: data/ertflix-snapshot.json, written by `npm run ertflix-snapshot`
// on a computer in Greece (Nikos runs it about monthly) and committed. The stream URLs
// in it carry no token and don't expire. ERTFLIX_SOURCE=snapshot makes this module
// read only the snapshot (the build sets it when the file exists); otherwise it uses
// the live API.
const SNAPSHOT_FILE = path.join(__dirname, '..', '..', 'data', 'ertflix-snapshot.json')
let snap = null
function snapshot () {
  if (process.env.ERTFLIX_SOURCE !== 'snapshot') return null
  if (!snap) snap = JSON.parse(fs.readFileSync(SNAPSHOT_FILE, 'utf8'))
  return snap
}

const API = 'https://api.ertflix.opentv.com'
const IMG = 'https://imageservice.ertflix.opentv.com/images/v1/image'
const KEY = 'ertflix'

// Guest pages and the rails on them that list series / shows (from /contentdelivery/v1/templateviews/hierarchy).
const SERIES_RAILS = [
  ['5e9e6155-5db5-43f2-ae97-d9aeb3e8ef39', [ // Σειρές
    '14b63e56-7681-4943-aa1d-c444e9e3dbd3', // Ελληνικές Σειρές
    '1816ea8d-365f-480a-af99-00c64e08163d', // Ξένες Σειρές
    '8febe34b-5578-4135-9cf9-c7c648a047c8', // Catch Up Σειρές
    '5692b62d-9aa7-49e7-b3ae-9d76a9cf0bba' // Παλιές Αγαπημένες Σειρές
  ]],
  ['972b17e5-7ea9-48c2-acdd-37e65ca3dd70', [ // Εκπομπές
    '0a5ba266-617d-4b77-8690-098ef9471755', // Ψυχαγωγία
    '8e4b8b10-32fd-4c99-8866-fa25b1f32247', // Συνεντεύξεις
    'c1d24ba6-75c1-45e9-89a1-1cd5ab66a41d' // Έρευνα
  ]],
  ['ccc72f99-34d0-46cc-a872-39c0772e5be7', [ // Ντοκιμαντέρ
    '20318c8b-8f13-4008-aa9a-99b12f2aea3e', '3ecb1245-179b-406b-b37d-5117b38acca9', 'b1e503b0-0635-4f8a-b77e-1357c59e0eef',
    '8ac40ae2-08ce-4ec7-b16f-8b9c3ae21a00', '9b00b749-b2f4-4475-bb18-2b0ff08e40fd', '36d2c96a-2508-46d3-9af6-cbed8b9462c2',
    '5836d73c-d599-45cd-9ad3-a07d8b2b199b', 'ab486249-9910-4797-b522-6c6a45003102'
  ]],
  ['a4a0f8d8-8acd-4235-81bd-a71b1d57e3f1', [ // Παιδικά
    'ee2db5e3-7a51-477c-abbf-3742299aea9b', 'a7e0d2e3-3cf6-4807-b1d8-d5d59bee416c', '4354754b-c02a-4c16-aebb-8d410250e699'
  ]]
]
const MOVIE_RAILS = [
  ['1d8f2437-ca79-4cf1-99df-f6f706756a43', ['3b5a5387-869c-4272-a92c-4025437b1dcf']] // Όλες οι Ταινίες
]
const MAX_RAIL_PAGES = 10 // 100 items a page

// --- API ----------------------------------------------------------------------
let token = null
async function guestToken (fresh) {
  if (!fresh && token && token.until > Date.now()) return token.value
  const res = await siteFetch(API + '/ias/v2/anonymoustoken', {
    method: 'POST',
    headers: { tenantId: 'nagra', 'Content-Type': 'application/json', 'User-Agent': UA },
    body: '{}'
  })
  if (!res.ok) throw new Error(`ERTFLIX guest token: ${res.status}`)
  const t = await res.json()
  token = { value: t.access_token, until: Date.now() + Math.max(60, (t.expires_in || 3600) - 300) * 1000 }
  return token.value
}

async function api (path) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await siteFetch(API + path, {
      headers: {
        Authorization: 'Bearer ' + await guestToken(attempt > 0),
        'nv-tenant-id': 'nagra',
        'Nagra-Device-Type': 'Browser',
        'Nagra-Target': 'Desktop',
        'Accept-Language': 'el',
        'User-Agent': UA
      }
    })
    if (res.status === 401 && attempt === 0) continue
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`ERTFLIX ${res.status} for ${path}`)
    return res.json()
  }
}

async function railItems (pageId, railId) {
  const out = []
  for (let page = 1; page <= MAX_RAIL_PAGES; page++) {
    const j = await api(`/contentdelivery/v1/templateviews/${pageId}/rails/${railId}?lang=el&parental=18&page=${page}&limit=100`)
    if (!j) break
    out.push(...(j.sections || []).flatMap(s => s.contents || []))
    if (!j.hasNext) break
  }
  return out
}

async function allRails (groups) {
  const jobs = groups.flatMap(([pageId, rails]) => rails.map(r => railItems(pageId, r).catch(() => [])))
  return (await Promise.all(jobs)).flat()
}

// A playable, DRM-free HLS URL for an item, or null.
function playUrl (item) {
  const uris = (item.technicals || []).map(t => t.media && t.media.AV_PlaylistName && t.media.AV_PlaylistName.uri).filter(Boolean)
  const free = uris.filter(u => u.includes('/vod-nodrm/'))
  const hls = free.find(u => u.endsWith('.m3u8'))
  if (hls) return hls
  const dash = free.find(u => u.endsWith('.mpd'))
  return dash ? dash.replace(/index\.mpd$/, 'index.m3u8') : null
}

const poster = (id) => `${IMG}/movie/${id}/Poster?aspect=2x3&width=400`
const wallpaper = (id) => `${IMG}/movie/${id}/Wallpaper?aspect=16x9&width=1280`

// --- IDs --------------------------------------------------------------------
// Series:  ertflix:<seriesId>                (rail items are "<seriesId>_E0")
// Episode: ertflix:<seriesId>:<episodeId>
// Movie:   ertflix:movie:<movieId>

// --- catalogue ----------------------------------------------------------------
async function seriesItems () {
  if (snapshot()) return snapshot().series
  return cached('ertflix:series', 60 * 60 * 1000, async () => {
    const out = new Map()
    for (const c of await allRails(SERIES_RAILS)) {
      const m = (c.id || '').match(/^(.+)_E0$/)
      if (!m || out.has(m[1])) continue
      out.set(m[1], {
        id: `${KEY}:${m[1]}`,
        type: 'series',
        name: c.Title || c.title,
        poster: poster(c.id),
        background: wallpaper(c.id),
        description: c.Synopsis || c.Description,
        releaseInfo: c.Year ? String(c.Year) : undefined
      })
    }
    return [...out.values()]
  })
}

async function movies () {
  if (snapshot()) return snapshot().movies
  return cached('ertflix:movies', 60 * 60 * 1000, async () => {
    const out = new Map()
    for (const c of await allRails(MOVIE_RAILS)) {
      const url = playUrl(c)
      if (!c.id || !url || out.has(c.id)) continue
      out.set(c.id, {
        id: `${KEY}:movie:${c.id}`,
        type: 'movie',
        name: c.Title || c.title,
        poster: poster(c.id),
        background: wallpaper(c.id),
        description: c.Synopsis || c.Description,
        releaseInfo: c.Year ? String(c.Year) : undefined,
        url
      })
    }
    return [...out.values()]
  })
}

async function listSeries () {
  return seriesItems()
}

async function searchSeries (query) {
  const q = normalise(query)
  return (await seriesItems()).filter(m => normalise(m.name).includes(q))
}

// Every film, without its stream URL (the Films row).
async function listMovies () {
  return (await movies()).map(({ url, ...m }) => m)
}

async function searchMovies (query) {
  const q = normalise(query)
  return (await movies()).filter(m => normalise(m.name).includes(q)).map(({ url, ...m }) => m)
}

// --- meta ---------------------------------------------------------------------
async function seriesMeta (id) {
  const sn = snapshot()
  if (sn) {
    const meta = sn.metas[id]
    if (!meta) return { meta: null, urls: new Map() }
    return { meta, urls: new Map(meta.videos.map(v => [v.id, sn.urls[v.id]]).filter(([, u]) => u)) }
  }
  return cached('ertflix:meta:' + id, 30 * 60 * 1000, async () => {
    const seriesId = id.split(':')[1]
    const card = (await seriesItems()).find(s => s.id === id) || {}
    const filter = (o) => encodeURIComponent(JSON.stringify(o))
    const seasons = await api(`/metadata/delivery/ERT/vod/series?filter=${filter({ seriesRef: seriesId, locale: 'el_GR' })}&sort=${filter([['SeasonNumberNumeric', 1]])}&offset=0&limit=300`)
    const list = (seasons && seasons.series) || []
    const perSeason = await Promise.all(list.map(s =>
      api(`/metadata/delivery/v2/ERT/vod/editorials?filter=${filter({ 'editorial.seasonRef': s.id, locale: 'el_GR' })}&sort=${filter([['editorial.episodeNumber', 1]])}&offset=0&limit=300`)
        .then(j => ({ season: s, eps: (j && j.editorials) || [] })).catch(() => ({ season: s, eps: [] }))))

    const urls = new Map()
    const videos = []
    perSeason.forEach(({ season, eps }, i) => {
      for (const e of eps) {
        const url = playUrl(e)
        if (!url) continue
        const vid = `${id}:${e.id}`
        urls.set(vid, url)
        videos.push({
          id: vid,
          title: e.Title || e.title,
          season: Number(e.SeasonNumber || season.SeasonNumber) || i + 1,
          episode: Number(e.episodeNumber || e.EpisodeNumber) || videos.length + 1,
          numbered: !!Number(e.episodeNumber || e.EpisodeNumber),
          overview: e.Synopsis || e.Description,
          thumbnail: `${IMG}/tvshow/${e.id}/HorizontalPoster?aspect=16x9&width=640`,
          released: e.CUStartDate ? new Date(e.CUStartDate * 1000).toISOString() : undefined
        })
      }
    })

    return {
      meta: {
        id,
        type: 'series',
        name: card.name || (list[0] && list[0].Title),
        description: card.description,
        poster: card.poster || poster(seriesId + '_E0'),
        background: card.background || wallpaper(seriesId + '_E0'),
        releaseInfo: card.releaseInfo,
        language: 'ell',
        country: 'GR',
        videos
      },
      urls
    }
  })
}

async function getMeta (id) {
  if (id.startsWith(`${KEY}:movie:`)) {
    const m = (await movies()).find(x => x.id === id)
    if (!m) return null
    const { url, ...meta } = m
    return { ...meta, language: 'ell', country: 'GR' }
  }
  return (await seriesMeta(id)).meta
}

// --- streams ------------------------------------------------------------------
async function getStreams (id) {
  let url
  if (id.startsWith(`${KEY}:movie:`)) {
    const m = (await movies()).find(x => x.id === id)
    url = m && m.url
  } else {
    const parts = id.split(':')
    if (parts.length < 3) return []
    url = (await seriesMeta(parts.slice(0, 2).join(':'))).urls.get(id)
  }
  if (!url) return []
  return [{
    url,
    name: 'ERTFLIX',
    description: 'HLS',
    behaviorHints: { notWebReady: true, bingeGroup: 'ertflix-hls' }
  }]
}

// Everything the hosted build needs, from the live API (scripts/ertflix-snapshot.js).
async function takeSnapshot (log = () => {}) {
  const series = await seriesItems()
  const metas = {}
  const urls = {}
  let i = 0
  for (const s of series) {
    try {
      const { meta, urls: u } = await seriesMeta(s.id)
      if (meta && meta.videos.length) {
        metas[s.id] = meta
        for (const [k, v] of u) urls[k] = v
      }
    } catch (e) { log(`${s.id}: ${e.message}`) }
    if (++i % 10 === 0) log(`${i}/${series.length} series`)
  }
  return { built: new Date().toISOString(), series: series.filter(s => metas[s.id]), metas, urls, movies: await movies() }
}

module.exports = {
  key: KEY,
  name: 'ERTFLIX',
  takeSnapshot,
  SNAPSHOT_FILE,
  listSeries,
  searchSeries,
  listMovies,
  searchMovies,
  getMeta,
  getStreams
}
