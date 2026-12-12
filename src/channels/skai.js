// SPDX-License-Identifier: AGPL-3.0-or-later
// Skai (skai.gr/tv): live HLS, series, shows and documentaries with their episodes (HLS from videostream.skai.gr).
// Reads the site's public HTML: each show/episode page carries its data as `var data = {...}`.
const cheerio = require('cheerio')
const { cached, normalise, UA, siteFetch } = require('../lib/http')
const { liveChannel } = require('../lib/live')

const BASE = 'https://www.skai.gr'
const KEY = 'skai'
const CATEGORIES = ['seires', 'psuchagogia', 'ntokimanter']
const MAX_EPISODE_PAGES = Number(process.env.SKAI_MAX_EPISODE_PAGES || 30) // 12 episodes per page

const live = liveChannel(KEY, [
  { id: 'live', name: 'Skai', logo: 'skai.png', url: 'https://skai-live-gr.siliconweb.com/media/cambria4/index.m3u8' }
])

const tidy = (s) => (s || '').replace(/\s+/g, ' ').trim()
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))

// skai.gr answers 429 to bursts: at most 2 requests at a time, and back off on 429.
let active = 0
const waiting = []
async function text (path) {
  while (active >= 2) await new Promise(resolve => waiting.push(resolve))
  active++
  try {
    for (let attempt = 0; ; attempt++) {
      const res = await siteFetch(BASE + path, { headers: { 'User-Agent': UA, 'Accept-Language': 'el-GR,el;q=0.9' } })
      if (res.status === 429 && attempt < 4) { await sleep(1000 * 2 ** attempt); continue }
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`${res.status} for ${path}`)
      return res.text()
    }
  } finally {
    active--
    if (waiting.length) waiting.shift()()
  }
}
const html = async (path) => { const t = await text(path); return t == null ? null : cheerio.load(t) }

// Pulls the JSON object that follows `marker` out of a page's script.
function extractJson (page, marker) {
  const at = page.indexOf(marker)
  if (at < 0) return null
  const start = page.indexOf('{', at)
  let depth = 0; let inStr = false; let esc = false
  for (let k = start; k < page.length; k++) {
    const c = page[k]
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue }
    if (c === '"') inStr = true
    else if (c === '{') depth++
    else if (c === '}' && --depth === 0) {
      try { return JSON.parse(page.slice(start, k + 1)) } catch { return null }
    }
  }
  return null
}

// --- IDs --------------------------------------------------------------------
// Live:    skai:live
// Show:    skai:<cat>:<show>                 -> one or more /tv/show/<cat>/<show>/<season>
// Episode: skai:<cat>:<show>:<yyyy-mm-dd-hh> -> /tv/episode/<cat>/<show>/<yyyy-mm-dd-hh>

// --- series list --------------------------------------------------------------
// Category pages list one card per season; a show is grouped from its season cards.
async function shows () {
  return cached('skai:shows', 60 * 60 * 1000, async () => {
    const byId = new Map()
    const pages = await Promise.all(CATEGORIES.map(c => html('/tv/shows/' + c).catch(() => null)))
    for (const $ of pages.filter(Boolean)) {
      $('a.resio').each((_, a) => {
        const m = ($(a).attr('href') || '').match(/^\/tv\/show\/([a-z0-9-]+)\/([a-z0-9-]+)\/([a-z0-9-]+)\/?$/)
        if (!m) return
        const id = `${KEY}:${m[1]}:${m[2]}`
        const name = tidy($(a).find('h3').text()) || tidy($(a).find('img').attr('alt'))
        if (!byId.has(id)) byId.set(id, { id, type: 'series', name, poster: $(a).find('img').attr('src'), posterShape: 'landscape', seasons: new Set() })
        byId.get(id).seasons.add(`/tv/show/${m[1]}/${m[2]}/${m[3]}`)
      })
    }
    return [...byId.values()]
  })
}

async function listSeries () {
  return (await shows()).map(({ seasons, ...m }) => m)
}

async function searchSeries (query) {
  const q = normalise(query)
  return (await listSeries()).filter(m => normalise(m.name).includes(q))
}

// Skai's films air as dated "MovieTime" entries, not as a film catalogue: nothing to search.
async function searchMovies () {
  return []
}

// --- meta ---------------------------------------------------------------------
function parseEpisodeCards ($) {
  const out = []
  $('a.resio').each((_, a) => {
    const m = ($(a).attr('href') || '').match(/^\/tv\/episode\/[a-z0-9-]+\/[a-z0-9-]+\/(\d{4}-\d{2}-\d{2}-\d{2})\/?$/)
    if (!m) return
    const $h = $(a).find('h3')
    $h.find('br').replaceWith(' · ')
    out.push({ when: m[1], title: tidy($h.text()), img: $(a).find('img').attr('src') })
  })
  return out
}

async function seasonEpisodes (seasonPath) {
  const page = await text(seasonPath)
  if (!page) return { show: null, eps: [] }
  const data = extractJson(page, 'var data = {"show"') || {}
  const show = data.show || null
  const eps = (data.episodes || []).map(e => ({
    when: (e.link || '').split('/').pop(),
    title: tidy(e.title),
    number: Number(e.episode_number) || 0,
    img: e.img,
    overview: tidy(e.short_descr) || undefined
  }))
  const pages = Math.min(Number(data.episodes_number) || 1, MAX_EPISODE_PAGES)
  if (show && pages > 1) {
    const more = await Promise.all(Array.from({ length: pages - 1 }, (_, i) =>
      html(`/tv/ajaxshowsepisode/${show.id}/${i + 1}`).then(d => d ? parseEpisodeCards(d) : []).catch(() => [])))
    for (const e of more.flat()) eps.push({ ...e, number: Number((e.title.match(/Επεισόδιο\s+(\d+)/i) || [])[1]) || 0 })
  }
  return { show, eps }
}

async function getMeta (id) {
  const lm = live.liveMeta(id)
  if (lm) return lm
  return cached('skai:meta:' + id, 30 * 60 * 1000, async () => {
    const card = (await shows()).find(s => s.id === id)
    const [, cat, slug] = id.split(':')
    const seasonPaths = card ? [...card.seasons].sort() : []
    if (!seasonPaths.length) return null

    const seasons = await Promise.all(seasonPaths.map(p => seasonEpisodes(p).catch(() => ({ show: null, eps: [] }))))
    const latest = [...seasons].reverse().find(s => s.show) || {}
    const show = latest.show || {}
    const videos = []
    seasons.forEach((s, i) => {
      const seen = new Set()
      const eps = s.eps.filter(e => e.when && !seen.has(e.when) && seen.add(e.when)).sort((a, b) => a.when.localeCompare(b.when))
      eps.forEach((e, j) => videos.push({
        id: `${KEY}:${cat}:${slug}:${e.when}`,
        title: e.title,
        season: i + 1,
        episode: e.number || j + 1,
        released: new Date(e.when.slice(0, 10) + 'T' + e.when.slice(11) + ':00:00+02:00').toISOString(),
        thumbnail: e.img,
        overview: e.overview
      }))
    })

    const background = show.img ? new URL(show.img, 'https://media.skaitv.gr/').toString() : card.poster
    return {
      id,
      type: 'series',
      name: tidy(show.title) || card.name,
      description: tidy((show.short_descr || '').replace(/<[^>]+>/g, ' ')) || undefined,
      poster: card.poster,
      posterShape: 'landscape',
      background,
      language: 'ell',
      country: 'GR',
      videos
    }
  })
}

// --- streams ------------------------------------------------------------------
// Same rule as the site's own player (vod_player.js, getSourceUrl).
function sourceUrl (file, typeId) {
  if (!file || String(typeId) !== '2') return null
  const slash = file.startsWith('/') ? '' : '/'
  if (file.endsWith('.mp4')) return `https://videostream.skai.gr/skaivod/_definst_/mp4:skai${slash}${file}/chunklist.m3u8`
  return `https://download.skai.gr${slash}${file}`
}

async function getStreams (id) {
  const ls = live.liveStreams(id)
  if (ls) return ls
  const [, cat, slug, when] = id.split(':')
  if (!when) return []
  return cached('skai:stream:' + id, 12 * 60 * 60 * 1000, async () => {
    const page = await text(`/tv/episode/${cat}/${slug}/${when}`)
    if (!page) return []
    const data = extractJson(page, 'var data = {"episode"')
    const ep = data && data.episodemain
    const url = ep && sourceUrl(ep.media_item_file, ep.media_type_id)
    if (!url) return []
    // Before an episode is uploaded the page plays its trailer / sneak preview: not the episode.
    if (/trailers\/|SNEAK_PREVIEW|TRAILER/i.test(ep.media_item_file)) return []
    return [{
      url,
      name: 'Skai',
      description: `${tidy(ep.title)}\nHLS`,
      behaviorHints: { notWebReady: true, bingeGroup: 'skai-hls' }
    }]
  })
}

module.exports = {
  key: KEY,
  name: 'Skai',
  live: live.live,
  listSeries,
  searchSeries,
  searchMovies,
  getMeta,
  getStreams
}
