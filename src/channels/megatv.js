// MEGA (megatv.com). Reads the site's public HTML; its WordPress API is blocked (405).
const { cached, getHtml, normalise } = require('../lib/http')
const { liveChannel } = require('../lib/live')

const BASE = 'https://www.megatv.com'
const KEY = 'megatv'
const MAX_EPISODE_PAGES = Number(process.env.MEGA_MAX_EPISODE_PAGES || 20) // 25 episodes per page

// Pages whose show cards together make up MEGA's series.
const SERIES_PAGES = [
  '/tag/current-season/',
  '/showtype/greekseries/',
  '/tag/archive/?stID=10',
  '/tag/megaclassics/'
]

// Live: the site plays MEGA live through Vindral's low-latency player (WebSocket),
// which has no HLS/DASH URL a Stremio player can open. So the live item opens the
// site's live page instead (externalUrl).
const LIVE_PAGE = BASE + '/live/'
const LOGO = BASE + '/wp-content/themes/megatv/common/imgs/favicon/android-icon-192x192.png'
const LIVE_BG = BASE + '/wp-content/themes/whsk_megatv.com/common/imgs/mega_poster.jpg'

const html = (path) => getHtml(path.startsWith('http') ? path : BASE + path)
const imgOf = ($img) => $img && ($img.attr('data-src') || $img.attr('src') || '').trim() || undefined
const rel = (href) => (href || '').replace(/^https?:\/\/www\.megatv\.com/, '')

// --- IDs --------------------------------------------------------------------
// Live:    megatv:live
// Show:    megatv:<showId>:<slug>                            -> /ekpompes/<showId>/<slug>/
// Episode: megatv:<showId>:<slug>:<type>:<postId>:<epSlug>   -> /<type>/<postId>/<epSlug>/
const LIVE_ID = `${KEY}:live`
const showIdFromPath = (p) => {
  const m = p.match(/^\/ekpompes\/(\d+)\/([^/]+)\/?$/)
  return m ? `${KEY}:${m[1]}:${m[2]}` : null
}
const showPathFromId = (id) => {
  const [, showId, slug] = id.split(':')
  return `/ekpompes/${showId}/${slug}/`
}
const episodePathFromVideoId = (id) => {
  const parts = id.split(':')
  if (parts.length < 6) return null
  const [type, postId, slug] = parts.slice(3, 6)
  return `/${type}/${postId}/${slug}/`
}

// --- live -------------------------------------------------------------------
// MEGA News has a plain HLS feed on MEGA's own CDN (Mainstreaming, msvdn.net).
const news = liveChannel(KEY, [
  { id: 'meganews', name: 'MEGA News', logo: 'mega.png', url: 'https://c98db5952cb54b358365984178fb898a.msvdn.net/live/S99841657/NU0xOarAMJ5X/playlist.m3u8' }
])

function live () {
  return [{
    id: LIVE_ID,
    type: 'tv',
    name: 'MEGA',
    poster: LOGO,
    posterShape: 'square',
    logo: LOGO,
    background: LIVE_BG,
    description: 'MEGA ζωντανά (ανοίγει το megatv.com: το MEGA δεν δίνει ζωντανό HLS)',
    language: 'ell',
    country: 'GR'
  }, ...news.live()]
}

function liveStreams (id) {
  if (id !== LIVE_ID) return news.liveStreams(id)
  return [{
    name: 'MEGA',
    description: 'Ζωντανά στο megatv.com (ανοίγει στον browser)',
    externalUrl: LIVE_PAGE
  }]
}

// --- series list --------------------------------------------------------------
async function showsOnPage (path) {
  return cached('page:' + path, 60 * 60 * 1000, async () => {
    const $ = await html(path)
    if (!$) return []
    const seen = new Map()
    $('a[href*="/ekpompes/"]').each((_, a) => {
      const id = showIdFromPath(rel($(a).attr('href')))
      if (!id || seen.has(id)) return
      // Cards keep the poster next to the link; menu links have no image.
      let $card = $(a)
      let $img = null
      for (let i = 0; i < 4 && $card.length; i++) {
        $img = $card.find('img').first()
        if ($img.length) break
        $card = $card.parent()
      }
      if (!$img || !$img.length) return
      const name = ($img.attr('alt') || $(a).text()).trim()
      if (!name) return
      seen.set(id, { id, type: 'series', name, poster: imgOf($img) })
    })
    return [...seen.values()]
  })
}

async function listSeries () {
  const pages = await Promise.all(SERIES_PAGES.map(p => showsOnPage(p).catch(() => [])))
  const out = new Map()
  for (const m of pages.flat()) if (!out.has(m.id)) out.set(m.id, m)
  return [...out.values()]
}

async function searchSeries (query) {
  const q = normalise(query)
  return (await listSeries()).filter(m => normalise(m.name).includes(q))
}

// megatv.com's movie pages (post type "tvmovies") are TV-schedule info pages
// with no video player, and the site search does not index them. Nothing to play.
async function searchMovies () {
  return []
}

// --- meta (show + episode list) ----------------------------------------------
async function getMeta (id) {
  if (id === LIVE_ID) return live()[0]
  const liveMeta = news.liveMeta(id)
  if (liveMeta) return liveMeta
  return cached('meta:' + id, 30 * 60 * 1000, async () => {
    const $ = await html(showPathFromId(id))
    if (!$) return null
    const name = ($('meta[property="og:title"]').attr('content') || $('title').text())
      .replace(/\s*\|\s*MEGA TV\s*$/, '').trim()
    const description = $('meta[name="description"]').attr('content') ||
      $('meta[property="og:description"]').attr('content')
    const background = $('meta[property="og:image"]').attr('content')

    // The "Περισσότερα" link points to the full, paged episode list.
    let episodes = []
    const moreHref = $('a').filter((_, a) => /\/episodes\/?\?/.test($(a).attr('href') || '')).first().attr('href')
    if (moreHref) {
      const u = new URL(moreHref, BASE)
      episodes = await getEpisodeList(u.searchParams.get('id'), u.searchParams.get('type'))
    }
    if (!episodes.length) episodes = parseEpisodeCards($) // short shows list everything on the show page

    // Site lists newest first. Number oldest = 1 when the title has no number.
    episodes.reverse()
    const videos = episodes.map((ep, i) => {
      const n = (ep.title.match(/Επεισόδιο\s+(\d+)/i) || [])[1]
      return {
        id: `${id}:${ep.type}:${ep.postId}:${ep.slug}`,
        title: ep.title,
        season: 1,
        episode: n ? Number(n) : i + 1,
        thumbnail: ep.thumbnail
      }
    })

    return {
      id,
      type: 'series',
      name,
      description,
      poster: background,
      posterShape: 'landscape',
      background,
      language: 'ell',
      country: 'GR',
      videos
    }
  })
}

async function getEpisodeList (seriesCode, type) {
  if (!seriesCode || !type) return []
  const qs = `?id=${encodeURIComponent(seriesCode)}&type=${encodeURIComponent(type)}`
  const all = []
  for (let page = 1; page <= MAX_EPISODE_PAGES; page++) {
    const path = page === 1 ? `/episodes/${qs}` : `/episodes/page/${page}/${qs}`
    const $ = await html(path)
    if (!$) break
    const eps = parseEpisodeCards($)
    if (!eps.length) break
    all.push(...eps)
    const hasNext = $('a').filter((_, a) => /Next page/i.test($(a).text())).length > 0
    if (!hasNext) break
  }
  return dedupe(all)
}

function parseEpisodeCards ($) {
  const out = []
  $('a.card__link').each((_, a) => {
    const m = rel($(a).attr('href')).match(/^\/([a-z]+shows|megasports)\/(\d+)\/([^/]+)\/?$/)
    if (!m) return
    const $card = $(a).closest('article, .card')
    const title = $(a).text().replace(/\s*-\s*$/, '').trim()
    out.push({ type: m[1], postId: m[2], slug: m[3], title, thumbnail: imgOf($card.find('img').first()) })
  })
  return dedupe(out)
}

function dedupe (eps) {
  const seen = new Set()
  return eps.filter(e => !seen.has(e.postId) && seen.add(e.postId))
}

// --- streams --------------------------------------------------------------------
async function getStreams (videoId) {
  const ls = liveStreams(videoId)
  if (ls) return ls
  const path = episodePathFromVideoId(videoId)
  if (!path) return []
  return cached('stream:' + videoId, 60 * 60 * 1000, async () => {
    const $ = await html(path)
    if (!$) return []
    const $p = $('[data-kwik_source]').first()
    const url = $p.attr('data-kwik_source')
    if (!url) return []
    const subs = $p.attr('data-kwik_subs')
    const label = ($p.attr('data-kwik_label') || '').trim()
    return [{
      url,
      name: 'MEGA',
      description: `${label}\nHLS · έως 1080p`,
      subtitles: subs ? [{ id: 'mega-el', url: subs, lang: 'ell' }] : [],
      behaviorHints: { notWebReady: true, bingeGroup: 'megatv-hls' }
    }]
  })
}

module.exports = {
  key: KEY,
  name: 'MEGA',
  live,
  listSeries,
  searchSeries,
  searchMovies,
  getMeta,
  getStreams
}
