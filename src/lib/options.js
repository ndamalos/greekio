// SPDX-License-Identifier: AGPL-3.0-or-later
// Install options, picked on /configure and carried in the install URL's first path
// segment as tokens joined by "-" (short, typable on a TV box, and the same answer
// for everyone with the same URL, so it works from static files plus the Worker):
//
//   kids sports starint cyprus regional  optional extra live channels (lib/extras.js)
//   el                           Greek row names and description (default English)
//   q1080 | qauto                accepted from old links and ignored (episodes have one Auto stream)
//   nolive | noseries            leave the Live row / the combined Series row off the Board
//   noradio                      leave the Radio row off the Board (it is on, every station, by default)
//   nofilms                      leave the Films row off the Board (films stay in search)
//   p<station>                   Radio row with only the picked stations (id after "radio:")
//   n<station>                   Radio row without that station (the page uses whichever list is shorter)
//   radio                        accepted (from links of 13 Dec 2026, when Radio was opt-in); the default
//   x<channel>                   hide a channel from the rows (it stays in search)
//   r<channel>                   give a channel's series their own row (also with noseries)
//
//   /kids-el-xskai-rmegatv/manifest.json
//
// Every channel is still fetched and built; options only decide what the Board shows.
// Used by the local server (src/index.js, src/addon.js) and by the Worker.
const extras = require('./extras')

const FLAGS = ['el', 'q1080', 'qauto', 'nolive', 'noseries', 'radio', 'noradio', 'nofilms']
const DEFAULTS = Object.freeze({ extras: [], lang: 'en', noLive: false, noSeries: false, noFilms: false, radio: true, hide: [], rows: [], stations: [], noStations: [] })

// "kids-el-xskai" -> options, or null if any token is unknown (so "catalog", "meta" etc.
// are never taken for options).
function parse (segment) {
  if (!segment || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(segment)) return null
  const o = { ...DEFAULTS, extras: [], hide: [], rows: [], stations: [], noStations: [] }
  let noRadio = false
  // Flags first: "radio" and "regional" would otherwise read as r<channel>.
  for (const t of segment.split('-')) {
    if (extras.KEYS.includes(t)) o.extras.push(t)
    else if (t === 'el') o.lang = 'el'
    else if (t === 'q1080' || t === 'qauto') { /* old links: one Auto stream now */ }
    else if (t === 'nolive') o.noLive = true
    else if (t === 'noseries') o.noSeries = true
    else if (t === 'radio') { /* the default */ }
    else if (t === 'noradio') noRadio = true
    else if (t === 'nofilms') o.noFilms = true
    else if (/^x[a-z0-9]+$/.test(t)) o.hide.push(t.slice(1))
    else if (/^r[a-z0-9]+$/.test(t)) o.rows.push(t.slice(1))
    else if (/^p[a-z0-9]+$/.test(t)) o.stations.push(t.slice(1))
    else if (/^n[a-z0-9]+$/.test(t)) o.noStations.push(t.slice(1))
    else return null
  }
  if (noRadio) Object.assign(o, { radio: false, stations: [], noStations: [] })
  o.extras = extras.KEYS.filter(k => o.extras.includes(k))
  o.hide = [...new Set(o.hide)].sort()
  o.rows = [...new Set(o.rows)].filter(k => !o.hide.includes(k)).sort()
  o.stations = [...new Set(o.stations)].sort()
  o.noStations = o.stations.length ? [] : [...new Set(o.noStations)].sort()
  return o
}

// Options -> the canonical segment ('' for the defaults).
function format (o) {
  o = { ...DEFAULTS, ...o }
  return [
    ...extras.KEYS.filter(k => (o.extras || []).includes(k)),
    o.lang === 'el' && 'el',
    o.noLive && 'nolive',
    o.noSeries && 'noseries',
    !o.radio && 'noradio',
    o.noFilms && 'nofilms',
    ...[...new Set(o.hide || [])].sort().map(k => 'x' + k),
    ...[...new Set(o.rows || [])].filter(k => !(o.hide || []).includes(k)).sort().map(k => 'r' + k),
    ...(o.radio ? [...new Set(o.stations || [])].sort().map(k => 'p' + k) : []),
    ...(o.radio && !(o.stations || []).length ? [...new Set(o.noStations || [])].sort().map(k => 'n' + k) : [])
  ].filter(Boolean).join('-')
}

// The SDK passes `config` to handlers; the server stores the options there.
const from = (config) => ({ ...DEFAULTS, ...(config || {}) })
const isDefault = (o) => format(o) === ''

// Board rows changed from the default single Series row? Then search moves to its own
// search-only catalog so it still covers every channel without duplicates.
const splitSeries = (o) => o.noSeries || o.hide.length > 0 || o.rows.length > 0

// Row names start with "Greekio", as other add-ons do, so people can tell our rows
// apart on a Board with several add-ons (Nikos, Dec 2026).
const TEXT = {
  en: { live: 'Greekio Live', radio: 'Greekio Radio', series: 'Greekio Series', movies: 'Greekio Films', search: 'Greekio search', own: (n) => `Greekio ${n} Series`, desc: 'Live TV, radio, series and films from Greek channels. Channels: ' },
  el: { live: 'Greekio Live', radio: 'Greekio Ραδιόφωνο', series: 'Greekio Σειρές', movies: 'Greekio Ταινίες', search: 'Αναζήτηση Greekio', own: (n) => `Greekio ${n} Σειρές`, desc: 'Ζωντανή τηλεόραση, ραδιόφωνο, σειρές και ταινίες από ελληνικά κανάλια. Κανάλια: ' }
}

// The manifest for one install. chans: [{ key, name, series }] in row order.
function manifestFor (base, o, chans) {
  const t = TEXT[o.lang] || TEXT.en
  const search = [{ name: 'search', isRequired: false }]
  const catalogs = []
  if (!o.noLive) catalogs.push({ type: 'tv', id: 'gr-live', name: t.live })
  if (o.radio) catalogs.push({ type: 'tv', id: 'gr-radio', name: t.radio })
  if (!splitSeries(o)) {
    catalogs.push({ type: 'series', id: 'gr-shows', name: t.series, extra: search })
  } else {
    const shown = chans.filter(c => c.series && !o.hide.includes(c.key))
    // noseries drops the combined row only: own rows stay (e.g. just a MEGA row).
    if (!o.noSeries && shown.some(c => !o.rows.includes(c.key))) catalogs.push({ type: 'series', id: 'gr-shows', name: t.series })
    for (const c of shown.filter(c => o.rows.includes(c.key))) catalogs.push({ type: 'series', id: 'gr-shows-' + c.key, name: t.own(c.name) })
    catalogs.push({ type: 'series', id: 'gr-search', name: t.search, extra: [{ name: 'search', isRequired: true }] })
  }
  // Films: a row on the Board (with search), or search only with nofilms.
  catalogs.push({ type: 'movie', id: 'gr-movies', name: t.movies, extra: [{ name: 'search', isRequired: !!o.noFilms }] })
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

// Films row and film search. films: [{ meta, ch }]. The row leaves out hidden
// channels (x<channel>); search covers every channel, as for series.
function movieCatalog (films, o, search) {
  if (search) {
    const q = norm(search)
    return films.filter(f => norm(f.meta.name).includes(q)).map(f => f.meta)
  }
  if (o.noFilms) return []
  return films.filter(f => !o.hide.includes(f.ch)).map(f => f.meta)
}

// Live row: main channels plus the picked extras, minus hidden channels. Radio row
// (row 'radio'): the feeds in group 'radio', only the picked ones (p<id>) if any, minus
// stations left out with n<id>. feeds: [{ meta, group }] (group = extras key,
// 'radio' or null).
const radioPicked = (o, id) => (o.stations || []).length ? o.stations.includes(id) : !(o.noStations || []).includes(id)
const liveFilter = (feeds, o, row = 'live') => feeds.filter(f => row === 'radio'
  ? f.group === 'radio' && radioPicked(o, String(f.meta.id).split(':')[1])
  : f.group !== 'radio' && (!f.group || o.extras.includes(f.group)) && !o.hide.includes(String(f.meta.id).split(':')[0]))

// One Auto stream per episode: streams built before that (cached in the static build)
// can still hold a fixed "· 1080p" choice next to "· Auto"; keep only Auto.
function filterQuality (streams) {
  if (!Array.isArray(streams)) return streams
  const is = (s, q) => String(s && s.name).endsWith(' · ' + q)
  if (!streams.some(s => is(s, 'Auto'))) return streams
  return streams.filter(s => !/ · \d+p$/.test(String(s && s.name)))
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

module.exports = { FLAGS, DEFAULTS, TEXT, parse, format, from, isDefault, splitSeries, manifestFor, seriesCatalog, movieCatalog, liveFilter, filterQuality, middleware }
