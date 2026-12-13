// SPDX-License-Identifier: AGPL-3.0-or-later
// Links our series to their IMDb ids, so Stremio shows one entry per show:
// Cinemeta's (with its metadata and episode list) and our streams on it.
//
// data/imdb-map.json holds
//   overrides: { "<our id>": "tt…" | null }        manual, always win (null = never match)
//   shows:     { "<our id>": { imdb, name, status, … } }  filled by `npm run map-imdb`
// .cache/imdb-new.json (not committed, kept between nightly builds) holds the matches the
// nightly build made for shows that are not in the committed map yet (see matchNew in
// scripts/build-static.js); the committed map always wins.
// Only shows with status "ok" (or an override) are used at runtime.
const fs = require('fs')
const path = require('path')
const { cached, normalise } = require('./http')

const MAP_FILE = path.join(__dirname, '..', '..', 'data', 'imdb-map.json')
const NEW_FILE = path.join(__dirname, '..', '..', '.cache', 'imdb-new.json')
const CINEMETA = 'https://v3-cinemeta.strem.io'
const UA = 'Greekio/0.3 (Stremio add-on for Greek TV channels)'

// --- the map ----------------------------------------------------------------------
function loadMap () {
  try {
    const m = JSON.parse(fs.readFileSync(MAP_FILE, 'utf8'))
    return { overrides: m.overrides || {}, shows: m.shows || {} }
  } catch { return { overrides: {}, shows: {} } }
}
// Nightly matches for shows the committed map doesn't know.
function loadNew () {
  try { return JSON.parse(fs.readFileSync(NEW_FILE, 'utf8')) || {} } catch { return {} }
}
function saveNew (shows) {
  fs.mkdirSync(path.dirname(NEW_FILE), { recursive: true })
  fs.writeFileSync(NEW_FILE, JSON.stringify(shows, null, 1))
}
// The committed map plus the nightly matches for ids it doesn't have.
function runtimeMap () {
  const m = loadMap()
  for (const [id, e] of Object.entries(loadNew())) {
    if (!(id in m.shows) && !(id in m.overrides)) m.shows[id] = e
  }
  return m
}
function saveMap (map) {
  fs.mkdirSync(path.dirname(MAP_FILE), { recursive: true })
  const sorted = (o) => Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]))
  fs.writeFileSync(MAP_FILE, JSON.stringify({ overrides: sorted(map.overrides), shows: sorted(map.shows) }, null, 2) + '\n')
}

let map = runtimeMap()
let forward = new Map() // our id -> tt
let reverse = new Map() // tt -> [our ids]
function index () {
  forward = new Map()
  reverse = new Map()
  const ids = new Set([...Object.keys(map.shows), ...Object.keys(map.overrides)])
  for (const id of ids) {
    let tt
    if (id in map.overrides) tt = map.overrides[id]
    else if (map.shows[id] && map.shows[id].status === 'ok') tt = map.shows[id].imdb
    if (!tt) continue
    forward.set(id, tt)
    reverse.set(tt, [...(reverse.get(tt) || []), id])
  }
}
index()
function reload () { map = runtimeMap(); index() }
// True when the committed map or an override already decides this show.
const committed = (() => { const m = loadMap(); return (id) => id in m.shows || id in m.overrides })()

const imdbFor = (ourId) => forward.get(ourId)
const oursFor = (tt) => reverse.get(tt) || []

// --- Cinemeta -----------------------------------------------------------------
async function cinemeta (tt) {
  return cached('cinemeta:' + tt, 24 * 60 * 60 * 1000, async () => {
    const r = await fetch(`${CINEMETA}/meta/series/${tt}.json`, { signal: AbortSignal.timeout(15000) })
    if (!r.ok) return null
    const { meta } = await r.json()
    return meta && meta.id ? meta : null
  })
}

// Cinemeta's episodes in broadcast order, without season 0 (specials).
function regularEpisodes (meta) {
  return (meta.videos || [])
    .filter(v => Number(v.season) > 0 && Number(v.episode) > 0)
    .sort((a, b) => a.season - b.season || a.episode - b.episode)
}

// Ours in broadcast order: by season, keeping the channel's order inside a season.
function ourEpisodes (meta) {
  return (meta.videos || [])
    .map((v, i) => ({ v, i }))
    .sort((a, b) => (a.v.season || 0) - (b.v.season || 0) || a.i - b.i)
    .map(x => x.v)
}

// Episode counts are "close" when they differ by at most 2 or 10%.
const countsClose = (ours, theirs) => Math.abs(ours - theirs) <= Math.max(2, Math.round(theirs * 0.1))

// tt…:S:E -> index into the regular episode list, or -1.
async function episodeIndex (tt, season, episode) {
  const meta = await cinemeta(tt)
  if (!meta) return { index: -1 }
  const eps = regularEpisodes(meta)
  return { index: eps.findIndex(v => Number(v.season) === season && Number(v.episode) === episode), total: eps.length }
}

// How our episodes line up with Cinemeta's (theirs = regularEpisodes):
//   'se'    by season and episode number: our episodes whose number came from the site
//           (`numbered`) exist under the same S:E in Cinemeta. Works when the site has
//           only some of the episodes (Alpha keeps the latest seasons of a long series).
//   'abs'   our numbers run on across seasons (MEGA's "Επεισόδιο 212", all season 1):
//           our episode N is Cinemeta's N-th regular episode.
//   'order' no usable numbers, but the counts are close: by broadcast order.
// null when none fits (then it is not the same show, or IMDb's list is too far off).
const MIN_COVER = 0.9
function pickMode (ours, theirs) {
  if (!ours.length || !theirs.length) return null
  const numbered = ours.filter(v => v.numbered)
  if (numbered.length >= Math.max(1, ours.length * 0.8)) {
    const have = new Set(theirs.map(v => `${Number(v.season)}:${Number(v.episode)}`))
    const cover = (list) => list.filter(v => have.has(`${Number(v.season)}:${Number(v.episode)}`)).length / list.length
    if (cover(numbered) >= MIN_COVER) return 'se'
    const nums = numbered.map(v => Number(v.episode))
    if (numbered.every(v => Number(v.season || 1) === 1) && new Set(nums).size === nums.length &&
      nums.filter(n => n >= 1 && n <= theirs.length).length / nums.length >= MIN_COVER) return 'abs'
  }
  return countsClose(ours.length, theirs.length) ? 'order' : null
}

// Our episode for Cinemeta's episode `i` (index into theirs), or undefined.
function ourEpisodeAt (mode, ours, theirs, i) {
  const t = theirs[i]
  if (!t) return undefined
  if (mode === 'se') return ours.find(v => v.numbered && Number(v.season) === Number(t.season) && Number(v.episode) === Number(t.episode))
  if (mode === 'abs') return ours.find(v => v.numbered && Number(v.episode) === i + 1)
  if (mode === 'order') return ours[i]
  return undefined
}

// tt…:S:E -> our episode in `ourMeta` (one of our shows mapped to tt), or undefined.
async function ourEpisodeFor (tt, season, episode, ourMeta) {
  const meta = await cinemeta(tt)
  if (!meta || !ourMeta) return undefined
  const theirs = regularEpisodes(meta)
  const i = theirs.findIndex(v => Number(v.season) === season && Number(v.episode) === episode)
  if (i < 0) return undefined
  const ours = ourEpisodes(ourMeta)
  return ourEpisodeAt(pickMode(ours, theirs), ours, theirs, i)
}

// --- matching (used by src/map-imdb.js) ------------------------------------------
// Broadcaster labels on Wikidata that count as "this channel".
const CHANNEL_WORDS = {
  megatv: ['mega'],
  ant1: ['ant1', 'antenna'],
  alpha: ['alpha'],
  star: ['star'],
  skai: ['skai', 'σκαι'],
  open: ['open', 'epsilon'],
  ertflix: ['ert', 'ερτ', 'ert1', 'ert2', 'ert3', 'net', 'ετ1', 'ετ'],
  mak: ['makedonia']
}

async function getJson (url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) })
  if (!r.ok) throw new Error(`${r.status} for ${url}`)
  return r.json()
}

// Our titles sometimes carry extras: "Το Νησί | Ερχεται", "ΣΕΙΡΑ (2024)".
function cleanTitle (name) {
  return (name || '').split(/\s[|–-]\s/)[0].replace(/\(\d{4}\)/, '').replace(/["«»]/g, '').trim()
}

const GR = { α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o' }
function transliterate (s) {
  return normalise(s).replace(/ου/g, 'ou').replace(/αι/g, 'ai').replace(/ει/g, 'ei').replace(/οι/g, 'oi').replace(/μπ/g, 'b').replace(/ντ/g, 'nt')
    .split('').map(c => GR[c] ?? c).join('')
}
const loose = (s) => normalise(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

// Every Greek TV show on Wikidata that has an IMDb id, in one SPARQL query
// (per-title API lookups get rate-limited). Fetched once a day.
const SPARQL = `SELECT ?imdb ?elLabel ?enLabel (GROUP_CONCAT(DISTINCT ?alt; separator="|") AS ?alts)
  (GROUP_CONCAT(DISTINCT ?netLabel; separator="|") AS ?nets) (MIN(YEAR(?start)) AS ?year) WHERE {
  VALUES ?cls { wd:Q5398426 wd:Q1259759 wd:Q15416 wd:Q23745 wd:Q526877 wd:Q117467246 wd:Q581714 }
  ?item wdt:P31 ?cls; wdt:P345 ?imdb .
  { ?item wdt:P495 wd:Q41 } UNION { ?item wdt:P364 wd:Q36510 } UNION { ?item wdt:P407 wd:Q36510 }
  OPTIONAL { ?item rdfs:label ?elLabel FILTER(LANG(?elLabel)="el") }
  OPTIONAL { ?item rdfs:label ?enLabel FILTER(LANG(?enLabel)="en") }
  OPTIONAL { ?item skos:altLabel ?alt FILTER(LANG(?alt)="el") }
  OPTIONAL { ?item wdt:P449 ?net . ?net rdfs:label ?netLabel FILTER(LANG(?netLabel)="en") }
  OPTIONAL { ?item wdt:P580 ?start }
  FILTER(STRSTARTS(?imdb, "tt"))
} GROUP BY ?imdb ?elLabel ?enLabel`

async function greekShows () {
  return cached('wikidata:greek-tv', 24 * 60 * 60 * 1000, async () => {
    const j = await getJson('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(SPARQL))
    // Wikidata is edited by anyone: keep only well-formed IMDb ids (tt + digits).
    return j.results.bindings.filter(b => /^tt\d{5,10}$/.test((b.imdb && b.imdb.value) || '')).map(b => {
      const v = (k) => (b[k] && b[k].value) || ''
      const names = [v('elLabel'), v('enLabel'), ...v('alts').split('|')].filter(Boolean)
      return { tt: v('imdb'), label: v('elLabel') || v('enLabel'), keys: [...new Set(names.map(loose))], nets: loose(v('nets')).split(' '), year: v('year') }
    })
  })
}

// Wikidata: shows whose Greek/English/alt label equals our title. The channel's own
// show (by broadcaster) first.
async function fromWikidata (title, channelKey) {
  const key = loose(title)
  const words = CHANNEL_WORDS[channelKey] || [channelKey]
  return (await greekShows())
    .filter(s => s.keys.includes(key))
    .map(s => ({ ...s, onChannel: words.some(w => s.nets.includes(w)), source: 'wikidata' }))
    .map(s => ({ ...s, score: s.onChannel ? 1 : 0 }))
    .sort((a, b) => b.score - a.score)
}

// IMDb suggestion endpoint with the Greek and the transliterated title.
async function fromImdbSuggest (title) {
  const out = []
  for (const q of [title, transliterate(title)]) {
    const key = loose(q).replace(/ /g, '_')
    if (!key) continue
    let d
    try { d = await getJson(`https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(key)}.json`) } catch { continue }
    for (const x of d.d || []) {
      if (!/^tt\d+$/.test(x.id) || !/tvSeries|tvMiniSeries/.test(x.qid || '')) continue
      const labelMatch = loose(x.l) === loose(q)
      if (labelMatch && !out.some(o => o.tt === x.id)) out.push({ tt: x.id, label: x.l, year: x.y, source: 'imdb-suggest', score: 0 })
    }
  }
  return out
}

// Resolve one of our shows. loadOurMeta() returns our full meta (with videos); it is
// only called when there is a candidate to compare with. Returns a map entry.
async function resolve (show, channelKey, loadOurMeta) {
  const title = cleanTitle(show.name)
  let ourEps = null
  let ours = null
  const ourCount = async () => {
    if (ourEps === null) { ourEps = ourEpisodes((await loadOurMeta().catch(() => null)) || {}); ours = ourEps.length }
    return ours
  }
  let candidates
  try { candidates = await fromWikidata(title, channelKey) } catch (e) { return { name: show.name, status: 'error', reason: 'wikidata: ' + e.message } }
  let lowConfidence = false
  if (!candidates.length) {
    candidates = await fromImdbSuggest(title)
    lowConfidence = true
  }
  if (!candidates.length) return { name: show.name, imdb: null, status: 'unmatched' }
  await ourCount()
  if (!ours) return { name: show.name, imdb: candidates[0].tt, status: 'mismatch', ours, reason: 'we have no episodes' }

  const tried = []
  for (const c of candidates.slice(0, 4)) {
    const meta = await cinemeta(c.tt).catch(() => null)
    if (!meta) { tried.push(`${c.tt}: not in Cinemeta`); continue }
    const theirEps = regularEpisodes(meta)
    const theirs = theirEps.length
    if (!theirs) { tried.push(`${c.tt}: Cinemeta has no episodes`); continue }
    const mode = pickMode(ourEps, theirEps)
    const entry = { name: show.name, imdb: c.tt, imdbName: meta.name, year: meta.releaseInfo || meta.year, source: c.source, ours, theirs, mode }
    if (!mode) { tried.push(`${c.tt} ${meta.name}: ${ours} vs ${theirs} episodes, numbers don't line up`); continue }
    // IMDb-suggestion matches (no Wikidata link) count when the episode count is exact
    // or the title is Greek; short Latin titles ("Fallen") stay for review.
    entry.status = lowConfidence && !(ours === theirs || /\p{Script=Greek}/u.test(title)) ? 'low' : 'ok'
    return entry
  }
  return { name: show.name, imdb: candidates[0].tt, status: 'mismatch', ours, reason: tried.join('; ') }
}

module.exports = {
  promoteLow: (e) => e.status === 'low' && (e.ours === e.theirs || /\p{Script=Greek}/u.test(cleanTitle(e.name))),
  MAP_FILE,
  loadMap,
  saveMap,
  loadNew,
  saveNew,
  committed,
  reload,
  imdbFor,
  oursFor,
  cinemeta,
  regularEpisodes,
  ourEpisodes,
  countsClose,
  episodeIndex,
  pickMode,
  ourEpisodeAt,
  ourEpisodeFor,
  resolve,
  cleanTitle
}
