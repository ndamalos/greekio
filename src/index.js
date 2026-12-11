const express = require('express')
const { addonBuilder, getRouter } = require('stremio-addon-sdk')
const remux = require('./lib/remux')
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
  resources: ['catalog', 'meta', 'stream'],
  types: ['tv', 'series', 'movie'],
  idPrefixes: channels.map(c => c.key + ':'),
  catalogs: [
    { type: 'tv', id: 'gr-live', name: 'Live' },
    { type: 'series', id: 'gr-series', name: 'Σειρές', extra: [{ name: 'search', isRequired: false }] },
    // Search only: not shown on the Board.
    { type: 'movie', id: 'gr-movies', name: 'Ταινίες', extra: [{ name: 'search', isRequired: true }] }
  ],
  behaviorHints: { configurable: false }
}

const builder = new addonBuilder(manifest)

builder.defineCatalogHandler(async ({ id, extra }) => {
  const search = extra && extra.search
  let metas = []
  if (id === 'gr-live') metas = liveItems()
  else if (id === 'gr-series') metas = search ? await fromAll('searchSeries', search) : await fromAll('listSeries')
  else if (id === 'gr-movies' && search) metas = await fromAll('searchMovies', search)
  // Short cache: Stremio keeps catalog responses for this long, even across reinstalls.
  return { metas, cacheMaxAge: id === 'gr-live' ? 300 : 1800 }
})

builder.defineMetaHandler(async ({ id }) => {
  const c = channelFor(id)
  const meta = c ? await c.getMeta(id) : null
  return { meta, cacheMaxAge: 1800 }
})

builder.defineStreamHandler(async ({ type, id }) => {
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

// Warm the series cache so the first Board load is fast.
fromAll('listSeries').then(m => console.log(`series cache warmed: ${m.length} shows`))
