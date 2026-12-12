// SPDX-License-Identifier: AGPL-3.0-or-later
// Builds the square Radio tiles in assets/logos/radio-<id>.png (512x512): each station's
// logo from assets/logo-sources/radio/ (sources and licences in SOURCES.txt there and in
// the README Notice), scaled to `fit` of the tile and centred on `bg`. Logos that are
// already an opaque square fill the whole tile (fit 1).
//
// One-off tool, not used at runtime: node scripts/make-radio-tiles.js
// It renders with Playwright's Chromium (SVG, PNG, JPG and WebP alike); Playwright is not
// a dependency of the add-on, so install it on its own if `require('playwright')` fails.
const fs = require('fs')
const path = require('path')
/* global document */ // used inside page.waitForFunction, which runs in the browser
const { chromium } = require('playwright')

const SRC = path.join(__dirname, '..', 'assets', 'logo-sources', 'radio')
const OUT = path.join(__dirname, '..', 'assets', 'logos')
const WHITE = '#ffffff'
const DARK = '#141414'

// id: [source file, background, fit]
const TILES = {
  hit889: ['hit889.png', WHITE, 0.82],
  music892: ['music892.png', DARK, 0.8],
  deejay952: ['deejay952.svg', WHITE, 0.86],
  maxi998: ['maxi998.jpg', WHITE, 1],
  ertproto: ['ertproto.png', WHITE, 0.78],
  ertdeftero: ['ertdeftero.png', WHITE, 0.86],
  erttrito: ['erttrito.svg', WHITE, 0.8],
  erasport: ['erasport.svg', WHITE, 0.84],
  ertkosmos: ['ertkosmos.svg', WHITE, 0.84],
  menta880: ['menta880.png', WHITE, 1],
  lampsi923: ['lampsi923.svg', WHITE, 0.9],
  pepper966: ['pepper966.png', WHITE, 1],
  love975: ['love975.png', DARK, 0.84],
  real978: ['real978.png', DARK, 0.8],
  melodia992: ['melodia992.png', '#1d3557', 0.86],
  skai1003: ['skai1003.webp', WHITE, 1],
  sfera1022: ['sfera1022.webp', WHITE, 0.86]
}

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: 1 })
  for (const [id, [file, bg, fit]] of Object.entries(TILES)) {
    const data = fs.readFileSync(path.join(SRC, file)).toString('base64')
    const type = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[file.split('.').pop()]
    const size = Math.round(512 * fit)
    await page.setContent(`<html><body style="margin:0;width:512px;height:512px;background:${bg};display:flex;align-items:center;justify-content:center">
      <img src="data:${type};base64,${data}" style="width:${size}px;height:${size}px;object-fit:contain"></body></html>`)
    await page.waitForFunction(() => document.images[0].complete)
    const out = path.join(OUT, `radio-${id}.png`)
    await page.screenshot({ path: out })
    console.log(out)
  }
  await browser.close()
})()
