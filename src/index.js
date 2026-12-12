// SPDX-License-Identifier: AGPL-3.0-or-later
const path = require('path')
const express = require('express')
const { addonBuilder, getRouter } = require('stremio-addon-sdk')
const base = require('./lib/base')
const imdb = require('./lib/imdb')
const { withQuality } = require('./lib/quality')
const availability = require('./lib/availability')
const extras = require('./lib/extras')
const { configurePage } = require('./configure')
const { channels, channelFor, liveItems, liveRow } = require('./channels')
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
  description: 'Ζωντανή τηλεόραση και σειρές από ελληνικά κανάλια. Κανάλια: ' + channels.map(c => c.name).join(', '),
  // Meta only for our own ids; streams also for IMDb ids (tt…), so shows we matched
  // to IMDb appear once in Stremio: Cinemeta's entry, with our streams on it.
  resources: [
    'catalog',
    { name: 'meta', types: ['tv', 'series', 'movie'], idPrefixes: channels.map(c => c.key + ':') },
    { name: 'stream', types: ['tv', 'series', 'movie'], idPrefixes: ['tt', ...channels.map(c => c.key + ':')] }
  ],
  types: ['tv', 'series', 'movie'],
  catalogs: [
    { type: 'tv', id: 'gr-live', name: 'Live' },
    { type: 'series', id: 'gr-shows', name: 'Σειρές', extra: [{ name: 'search', isRequired: false }] },
    // Search only: not shown on the Board.
    { type: 'movie', id: 'gr-movies', name: 'Ταινίες', extra: [{ name: 'search', isRequired: true }] }
  ],
  // Optional extra channels (lib/extras.js). The "Configure" button opens /configure,
  // which builds a short install URL such as /kids-cyprus/manifest.json.
  config: extras.GROUPS.map(g => ({ key: g.key, type: 'checkbox', title: g.title })),
  behaviorHints: { configurable: true }
}

const builder = new addonBuilder(manifest)

// Series matched to IMDb use the tt id (keeping our Greek name and poster), once each.
function withImdbIds (metas) {
  const seen = new Set()
  return metas.map(m => {
    const tt = imdb.imdbFor(m.id)
    return tt ? { ...m, id: tt } : m
  }).filter(m => !seen.has(m.id) && seen.add(m.id))
}

// tt…:S:E -> our stream for the same episode (episodes matched by broadcast order).
async function imdbStreams (id) {
  const [tt, s, e] = id.split(':')
  const ours = imdb.oursFor(tt)
  if (!ours.length || !s || !e) return [] // most tt ids are not ours: answer at once
  const { index, total } = await imdb.episodeIndex(tt, Number(s), Number(e))
  if (index < 0) return []
  const lists = await Promise.all(ours.map(async ourId => {
    const c = channelFor(ourId)
    if (!c) return []
    try {
      const eps = imdb.ourEpisodes((await c.getMeta(ourId)) || {})
      if (!eps[index] || !imdb.countsClose(eps.length, total)) return []
      const streams = (await c.getStreams(eps[index].id))
        .map(st => ({ ...st, description: [eps[index].title, st.description].filter(Boolean).join('\n') }))
      return withQuality(streams, `Greekio · ${c.name}`)
    } catch (err) {
      console.error(`imdb stream ${id} via ${ourId}:`, err.message)
      return []
    }
  }))
  return lists.flat()
}

builder.defineCatalogHandler(async ({ id, extra, config }) => {
  const search = extra && extra.search
  let metas = []
  // Hide what cannot be played (see src/lib/availability.js).
  if (id === 'gr-live') metas = liveRow(extras.picked(config)).filter(m => !availability.liveHidden(m.id))
  else if (id === 'gr-shows') {
    const shows = search ? await fromAll('searchSeries', search) : await fromAll('listSeries')
    metas = withImdbIds(shows.filter(m => !availability.showHidden(m.id)))
  }
  else if (id === 'gr-movies' && search) metas = await fromAll('searchMovies', search)
  // Short cache: Stremio keeps catalog responses for this long, even across reinstalls.
  return { metas, cacheMaxAge: id === 'gr-live' ? 300 : 1800 }
})

builder.defineMetaHandler(async ({ id }) => {
  const c = channelFor(id)
  const meta = c ? availability.filterMeta(await c.getMeta(id)) : null
  return { meta, cacheMaxAge: 1800 }
})

builder.defineStreamHandler(async ({ type, id }) => {
  if (/^tt\d+/.test(id)) return { streams: await imdbStreams(id), cacheMaxAge: 3600 }
  const c = channelFor(id)
  const streams = c ? await c.getStreams(id) : []
  // Episodes and movies: "1080p" and "Auto" choices for HLS. Live stays a single stream.
  if (type === 'tv' || !c) return { streams, cacheMaxAge: 60 }
  return { streams: await withQuality(streams, `Greekio · ${c.name}`), cacheMaxAge: 3600 }
})

// The add-on routes plus /assets (our own logo tiles). base.middleware records each
// request's public address so metas can link to /assets absolutely.
const app = express()
app.use(base.middleware)
app.get(['/configure', '/:extras/configure'], (req, res) => res.type('html').send(configurePage(manifest, extras.parse(req.params.extras) || [])))
app.use(extras.middleware)
app.use('/assets', express.static(path.join(__dirname, '..', 'assets'), { maxAge: '7d' }))
// The manifest with the add-on icon (assets/greekio.png) as an absolute URL for this request.
// Installs with extras (/<groups>/manifest.json, rewritten by extras.middleware) get the
// same icon; they are already configured, so no Configure button.
app.get(['/manifest.json', '/:config/manifest.json'], (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  const m = { ...manifest, logo: `${base.baseUrl()}/assets/greekio.png` }
  if (req.params.config) m.behaviorHints = { ...manifest.behaviorHints, configurable: false }
  res.json(m)
})
app.use(getRouter(builder.getInterface()))
app.get('/', (_, res) => res.redirect('/configure'))

const port = Number(process.env.PORT || 7000)
app.listen(port, () => console.log(`Greekio: http://127.0.0.1:${port}/manifest.json`))

// Warm the series cache so the first Board load is fast, then start the availability
// index (background; AVAILABILITY=off to disable).
fromAll('listSeries').then(m => {
  console.log(`series cache warmed: ${m.length} shows`)
  if (process.env.AVAILABILITY !== 'off') availability.start({ channels, liveItems })
})
