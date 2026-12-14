// SPDX-License-Identifier: AGPL-3.0-or-later
// The add-on itself: manifest and the catalog / meta / stream handlers.
// Used by the local server (src/index.js) and by the static build for hosting
// (scripts/build-static.js), so both answer exactly the same.
const imdb = require('./lib/imdb')
const { withQuality } = require('./lib/quality')
const availability = require('./lib/availability')
const extras = require('./lib/extras')
const options = require('./lib/options')
const epg = require('./lib/epg')
const epgNow = require('./lib/epg-now')
const { channels, channelFor, liveItems, liveGroup } = require('./channels')
const pkg = require('../package.json')

// Calls fn on every channel that has it, skipping channels that fail.
async function fromAll (fnName, ...args) {
  const lists = await Promise.all(channels.map(async c => {
    if (typeof c[fnName] !== 'function') return []
    try { return (await c[fnName](...args)) || [] } catch (e) {
      console.error(`${c.key}.${fnName}:`, e.message)
      return []
    }
  }))
  return lists.flat()
}

const manifest = {
  id: 'com.ndamalos.greekio',
  version: pkg.version,
  name: 'Greekio',
  description: options.TEXT.en.desc + channels.map(c => c.name).join(', '),
  // Meta only for our own ids; streams also for IMDb ids (tt…), so shows we matched
  // to IMDb appear once in Stremio: Cinemeta's entry, with our streams on it.
  resources: [
    'catalog',
    { name: 'meta', types: ['tv', 'series', 'movie'], idPrefixes: channels.map(c => c.key + ':') },
    { name: 'stream', types: ['tv', 'series', 'movie'], idPrefixes: ['tt', ...channels.map(c => c.key + ':')] }
  ],
  types: ['tv', 'series', 'movie'],
  // Default catalogs (Live, Radio, Series, Films); manifestFor() changes them per install.
  catalogs: [],
  // Install options (lib/options.js). The "Configure" button opens /configure, which
  // builds a short install URL such as /kids-el-xskai/manifest.json.
  config: extras.GROUPS.map(g => ({ key: g.key, type: 'checkbox', title: g.title })),
  behaviorHints: { configurable: true },
  // Proves to stremio-addons.net that this add-on is ours (its "Claim addon" step).
  stremioAddonsConfig: {
    issuer: 'https://stremio-addons.net',
    signature: 'eyJhbGciOiJkaXIiLCJlbmMiOiJBMTI4Q0JDLUhTMjU2In0..AE_weOmy0lKuJMFkBpPSiQ.pljwSoeQP5UKvVIGjNbsFIWY18QsOQovN8rj8iQGDRHgOB1AYzL5jsgyxi-fqonN5uMlEJhnsD144KMmUcN8o9S2GwaiRee8nxyamqBga_D4GJH5bsYODFtSvGAmW85F.mP795IX2A04VXcgX_gbtlw'
  }
}
// The manifest with the stream resource's bare 'tt' prefix replaced by the given tt ids
// (the hosted build: only the IMDb shows that have streams, see build-static.js).
function manifestForTt (manifest, tts) {
  const resources = manifest.resources.map(r => r.name === 'stream'
    ? { ...r, idPrefixes: [...[...tts].sort(), ...r.idPrefixes.filter(p => p !== 'tt')] }
    : r)
  return { ...manifest, resources }
}

// Channels for the configure page and the per-channel rows, in row order.
// main: has series or a live feed outside the extras groups.
const channelList = (list = channels) => list.map(c => {
  const series = typeof c.listSeries === 'function'
  const live = c.live ? [].concat(c.live()) : []
  return { key: c.key, name: c.name, series, main: series || live.some(m => !liveGroup(m.id)) }
})
// Radio stations for the configure page: [{ id, name, logo }], id without "radio:".
const stationList = (items = liveItems()) => items.filter(m => liveGroup(m.id) === 'radio')
  .map(m => ({ id: m.id.split(':')[1], name: m.name, logo: m.logo }))
manifest.catalogs = options.manifestFor(manifest, options.DEFAULTS, channelList()).catalogs

// Series matched to IMDb use the tt id (keeping our Greek name and poster), once each.
// Keyed: [{ meta, ch }] with the channel key, which a tt id no longer shows.
function withImdbIdsKeyed (metas) {
  const seen = new Set()
  return metas.map(m => {
    const tt = imdb.imdbFor(m.id)
    return { meta: tt ? { ...m, id: tt } : m, ch: String(m.id).split(':')[0] }
  }).filter(x => !seen.has(x.meta.id) && seen.add(x.meta.id))
}
const withImdbIds = (metas) => withImdbIdsKeyed(metas).map(x => x.meta)

// tt…:S:E -> our stream for the same episode (matched by S:E number, absolute number or
// broadcast order: imdb.pickMode).
async function imdbStreams (id) {
  const [tt, s, e] = id.split(':')
  const ours = imdb.oursFor(tt)
  if (!ours.length || !s || !e) return [] // most tt ids are not ours: answer at once
  const lists = await Promise.all(ours.map(async ourId => {
    const c = channelFor(ourId)
    if (!c) return []
    try {
      const ep = await imdb.ourEpisodeFor(tt, Number(s), Number(e), await c.getMeta(ourId))
      if (!ep) return []
      const streams = (await c.getStreams(ep.id))
        .map(st => ({ ...st, description: [ep.title, st.description].filter(Boolean).join('\n') }))
      return withQuality(streams, `Greekio · ${c.name}`)
    } catch (err) {
      console.error(`imdb stream ${id} via ${ourId}:`, err.message)
      return []
    }
  }))
  return lists.flat()
}

async function catalog ({ id, extra, config }) {
  const search = extra && extra.search
  const o = options.from(config)
  let metas = []
  // Hide what cannot be played (see src/lib/availability.js).
  if (id === 'gr-live' || id === 'gr-radio') {
    metas = options.liveFilter(liveItems().map(m => ({ meta: m, group: liveGroup(m.id) || null })), o, id === 'gr-radio' ? 'radio' : 'live')
      .map(f => f.meta).filter(m => !availability.liveHidden(m.id))
    if (id === 'gr-live') metas = metas.map(m => epgNow.withNow(m, guide(), o.lang))
  } else if (id.startsWith('gr-shows') || id === 'gr-search') {
    const shows = search ? await fromAll('searchSeries', search) : await fromAll('listSeries')
    metas = options.seriesCatalog(id, withImdbIdsKeyed(shows.filter(m => !availability.showHidden(m.id))), o, search, true)
  } else if (id === 'gr-movies') {
    const films = search ? await fromAll('searchMovies', search) : await fromAll('listMovies')
    metas = options.movieCatalog(films.map(m => ({ meta: m, ch: String(m.id).split(':')[0] })), o, search)
  }
  // Short cache: Stremio keeps catalog responses for this long, even across reinstalls.
  return { metas, cacheMaxAge: id === 'gr-live' || id === 'gr-radio' ? 300 : 1800 }
}

async function meta ({ id, type, config }) {
  const c = channelFor(id)
  const m = c ? availability.filterMeta(await c.getMeta(id)) : null
  if (m && type === 'tv') return { meta: epgNow.withNow(m, guide(), options.from(config).lang), cacheMaxAge: 300 }
  return { meta: m, cacheMaxAge: 1800 }
}

// Local server: the TV guide, refreshed in the background every 3 hours (the static
// build writes it once a night instead). Never makes a request wait.
let guideData = null
let guideAt = 0
function guide () {
  if (process.env.EPG !== 'off' && Date.now() - guideAt > 3 * 3600e3) {
    guideAt = Date.now()
    epg.build().then(g => { guideData = g }, e => console.error('epg:', e.message))
  }
  return guideData
}

async function stream ({ type, id, config }) {
  const o = options.from(config)
  if (/^tt\d+/.test(id)) return { streams: options.filterQuality(await imdbStreams(id), o), cacheMaxAge: 3600 }
  const c = channelFor(id)
  const streams = c ? await c.getStreams(id) : []
  // Episodes and movies: "1080p" and "Auto" choices for HLS. Live stays a single stream.
  if (type === 'tv' || !c) return { streams, cacheMaxAge: 60 }
  return { streams: options.filterQuality(await withQuality(streams, `Greekio · ${c.name}`), o), cacheMaxAge: 3600 }
}

module.exports = { manifest, channelList, stationList, catalog, meta, stream, fromAll, withImdbIds, withImdbIdsKeyed, imdbStreams, manifestForTt }
