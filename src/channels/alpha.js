// SPDX-License-Identifier: AGPL-3.0-or-later
// Alpha (alphatv.gr): live HLS, series and shows with their episodes (MP4 from Alpha's VOD CDN).
// Reads the site's public HTML; its WordPress REST API is switched off.
const { cached, getHtml, normalise } = require('../lib/http')
const { liveChannel } = require('../lib/live')

const BASE = 'https://www.alphatv.gr'
const KEY = 'alpha'
const MAX_EPISODE_PAGES = Number(process.env.ALPHA_MAX_EPISODE_PAGES || 40) // 18 episodes per page

const live = liveChannel(KEY, [
  { id: 'live', name: 'Alpha', logo: 'alpha.png', url: 'https://alphatvlive2.siliconweb.com/alphatvlive/live_abr/playlist.m3u8' }
])

// Board pages: /series/ (fiction) and /shows/ (entertainment).
const LIST_PAGES = ['/series/', '/shows/']

const html = (path) => getHtml(path.startsWith('http') ? path : BASE + path)
const rel = (href) => (href || '').replace(/^https?:\/\/www\.alphatv\.gr/, '')
const imgOf = ($img) => ($img && ($img.attr('data-src') || $img.attr('src')) || '').trim() || undefined
const decode = (s) => (s || '').replace(/&#8211;/g, '–').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()

// --- IDs --------------------------------------------------------------------
// Live:    alpha:live
// Show:    alpha:<series|show>:<slug>                          -> /<kind>/<slug>/
// Episode: alpha:<series|show>:<slug>:<epKind>:<epSlug>         -> /<kind>/<slug>/<epKind>/<epSlug>/
const SHOW_RE = /^\/(series|show)\/([^/?#]+)\/?$/
const EP_RE = /^\/(series|show)\/([^/]+)\/(episode|show-episode)\/([^/?#]+)\/?$/
const showPath = (id) => { const [, kind, slug] = id.split(':'); return `/${kind}/${slug}/` }

// Runs fn over items, at most n at a time, keeping order.
async function mapLimit (items, n, fn) {
  const out = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]) }
  }))
  return out
}

// --- series list --------------------------------------------------------------
async function showsOnPage (path) {
  return cached('alpha:page:' + path, 60 * 60 * 1000, async () => {
    const $ = await html(path)
    if (!$) return []
    const seen = new Map()
    $('.card__image a').each((_, a) => {
      const m = rel($(a).attr('href')).match(SHOW_RE)
      if (!m) return
      const id = `${KEY}:${m[1]}:${m[2]}`
      if (seen.has(id)) return
      const name = decode($(a).attr('title') || $(a).find('img').attr('alt'))
      if (!name) return
      seen.set(id, { id, type: 'series', name, poster: imgOf($(a).find('img').first()) })
    })
    return [...seen.values()]
  })
}

async function listSeries () {
  const pages = await Promise.all(LIST_PAGES.map(p => showsOnPage(p).catch(() => [])))
  return pages.flat()
}

async function searchSeries (query) {
  const q = normalise(query)
  return (await listSeries()).filter(m => normalise(m.name).includes(q))
}

// Movies: only the ones Alpha has on demand (/movies/?vod=true).
async function vodMovies () {
  return cached('alpha:movies', 60 * 60 * 1000, async () => {
    const $ = await html('/movies/?vod=true')
    if (!$) return []
    const seen = new Map()
    $('.card__image a').each((_, a) => {
      const m = rel($(a).attr('href')).match(/^\/movie\/([^/?#]+)\/?$/)
      if (!m || seen.has(m[1])) return
      const name = decode($(a).attr('title') || $(a).find('img').attr('alt'))
      seen.set(m[1], { id: `${KEY}:movie:${m[1]}`, type: 'movie', name, poster: imgOf($(a).find('img').first()) })
    })
    return [...seen.values()]
  })
}

async function searchMovies (query) {
  const q = normalise(query)
  return (await vodMovies()).filter(m => normalise(m.name).includes(q))
}

// --- meta ---------------------------------------------------------------------
function parseEpisodeCards ($) {
  const out = []
  $('.card__image a').each((_, a) => {
    const m = rel($(a).attr('href')).match(EP_RE)
    if (!m) return
    const $card = $(a).closest('.card')
    out.push({
      epKind: m[3],
      epSlug: m[4],
      title: decode($(a).attr('title')),
      thumbnail: imgOf($(a).find('img').first()),
      overview: decode($card.find('.card__lead').text()) || undefined
    })
  })
  return out
}

async function getEpisodes (path, $show) {
  const $ = await html(path + 'episodes/')
  if (!$) return parseEpisodeCards($show)
  let last = 1
  $('a[href*="/episodes/paged/"]').each((_, a) => {
    const m = ($(a).attr('href') || '').match(/\/paged\/(\d+)\//)
    if (m) last = Math.max(last, Number(m[1]))
  })
  last = Math.min(last, MAX_EPISODE_PAGES)
  const rest = await mapLimit(Array.from({ length: last - 1 }, (_, i) => i + 2), 6,
    (p) => html(`${path}episodes/paged/${p}/`).then(d => d ? parseEpisodeCards(d) : []).catch(() => []))
  const all = [parseEpisodeCards($), ...rest].flat()
  const seen = new Set()
  return all.filter(e => !seen.has(e.epSlug) && seen.add(e.epSlug))
}

async function getMeta (id) {
  const lm = live.liveMeta(id)
  if (lm) return lm
  if (id.startsWith(`${KEY}:movie:`)) return movieMeta(id)
  return cached('alpha:meta:' + id, 30 * 60 * 1000, async () => {
    const path = showPath(id)
    const $ = await html(path)
    if (!$) return null
    const name = decode(($('meta[property="og:title"]').attr('content') || $('title').text()).replace(/\s*\|\s*AlphaTV\s*$/i, ''))
    const description = $('meta[property="og:description"]').attr('content') || $('meta[name="description"]').attr('content')
    const background = $('meta[property="og:image"]').attr('content')

    const eps = (await getEpisodes(path, $)).reverse() // site lists newest first
    const videos = eps.map((ep, i) => {
      const m = ep.epSlug.match(/s(\d+)-epeisodio-(\d+)/)
      return {
        id: `${id}:${ep.epKind}:${ep.epSlug}`,
        title: ep.title,
        season: m ? Number(m[1]) : 1,
        episode: m ? Number(m[2]) : i + 1,
        numbered: !!m, // number from the site (lib/imdb.js maps these by S:E)
        thumbnail: ep.thumbnail,
        overview: ep.overview
      }
    })

    return { id, type: 'series', name, description, poster: background, posterShape: 'landscape', background, language: 'ell', country: 'GR', videos }
  })
}

async function movieMeta (id) {
  const slug = id.split(':')[2]
  const $ = await html(`/movie/${slug}/`)
  if (!$) return null
  const name = decode(($('meta[property="og:title"]').attr('content') || '').replace(/\s*\|\s*AlphaTV\s*$/i, ''))
  const background = $('meta[property="og:image"]').attr('content')
  return { id, type: 'movie', name, description: $('meta[property="og:description"]').attr('content'), poster: background, posterShape: 'landscape', background, language: 'ell', country: 'GR' }
}

// --- streams ------------------------------------------------------------------
function videoPath (id) {
  const p = id.split(':')
  if (p[1] === 'movie') return `/movie/${p[2]}/`
  if (p.length >= 5) return `/${p[1]}/${p[2]}/${p[3]}/${p[4]}/`
  return null
}

async function getStreams (id) {
  const ls = live.liveStreams(id)
  if (ls) return ls
  const path = videoPath(id)
  if (!path) return []
  return cached('alpha:stream:' + id, 12 * 60 * 60 * 1000, async () => {
    const $ = await html(path)
    if (!$) return []
    const $p = $('[data-video-url]').first()
    let url = $p.attr('data-video-url')
    if (!url) return []
    // The old siliconweb host only redirects to alphavod.alphatv.gr.
    url = url.replace('://alphavod.siliconweb.com/', '://alphavod.alphatv.gr/')
    const label = decode($p.attr('data-video-title')).replace(/^VOD:\s*/, '')
    return [{
      url,
      name: 'Alpha',
      description: `${label}\nMP4`,
      behaviorHints: { notWebReady: false, bingeGroup: 'alpha-mp4' }
    }]
  })
}

module.exports = {
  key: KEY,
  name: 'Alpha',
  live: live.live,
  listSeries,
  searchSeries,
  searchMovies,
  getMeta,
  getStreams
}
