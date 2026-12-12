// SPDX-License-Identifier: AGPL-3.0-or-later
// ΕΡΤ Αρχείο (archive.ert.gr): ERT's own free archive. Classic ERT drama, period,
// comedy and adventure series and kids' series, full episodes, played from ERT's server.
//
// archive.ert.gr is WordPress; its public REST API (/wp-json/wp/v2/posts) lists the
// posts of each category. Each post is one episode: the title is the series name
// ("ΑΓΝΩΣΤΟΣ, Ο"), the body has "Επεισόδιο:002", "Χρονολογία Παραγωγής 1988",
// "Ημερομηνία Πρώτης Προβολής 27/01/1988" and the player iframe
// (dt-uni-vod-arxeio-mp4.php?f=<path>). The player plays
// mediastream.ert.gr/vodedge/_definst_/mp4:archive/<path>/playlist.m3u8 for the world;
// items the archive marks Greece-only switch to a GR-only path, so this module offers
// the worldwide path only and availability hides any that don't answer (Dec 2026).
// robots.txt only disallows /wp-admin/.
const crypto = require('crypto')
const { cached, siteFetch, normalise } = require('../lib/http')

const KEY = 'ertarchive'
const SITE = 'https://archive.ert.gr'
const HLS = (path) => `https://mediastream.ert.gr/vodedge/_definst_/mp4:archive/${path}/playlist.m3u8`
// Categories: series (ΜΥΘΟΠΛΑΣΙΑ - ΔΡΑΜΑΤΟΠΟΙΗΜΕΝΕΣ ΣΕΙΡΕΣ: κωμωδία 394, δράμα 395,
// εποχής 396, περιπέτεια/αστυνομική 686) and kids' series (398, 680).
const CATEGORIES = [394, 395, 396, 686, 398, 680]
const MAX_PAGES = 30 // 100 posts a page
const DAY = 24 * 60 * 60 * 1000

// One pass, so "&amp;quot;" becomes "&quot;" and is not unescaped twice.
const ENTITIES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' }
const decode = (s) => String(s || '').replace(/&(#\d{1,7}|[a-z]+);/g, (m, e) => {
  if (e[0] !== '#') return ENTITIES[e] ?? m
  const n = Number(e.slice(1))
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m
})
const text = (html) => decode(String(html || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()

// "ΑΓΝΩΣΤΟΣ, Ο" -> "Ο ΑΓΝΩΣΤΟΣ" (the archive files titles article-last)
function displayName (title) {
  const m = title.match(/^(.*),\s*(Ο|Η|ΤΟ|ΟΙ|ΤΑ|ΤΗΣ|ΤΟΥ)$/)
  return m ? `${m[2]} ${m[1]}` : title
}
const seriesKey = (title) => crypto.createHash('sha1').update(normalise(title)).digest('hex').slice(0, 12)

// The "Πλήρης Τεκμηρίωση" block is label/value pairs: <p><strong>Label<br /></strong>value</p>
function field (html, label) {
  const re = new RegExp(`<strong>${label}(?:<br\\s*/?>)?\\s*</strong>(?:<br\\s*/?>)?([\\s\\S]*?)</p>`)
  const m = html.match(re)
  return m ? text(m[1]) : ''
}

// One post -> episode fields, or null if it has no player.
function parsePost (p) {
  const html = (p.content && p.content.rendered) || ''
  const path = (html.match(/dt-uni-vod-arxeio-mp4\.php\?f=([A-Za-z0-9_/.-]+)/) || [])[1]
  if (!path || path.includes('..')) return null
  const ep = Number((text(html).match(/Επεισόδιο:\s*0*(\d+)/) || [])[1]) || null
  const year = (field(html, 'Χρονολογία Παραγωγής').match(/\d{4}/) || [])[0]
  const aired = (field(html, 'Ημερομηνία Πρώτης Προβολής').match(/(\d{2})\/(\d{2})\/(\d{4})/) || []).slice(1)
  const media = p._embedded && p._embedded['wp:featuredmedia'] && p._embedded['wp:featuredmedia'][0]
  return {
    postId: p.id,
    title: decode(p.title && p.title.rendered).trim(),
    episode: ep,
    year,
    released: aired.length === 3 ? `${aired[2]}-${aired[1]}-${aired[0]}T00:00:00.000Z` : undefined,
    summary: field(html, 'Περίληψη') || undefined, // about the series
    overview: field(html, 'Περιγραφή Περιεχομένου') || undefined, // about this episode
    image: media && media.source_url,
    path
  }
}

async function posts () {
  return cached('ertarchive:posts', DAY, async () => {
    const out = []
    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = `${SITE}/wp-json/wp/v2/posts?categories=${CATEGORIES.join(',')}&per_page=100&page=${page}` +
        '&_embed=wp:featuredmedia&_fields=id,title,content,_links,_embedded'
      const res = await siteFetch(url, { headers: { Accept: 'application/json' } })
      if (res.status === 400) break // past the last page
      if (!res.ok) throw new Error(`archive.ert.gr ${res.status}`)
      const batch = await res.json()
      out.push(...batch.map(parsePost).filter(Boolean))
      if (batch.length < 100) break
    }
    return out
  })
}

// Series built from the posts: one per title, episodes in order.
async function allSeries () {
  return cached('ertarchive:series', DAY, async () => {
    const by = new Map()
    for (const e of await posts()) {
      const k = seriesKey(e.title)
      if (!by.has(k)) by.set(k, { key: k, title: e.title, eps: [] })
      by.get(k).eps.push(e)
    }
    for (const s of by.values()) {
      s.eps.sort((a, b) => (a.episode || 1e6) - (b.episode || 1e6) || (a.released || '').localeCompare(b.released || '') || a.postId - b.postId)
      s.year = s.eps.map(e => e.year).filter(Boolean).sort()[0]
      s.image = (s.eps.find(e => e.image) || {}).image
      s.summary = (s.eps.find(e => e.summary) || {}).summary
    }
    return [...by.values()]
  })
}

const card = (s) => ({
  id: `${KEY}:${s.key}`,
  type: 'series',
  name: displayName(s.title),
  poster: s.image,
  posterShape: 'landscape',
  background: s.image,
  description: s.summary,
  releaseInfo: s.year
})

async function listSeries () {
  return (await allSeries()).map(card)
}

async function searchSeries (query) {
  const q = normalise(query)
  return (await allSeries()).filter(s => normalise(displayName(s.title)).includes(q) || normalise(s.title).includes(q)).map(card)
}

async function find (id) {
  const k = String(id).split(':')[1]
  if (!/^[0-9a-f]{12}$/.test(k || '')) return null
  return (await allSeries()).find(s => s.key === k) || null
}

async function getMeta (id) {
  const s = await find(id)
  if (!s) return null
  const seen = new Set()
  return {
    ...card(s),
    language: 'ell',
    country: 'GR',
    videos: s.eps.map((e, i) => {
      // Two posts can carry the same number (parts); keep the order, number them apart.
      let n = e.episode || i + 1
      while (seen.has(n)) n++
      seen.add(n)
      return {
        id: `${KEY}:${s.key}:${e.postId}`,
        title: `Επεισόδιο ${n}`,
        season: 1,
        episode: n,
        released: e.released,
        overview: e.overview || e.summary,
        thumbnail: e.image
      }
    })
  }
}

async function getStreams (id) {
  const [, k, post] = String(id).split(':')
  if (!/^\d+$/.test(post || '')) return []
  const s = await find(`${KEY}:${k}`)
  const e = s && s.eps.find(x => String(x.postId) === post)
  if (!e) return []
  return [{
    url: HLS(e.path),
    name: 'ΕΡΤ Αρχείο',
    description: 'HLS',
    behaviorHints: { notWebReady: true, bingeGroup: 'ertarchive-hls' }
  }]
}

module.exports = {
  key: KEY,
  name: 'ΕΡΤ Αρχείο',
  listSeries,
  searchSeries,
  getMeta,
  getStreams,
  _test: { parsePost, displayName }
}
