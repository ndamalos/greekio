// SPDX-License-Identifier: AGPL-3.0-or-later
// ANT1 (antenna.gr): live HLS, shows and series with their episodes (MP4 from ANT1's VOD CDN).
// The site's own endpoints: /templates/data/PlayerDataGraphQL_v2 (one video) and
// /templates/data/WEBTVvideosPerCategory (a show's videos, 15 a page, cursor paging).
// antenna.gr plays only a show's latest episodes for free; older ones link to ANT1+ (account only).
const { cached, getHtml, normalise, UA, siteFetch } = require('../lib/http')
const { liveChannel } = require('../lib/live')

const BASE = 'https://www.antenna.gr'
const KEY = 'ant1'
const MAX_EPISODE_PAGES = Number(process.env.ANT1_MAX_EPISODE_PAGES || 30) // 15 episodes per page

const live = liveChannel(KEY, [
  { id: 'live', name: 'ANT1', logo: 'ant1.png', url: 'https://mcdn.antennaplus.gr/live/media0/Ant1/HLS/Ant1.m3u8' }
])

const html = (path) => getHtml(path.startsWith('http') ? path : BASE + path)
const tidy = (s) => (s || '').replace(/\s+/g, ' ').trim()

// --- IDs --------------------------------------------------------------------
// Live:    ant1:live
// Show:    ant1:show:<slug>           -> https://www.antenna.gr/<slug>
// Episode: ant1:show:<slug>:<cid>     -> /watch/<cid>/...
const slugOf = (href) => {
  const u = new URL(href, BASE + '/')
  if (!/(^|\.)antenna\.gr$/.test(u.hostname)) return null
  const m = u.pathname.match(/^\/([A-Za-z0-9-]+)\/?$/)
  return m ? m[1] : null
}

async function playerData (cid) {
  return cached('ant1:player:' + cid, 12 * 60 * 60 * 1000, async () => {
    const res = await siteFetch(`${BASE}/templates/data/PlayerDataGraphQL_v2?cid=${encodeURIComponent(cid)}`, { headers: { 'User-Agent': UA } })
    if (!res.ok) throw new Error(`${res.status} for player data ${cid}`)
    return res.json()
  })
}

// --- series list --------------------------------------------------------------
async function listSeries () {
  return cached('ant1:shows', 60 * 60 * 1000, async () => {
    const $ = await html('/shows')
    if (!$) return []
    const out = new Map()
    $('a[href]').each((_, el) => {
      const href = $(el).attr('href') || ''
      const slug = slugOf(href)
      if (!slug || slug === 'shows' || slug === 'watch' || slug === 'tv' || slug === 'live') return
      const id = `${KEY}:show:${slug}`
      const name = tidy($(el).find('h2, .title, .show-title').text() || $(el).attr('title') || $(el).text())
      const poster = $(el).find('img').attr('src') || $(el).closest('article, div').find('img').attr('src')
      if (!name || out.has(id)) return
      out.set(id, { id, type: 'series', name, poster, posterShape: 'landscape' })
    })
    return [...out.values()]
  })
}

async function searchSeries (query) {
  const q = normalise(query)
  return (await listSeries()).filter(m => normalise(m.name).includes(q))
}

// ANT1's films are on ANT1+ (an account service), not on antenna.gr.
async function searchMovies () {
  return []
}

// --- meta ---------------------------------------------------------------------
function parseVideoCards ($) {
  const out = []
  $('a[href^="/watch/"]').each((_, a) => {
    const m = ($(a).attr('href') || '').match(/^\/watch\/([a-z0-9]+)\//)
    if (!m) return
    out.push({
      cid: m[1],
      title: tidy($(a).find('h2').text() || $(a).text()),
      thumbnail: $(a).find('img').attr('src'),
      overview: tidy($(a).find('.excerpt').text()) || undefined
    })
  })
  return out
}

async function categoryVideos (categoryId) {
  const all = []
  let after = ''
  for (let page = 0; page < MAX_EPISODE_PAGES; page++) {
    const $ = await html(`/templates/data/WEBTVvideosPerCategory?cid=${categoryId}${after ? '&after=' + encodeURIComponent(after) : ''}`)
    if (!$) break
    const items = parseVideoCards($)
    all.push(...items)
    const $c = $('#webtvCursorData')
    // Pages also hold ANT1+ links (account only); those are skipped, so a page can add nothing.
    if (!$c.length || $c.attr('data-hasnext') !== 'true') break
    after = $c.attr('data-cursor')
  }
  return all
}

async function getMeta (id) {
  const lm = live.liveMeta(id)
  if (lm) return lm
  return cached('ant1:meta:' + id, 30 * 60 * 1000, async () => {
    const slug = id.split(':')[2]
    const [$, $v] = await Promise.all([html('/' + slug), html(`/${slug}/videos`).catch(() => null)])
    if (!$) return null
    const card = (await listSeries()).find(s => s.id === id)
    const name = card ? card.name : tidy($('title').text().split('/').pop())
    const description = $('meta[name="description"]').attr('content') || $('meta[property="og:description"]').attr('content')
    const background = $('meta[property="og:image"]').attr('content') || (card && card.poster)

    // The show page lists a few videos; one of them tells us the show's video category.
    let videos = [...($v ? parseVideoCards($v) : []), ...parseVideoCards($)]
    // Trailers sit in a shared "ANT1 Trailers" category (numeric id): not the show's own.
    for (const v of videos.slice(0, 3)) {
      const info = await playerData(v.cid).catch(() => null)
      if (info && info.category_id && !/^\d+$/.test(info.category_id) && !/trailer/i.test(info.Show || '')) {
        videos = [...await categoryVideos(info.category_id), ...videos]
        break
      }
    }
    const seen = new Set()
    videos = videos.filter(v => !seen.has(v.cid) && seen.add(v.cid)).reverse() // newest first on the site

    return {
      id,
      type: 'series',
      name,
      description,
      poster: card ? card.poster : background,
      posterShape: 'landscape',
      background,
      language: 'ell',
      country: 'GR',
      videos: videos.map((v, i) => {
        const ep = v.title.match(/ΕΠΕΙΣΟΔΙΟ\s+(\d+)/i)
        const season = v.title.match(/(\d+)\s*(?:η|ος)?\s*ΣΕΖΟΝ/i) || v.title.match(/ΚΥΚΛΟΣ\s+(\d+)/i)
        return {
          id: `${id}:${v.cid}`,
          title: v.title,
          season: season ? Number(season[1]) : 1,
          episode: ep ? Number(ep[1]) : i + 1,
          numbered: !!ep,
          thumbnail: v.thumbnail,
          overview: v.overview
        }
      })
    }
  })
}

// --- streams ------------------------------------------------------------------
async function getStreams (id) {
  const ls = live.liveStreams(id)
  if (ls) return ls
  const cid = id.split(':')[3]
  if (!cid) return []
  const d = await playerData(cid)
  const url = d && (d.url || d.video_url)
  if (!url) return []
  return [{
    url,
    name: 'ANT1',
    description: `${tidy(d.title)}\nMP4`,
    subtitles: d.subtitle ? [{ id: 'ant1-' + (d.slang || 'el'), url: d.subtitle, lang: d.slang || 'ell' }] : [],
    behaviorHints: { bingeGroup: 'ant1-mp4' }
  }]
}

module.exports = {
  key: KEY,
  name: 'ANT1',
  live: live.live,
  listSeries,
  searchSeries,
  searchMovies,
  getMeta,
  getStreams
}
