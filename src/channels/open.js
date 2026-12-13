// SPDX-License-Identifier: AGPL-3.0-or-later
// Open (tvopen.gr): live HLS, shows and series with their episodes (HLS from Open's VOD CDN).
// The site's own endpoints: /templates/data/showVideos (a show's videos, paged) and
// /templates/data/player?cid= (one video's stream).
const { cached, getHtml, normalise, UA, siteFetch } = require('../lib/http')
const { liveChannel } = require('../lib/live')

const BASE = 'https://www.tvopen.gr'
const KEY = 'open'
const MAX_EPISODE_PAGES = Number(process.env.OPEN_MAX_EPISODE_PAGES || 30)

const live = liveChannel(KEY, [
  { id: 'live', name: 'Open', logo: 'open.png', url: 'https://liveopen.siliconweb.com/openTvLive/liveopen/playlist.m3u8' }
])

const html = (path) => getHtml(path.startsWith('http') ? path : BASE + path)
const tidy = (s) => (s || '').replace(/\s+/g, ' ').trim()
const abs = (src) => src ? new URL(src, BASE).toString() : undefined

// --- IDs --------------------------------------------------------------------
// Live:    open:live
// Show:    open:show:<slug>         -> https://www.tvopen.gr/<slug>
// Episode: open:show:<slug>:<cid>   -> /watch/<cid>/...

// --- series list --------------------------------------------------------------
async function listSeries () {
  return cached('open:shows', 60 * 60 * 1000, async () => {
    const $ = await html('/shows')
    if (!$) return []
    const out = new Map()
    $('a').each((_, a) => {
      const m = ($(a).attr('href') || '').match(/^\/([A-Za-z0-9-]+)$/)
      const title = tidy($(a).find('.movietitle').text())
      if (!m || !title) return
      const id = `${KEY}:show:${m[1]}`
      if (out.has(id)) return
      const $img = $(a).find('img').first()
      out.set(id, { id, type: 'series', name: title, poster: abs($img.attr('alt-src') || $img.attr('src')), posterShape: 'landscape' })
    })
    return [...out.values()]
  })
}

async function searchSeries (query) {
  const q = normalise(query)
  return (await listSeries()).filter(m => normalise(m.name).includes(q))
}

// tvopen.gr/movies is a TV-schedule list of films: nothing to play on demand.
async function searchMovies () {
  return []
}

// --- meta ---------------------------------------------------------------------
function parseVideoCards ($) {
  const out = []
  $('a[href^="/watch/"]').each((_, a) => {
    const m = ($(a).attr('href') || '').match(/^\/watch\/(\d+)\//)
    if (!m) return
    const $img = $(a).find('img').first()
    out.push({ cid: m[1], title: tidy($(a).find('.title').text()) || tidy($img.attr('alt')), thumbnail: abs($img.attr('src')) })
  })
  return out
}

async function getMeta (id) {
  const lm = live.liveMeta(id)
  if (lm) return lm
  return cached('open:meta:' + id, 30 * 60 * 1000, async () => {
    const slug = id.split(':')[2]
    const [$, $v] = await Promise.all([html('/' + slug), html(`/${slug}/videos`).catch(() => null)])
    if (!$) return null
    const card = (await listSeries()).find(s => s.id === id)
    const description = $('meta[name="description"]').attr('content') || $('meta[property="og:description"]').attr('content')
    const $t = $('.showmainteaser img').first()
    const background = abs($t.attr('alt-src') || $t.attr('src')) || (card && card.poster)

    // /videos holds page 1; later pages come from showVideos?showid=..&p=2,3,..
    let videos = [...($v ? parseVideoCards($v) : []), ...parseVideoCards($)]
    const showId = (($v && $v.html()) || '').match(/showVideos\?showid=(\d+)/)
    if (showId) {
      for (let p = 2; p <= MAX_EPISODE_PAGES; p++) {
        const $p = await html(`/templates/data/showVideos?showid=${showId[1]}&p=${p}`).catch(() => null)
        const items = $p ? parseVideoCards($p) : []
        if (!items.length) break
        videos.push(...items)
      }
    }
    const seen = new Set()
    videos = videos.filter(v => !seen.has(v.cid) && seen.add(v.cid)).sort((a, b) => Number(a.cid) - Number(b.cid))

    return {
      id,
      type: 'series',
      name: card ? card.name : tidy($('title').text()),
      description,
      poster: card ? card.poster : background,
      posterShape: 'landscape',
      background,
      language: 'ell',
      country: 'GR',
      videos: videos.map((v, i) => {
        const ep = v.title.match(/επεισ[οό]διο\s+(\d+)/i)
        const season = v.title.match(/(?:σεζ[οό]ν|κ[υύ]κλος)\s+(\d+)/i)
        return { id: `${id}:${v.cid}`, title: v.title, season: season ? Number(season[1]) : 1, episode: ep ? Number(ep[1]) : i + 1, numbered: !!ep, thumbnail: v.thumbnail }
      })
    }
  })
}

// --- streams ------------------------------------------------------------------
async function getStreams (id) {
  const ls = live.liveStreams(id)
  if (ls) return ls
  const cid = id.split(':')[3]
  if (!/^\d+$/.test(cid || '')) return []
  return cached('open:stream:' + id, 12 * 60 * 60 * 1000, async () => {
    const res = await siteFetch(`${BASE}/templates/data/player?cid=${cid}`, { headers: { 'User-Agent': UA } })
    if (!res.ok) return []
    const d = JSON.parse(await res.text())
    if (/contentremoved/.test(d.stream || '')) return []
    const out = []
    if (/m3u8/.test(d.stream || '')) out.push({ url: d.stream, name: 'Open', description: 'HLS', behaviorHints: { notWebReady: true, bingeGroup: 'open-hls' } })
    if (/\.mp4$/.test(d.httpstream || '')) out.push({ url: d.httpstream, name: 'Open', description: 'MP4', behaviorHints: { bingeGroup: 'open-mp4' } })
    return out
  })
}

module.exports = {
  key: KEY,
  name: 'Open',
  live: live.live,
  listSeries,
  searchSeries,
  searchMovies,
  getMeta,
  getStreams
}
