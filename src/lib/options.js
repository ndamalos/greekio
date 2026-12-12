// SPDX-License-Identifier: AGPL-3.0-or-later
// Install options, picked on /configure and carried in the install URL's first path
// segment as tokens joined by "-" (short, typable on a TV box, and the same answer
// for everyone with the same URL, so it works from static files plus the Worker):
//
//   kids sports starint cyprus   optional extra live channels (lib/extras.js)
//   el                           Greek row names and description (default English)
//   q1080 | qauto                only the "1080p" or only the "Auto" stream (default both)
//   nolive | noseries            leave the Live row / the Series rows off the Board
//   noradio                      leave the Radio row off the Board
//   x<channel>                   hide a channel from the rows (it stays in search)
//   n<station>                   leave a radio station (id after "radio:") out of the Radio row
//   r<channel>                   give a channel's series their own row
//
//   /kids-el-q1080-xskai-rmegatv/manifest.json
//
// Every channel is still fetched and built; options only decide what the Board shows.
// Used by the local server (src/index.js, src/addon.js) and by the Worker.
const extras = require('./extras')

const FLAGS = ['el', 'q1080', 'qauto', 'nolive', 'noseries', 'noradio']
const DEFAULTS = Object.freeze({ extras: [], lang: 'en', quality: 'both', noLive: false, noSeries: false, noRadio: false, hide: [], rows: [], noStations: [] })

// "kids-el-xskai" -> options, or null if any token is unknown (so "catalog", "meta" etc.
// are never taken for options).
function parse (segment) {
  if (!segment || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(segment)) return null
  const o = { ...DEFAULTS, extras: [], hide: [], rows: [], noStations: [] }
  for (const t of segment.split('-')) {
    if (extras.KEYS.includes(t)) o.extras.push(t)
    else if (t === 'el') o.lang = 'el'
    else if (t === 'q1080') o.quality = '1080p'
    else if (t === 'qauto') o.quality = 'auto'
    else if (t === 'nolive') o.noLive = true
    else if (t === 'noseries') o.noSeries = true
    else if (t === 'noradio') o.noRadio = true
    else if (/^x[a-z0-9]+$/.test(t)) o.hide.push(t.slice(1))
    else if (/^r[a-z0-9]+$/.test(t)) o.rows.push(t.slice(1))
    else if (/^n[a-z0-9]+$/.test(t)) o.noStations.push(t.slice(1))
    else return null
  }
  o.extras = extras.KEYS.filter(k => o.extras.includes(k))
  o.hide = [...new Set(o.hide)].sort()
  o.rows = [...new Set(o.rows)].filter(k => !o.hide.includes(k)).sort()
  o.noStations = [...new Set(o.noStations)].sort()
  return o
}

// Options -> the canonical segment ('' for the defaults).
function format (o) {
  o = { ...DEFAULTS, ...o }
  return [
    ...extras.KEYS.filter(k => (o.extras || []).includes(k)),
    o.lang === 'el' && 'el',
    o.quality === '1080p' && 'q1080',
    o.quality === 'auto' && 'qauto',
    o.noLive && 'nolive',
    o.noSeries && 'noseries',
    o.noRadio && 'noradio',
    ...[...new Set(o.hide || [])].sort().map(k => 'x' + k),
    ...[...new Set(o.rows || [])].filter(k => !(o.hide || []).includes(k)).sort().map(k => 'r' + k),
    ...[...new Set(o.noStations || [])].sort().map(k => 'n' + k)
  ].filter(Boolean).join('-')
}

// The SDK passes `config` to handlers; the server stores the options there.
const from = (config) => ({ ...DEFAULTS, ...(config || {}) })
const isDefault = (o) => format(o) === ''

// Board rows changed from the default single Series row? Then search moves to its own
// search-only catalog so it still covers every channel without duplicates.
const splitSeries = (o) => o.noSeries || o.hide.length > 0 || o.rows.length > 0

const TEXT = {
  en: { live: 'Live', radio: 'Radio', series: 'Series', movies: 'Movies', search: 'Greekio search', own: (n) => `${n} Series`, desc: 'Live TV, radio and series from Greek channels. Channels: ' },
  el: { live: 'Live', radio: 'Ραδιόφωνο', series: 'Σειρές', movies: 'Ταινίες', search: 'Αναζήτηση Greekio', own: (n) => `${n} Σειρές`, desc: 'Ζωντανή τηλεόραση, ραδιόφωνο και σειρές από ελληνικά κανάλια. Κανάλια: ' }
}

// The manifest for one install. chans: [{ key, name, series }] in row order.
function manifestFor (base, o, chans) {
  const t = TEXT[o.lang] || TEXT.en
  const search = [{ name: 'search', isRequired: false }]
  const catalogs = []
  if (!o.noLive) catalogs.push({ type: 'tv', id: 'gr-live', name: t.live })
  if (!o.noRadio) catalogs.push({ type: 'tv', id: 'gr-radio', name: t.radio })
  if (!splitSeries(o)) {
    catalogs.push({ type: 'series', id: 'gr-shows', name: t.series, extra: search })
  } else {
    const shown = chans.filter(c => c.series && !o.hide.includes(c.key))
    if (!o.noSeries) {
      if (shown.some(c => !o.rows.includes(c.key))) catalogs.push({ type: 'series', id: 'gr-shows', name: t.series })
      for (const c of shown.filter(c => o.rows.includes(c.key))) catalogs.push({ type: 'series', id: 'gr-shows-' + c.key, name: t.own(c.name) })
    }
    catalogs.push({ type: 'series', id: 'gr-search', name: t.search, extra: [{ name: 'search', isRequired: true }] })
  }
  catalogs.push({ type: 'movie', id: 'gr-movies', name: t.movies, extra: [{ name: 'search', isRequired: true }] })
  return {
    ...base,
    description: t.desc + chans.map(c => c.name).join(', '),
    catalogs,
    behaviorHints: { ...base.behaviorHints, configurable: isDefault(o) }
  }
}

// Series catalog for one install. shows: [{ meta, ch }] (ch = channel key), all channels.
// Returns metas. prefiltered: shows already are the search results (local server).
function seriesCatalog (id, shows, o, search, prefiltered = false) {
  if (search && !prefiltered) {
    const q = norm(search)
    shows = shows.filter(s => norm(s.meta.name).includes(q))
  }
  if (id === 'gr-search') return search ? shows.map(s => s.meta) : []
  if (id === 'gr-shows') {
    if (!splitSeries(o)) return shows.map(s => s.meta)
    return search ? [] : shows.filter(s => !o.hide.includes(s.ch) && !o.rows.includes(s.ch)).map(s => s.meta)
  }
  const m = id.match(/^gr-shows-([a-z0-9]+)$/)
  if (m && !search) return shows.filter(s => s.ch === m[1] && !o.hide.includes(s.ch)).map(s => s.meta)
  return []
}

// Live row: main channels plus the picked extras, minus hidden channels. Radio row
// (row 'radio'): the feeds in group 'radio', minus stations left out with n<id>. feeds: [{ meta, group }] (group = extras
// key, 'radio' or null).
const liveFilter = (feeds, o, row = 'live') => feeds.filter(f => row === 'radio'
  ? f.group === 'radio' && !(o.noStations || []).includes(String(f.meta.id).split(':')[1])
  : f.group !== 'radio' && (!f.group || o.extras.includes(f.group)) && !o.hide.includes(String(f.meta.id).split(':')[0]))

// "1080p only" / "Auto only": drops the other choice where lib/quality.js made both.
function filterQuality (streams, o) {
  if (!Array.isArray(streams) || o.quality === 'both') return streams
  const is = (s, q) => String(s && s.name).endsWith(' · ' + q)
  if (!streams.some(s => is(s, '1080p')) || !streams.some(s => is(s, 'Auto'))) return streams
  const drop = o.quality === '1080p' ? 'Auto' : '1080p'
  return streams.filter(s => !is(s, drop))
}

const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// Express middleware: /<options>/... -> /<sdk config>/..., so the SDK router passes the
// options to the handlers as `config`.
function middleware (req, res, next) {
  const m = req.url.match(/^\/([^/?]+)(\/.*)$/)
  const o = m && parse(m[1])
  if (o) req.url = '/' + encodeURIComponent(JSON.stringify(o)) + m[2]
  next()
}

module.exports = { FLAGS, DEFAULTS, TEXT, parse, format, from, isDefault, splitSeries, manifestFor, seriesCatalog, liveFilter, filterQuality, middleware }
