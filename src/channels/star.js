// SPDX-License-Identifier: AGPL-3.0-or-later
// Star (star.gr/tv): live HLS, series and entertainment shows with their episodes (HLS, up to 1080p).
// Reads the site's public HTML. A show's episodes are on its page and its "tag_<n>" listings.
const { cached, getHtml, normalise, UA, uaFetch } = require('../lib/http')
const { liveChannel } = require('../lib/live')

const BASE = 'https://www.star.gr'
const KEY = 'star'

const live = liveChannel(KEY, [
  { id: 'live', name: 'Star', logo: 'star.png', url: 'https://livestar.siliconweb.com/starvod/star4/star4newhd.m3u8' },
  // Optional extra: Star's international feed, which also plays outside Greece.
  { id: 'international', name: 'Star International', logo: 'star-international.png', group: 'starint', url: 'https://livestar.siliconweb.com/starvod/star_int/star_inthd.m3u8' }
])

// Board sections: series and entertainment.
const SECTIONS = ['seires', 'psychagogia']
const MAX_TAG_PAGES = 8

const html = (path) => getHtml(path.startsWith('http') ? path : BASE + path)
const abs = (src) => src ? new URL(src, BASE).toString() : undefined
const tidy = (s) => (s || '').replace(/\s+/g, ' ').trim()

// --- IDs --------------------------------------------------------------------
// Live:    star:live
// Show:    star:<section>:<slug>            -> /tv/<section>/<slug>
// Episode: star:<section>:<slug>:<epSlug>   -> /tv/<section>/<slug>/<epSlug>
const showPath = (id) => { const [, sec, slug] = id.split(':'); return `/tv/${sec}/${slug}` }
// Ids come from requests too (local server), so every part must look like a star.gr
// path segment before it goes into a URL, a CSS selector or a RegExp.
const SEGMENT = /^[a-z0-9-]+$/
const validId = (id, parts) => { const p = String(id).split(':').slice(1); return p.length === parts && p.every(x => SEGMENT.test(x)) }
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')

// Cards: <a class="swiper-slide__link" href> + picture + .verticalSlider__info p (title).
function parseCards ($, re) {
  const out = []
  $('a.swiper-slide__link').each((_, a) => {
    const m = ($(a).attr('href') || '').match(re)
    if (!m) return
    const $item = $(a).parent()
    out.push({
      m,
      title: tidy($item.find('.verticalSlider__info p').first().text()),
      image: abs($item.find('img').first().attr('data-src')),
      overview: tidy($item.find('.hoveredSliderInfo__description').text()) || undefined
    })
  })
  return out
}

// --- series list --------------------------------------------------------------
async function listSeries () {
  return cached('star:shows', 60 * 60 * 1000, async () => {
    const lists = await Promise.all(SECTIONS.map(async sec => {
      const $ = await html('/tv/' + sec).catch(() => null)
      if (!$) return []
      return parseCards($, new RegExp(`^/tv/(${sec})/([a-z0-9-]+)$`))
        .filter(c => c.title)
        .map(c => ({ id: `${KEY}:${c.m[1]}:${c.m[2]}`, type: 'series', name: c.title, poster: c.image }))
    }))
    const seen = new Set()
    return lists.flat().filter(m => !seen.has(m.id) && seen.add(m.id))
  })
}

async function searchSeries (query) {
  const q = normalise(query)
  return (await listSeries()).filter(m => normalise(m.name).includes(q))
}

// star.gr/tv/tainies has only trailers of the films Star airs: nothing to play.
async function searchMovies () {
  return []
}

// --- meta ---------------------------------------------------------------------
// An episode is "...-epeisodio-<n>..." (series) or "<ddmmyyyy>-<show>" (daily shows); not trailers.
const isEpisode = (slug) => /epeisodio|^\d{7,8}-/.test(slug) && !/trailer|erhetai|erxetai/.test(slug)
// Daily shows: the date is in the title ("29.6.2026 - ..."); the slug drops leading zeros.
const dateOf = (title, slug) => {
  const t = (title || '').match(/(\d{1,2})[./](\d{1,2})[./](\d{4})/)
  if (t) return Number(t[3] + t[2].padStart(2, '0') + t[1].padStart(2, '0'))
  const m = slug.match(/^(\d{2})(\d{2})(\d{4})-/)
  return m ? Number(m[3] + m[2] + m[1]) : 0
}

async function getMeta (id) {
  const lm = live.liveMeta(id)
  if (lm) return lm
  if (!validId(id, 2)) return null
  return cached('star:meta:' + id, 30 * 60 * 1000, async () => {
    const path = showPath(id)
    const $ = await html(path)
    if (!$) return null
    const card = (await listSeries()).find(s => s.id === id)
    const name = tidy($('meta[property="og:title"]').attr('content')) || (card && card.name)
    const description = $('meta[name="description"]').attr('content') || $('meta[property="og:description"]').attr('content')
    const background = $('meta[property="og:image"]').attr('content')

    const tags = [...new Set($(`a[href^="${path}/tag_"]`).map((_, a) => $(a).attr('href')).get())].slice(0, MAX_TAG_PAGES)
    const pages = [$, ...(await Promise.all(tags.map(t => html(t).catch(() => null)))).filter(Boolean)]
    const re = new RegExp(`^${escapeRe(path)}/([a-z0-9-]+)$`)
    const seen = new Map()
    for (const p of pages) {
      for (const c of parseCards(p, re)) {
        const slug = c.m[1]
        if (isEpisode(slug) && !seen.has(slug)) seen.set(slug, c)
      }
    }

    const eps = [...seen.entries()].map(([slug, c]) => {
      const ep = slug.match(/epeisodio-(\d+)/)
      const season = slug.match(/(\d+)os-kuklos/)
      return { slug, c, season: season ? Number(season[1]) : 1, episode: ep ? Number(ep[1]) : 0, date: dateOf(c.title, slug) }
    }).sort((a, b) => a.season - b.season || a.episode - b.episode || a.date - b.date)

    return {
      id,
      type: 'series',
      name,
      description,
      poster: card ? card.poster : background,
      background,
      language: 'ell',
      country: 'GR',
      videos: eps.map((e, i) => ({
        id: `${id}:${e.slug}`,
        title: e.c.title || e.slug,
        season: e.season,
        episode: e.episode || i + 1,
        numbered: !!e.episode,
        thumbnail: e.c.image,
        overview: e.c.overview
      }))
    }
  })
}

// --- streams ------------------------------------------------------------------
async function getStreams (id) {
  const ls = live.liveStreams(id)
  if (ls) return ls
  const parts = id.split(':')
  if (!validId(id, 3)) return []
  return cached('star:stream:' + id, 12 * 60 * 60 * 1000, async () => {
    const $ = await html(`/tv/${parts[1]}/${parts[2]}/${parts[3]}`)
    if (!$) return []
    const key = $('[data-video]').first().attr('data-video')
    if (!key) return []
    let url = `https://deliver2.siliconweb.com/kwik/star.m3u8?key=${encodeURIComponent(key)}`
    // The kwik link redirects to the real playlist; hand the player the final URL.
    const res = await uaFetch(url, { method: 'HEAD', redirect: 'manual', headers: { 'User-Agent': UA } }).catch(() => null)
    const loc = res && res.headers.get('location')
    if (loc) url = new URL(loc, url).toString()
    const title = tidy($('meta[property="og:title"]').attr('content'))
    return [{
      url,
      name: 'Star',
      description: `${title}\nHLS · έως 1080p`,
      behaviorHints: { notWebReady: true, bingeGroup: 'star-hls' }
    }]
  })
}

module.exports = {
  key: KEY,
  name: 'Star',
  live: live.live,
  liveGroups: live.groups,
  listSeries,
  searchSeries,
  searchMovies,
  getMeta,
  getStreams
}
