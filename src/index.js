const express = require('express')
const { addonBuilder, getRouter } = require('stremio-addon-sdk')
const remux = require('./lib/remux')
const imdb = require('./lib/imdb')
const availability = require('./lib/availability')
const { channels, channelFor, liveItems } = require('./channels')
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
  id: 'com.ndamalos.greektv',
  version: pkg.version,
  name: 'Greek TV',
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
  behaviorHints: { configurable: false }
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
      const streams = await c.getStreams(eps[index].id)
      return streams.map(st => ({ ...st, name: `GreekTV · ${c.name}`, description: [eps[index].title, st.description].filter(Boolean).join('\n') }))
    } catch (err) {
      console.error(`imdb stream ${id} via ${ourId}:`, err.message)
      return []
    }
  }))
  return lists.flat()
}

builder.defineCatalogHandler(async ({ id, extra }) => {
  const search = extra && extra.search
  let metas = []
  // Hide what cannot be played (see src/lib/availability.js).
  if (id === 'gr-live') metas = liveItems().filter(m => !availability.liveHidden(m.id))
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
  return { streams, cacheMaxAge: type === 'tv' ? 60 : 3600 }
})

// One express app: the add-on routes plus /remux for live feeds with separate audio.
const app = express()
app.use(getRouter(builder.getInterface()))
app.get('/remux/:id/:file', remux.handle)
app.get('/', (_, res) => res.redirect('/manifest.json'))

const port = Number(process.env.PORT || 7000)
app.listen(port, () => console.log(`Greek TV add-on: http://127.0.0.1:${port}/manifest.json · ffmpeg ${remux.ffmpegAvailable() ? 'found' : 'NOT found'}`))
process.on('SIGINT', () => { remux.stopAll(); process.exit() })

// Warm the series cache so the first Board load is fast, then start the availability
// index (background; AVAILABILITY=off to disable).
fromAll('listSeries').then(m => {
  console.log(`series cache warmed: ${m.length} shows`)
  if (process.env.AVAILABILITY !== 'off') availability.start({ channels, liveItems, remux })
})
