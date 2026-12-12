// SPDX-License-Identifier: AGPL-3.0-or-later
const path = require('path')
const express = require('express')
const { addonBuilder, getRouter } = require('stremio-addon-sdk')
const base = require('./lib/base')
const availability = require('./lib/availability')
const options = require('./lib/options')
const { configurePage } = require('./configure')
const { channels, liveItems } = require('./channels')
const { manifest, channelList, stationList, catalog, meta, stream, fromAll } = require('./addon')

const builder = new addonBuilder(manifest)
builder.defineCatalogHandler(catalog)
builder.defineMetaHandler(meta)
builder.defineStreamHandler(stream)

// The add-on routes plus /assets (our own logo tiles). base.middleware records each
// request's public address so metas can link to /assets absolutely.
const app = express()
app.use(base.middleware)
// The page reads any options already in its own URL (/<options>/configure).
app.get(['/configure', '/:options/configure'], (req, res) => res.type('html').send(configurePage(manifest, channelList(), stationList())))
app.use(options.middleware)
app.use('/assets', express.static(path.join(__dirname, '..', 'assets'), { maxAge: '7d' }))
// The manifest with the add-on icon (assets/greekio.png) as an absolute URL for this request.
// Installs with options (/<options>/manifest.json, rewritten by options.middleware) get
// their own rows and names (lib/options.js); they are already configured, so no
// Configure button.
app.get(['/manifest.json', '/:config/manifest.json'], (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  let o = options.DEFAULTS
  try { if (req.params.config) o = options.from(JSON.parse(req.params.config)) } catch {}
  res.json({ ...options.manifestFor(manifest, o, channelList()), logo: `${base.baseUrl()}/assets/greekio.png` })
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
