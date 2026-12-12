// SPDX-License-Identifier: AGPL-3.0-or-later
// Builds plain text tiles (512x512 PNG) in assets/logos/ for live channels that have no
// freely licensed logo (the Regional group and a few smaller national channels): the
// channel's name on a solid background, with an optional second line (its region).
// No broadcaster artwork is copied or re-hosted.
//
// One-off tool, not used at runtime: node scripts/make-text-tiles.js
// Needs ImageMagick (`magick`, or `convert` on older installs) and a font with Greek
// letters (FONT, default DejaVu Sans Bold; on Windows e.g. FONT=C:/Windows/Fonts/arialbd.ttf).
const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const OUT = path.join(__dirname, '..', 'assets', 'logos')
const FONT = process.env.FONT || '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
const BG = '#14213d' // one colour for every text tile, so they read as a set
const ACCENT = '#fca311'

// file: [name, second line]
const TILES = {
  'one.png': ['ONE', 'Channel'],
  'groovy.png': ['GROOVY', 'TV'],
  'kontra.png': ['KONTRA', 'Channel'],
  'reg-tvcreta.png': ['TV CRETA', 'Κρήτη'],
  'reg-thrakinet.png': ['ΘΡΑΚΗ NET', 'Θράκη'],
  'reg-aeolos.png': ['AEOLOS TV', 'Λέσβος'],
  'reg-syros.png': ['SYROS TV1', 'Κυκλάδες'],
  'reg-besttv.png': ['BEST TV', 'Καλαμάτα'],
  'reg-vergina.png': ['VERGINA TV', 'Θεσσαλονίκη'],
  'reg-diavata.png': ['DIAVATA TV', 'Θεσσαλονίκη'],
  'reg-pella.png': ['PELLA TV', 'Πέλλα'],
  'reg-ena.png': ['ENA CHANNEL', 'Καβάλα'],
  'reg-starcentral.png': ['STAR', 'Κεντρικής Ελλάδας'],
  'reg-alert.png': ['ALERT TV', 'Περιφερειακό'],
  'reg-high.png': ['HIGH TV', 'Περιφερειακό'],
  'reg-eurotv.png': ['EURO TV', 'Περιφερειακό'],
  'reg-gnomi.png': ['GNOMI TV', 'Περιφερειακό']
}

const im = ['magick', 'convert'].find(c => !spawnSync(c, ['-version']).error)
if (!im) throw new Error('ImageMagick not found (magick or convert)')
fs.mkdirSync(OUT, { recursive: true })

for (const [file, [name, sub]] of Object.entries(TILES)) {
  const size = name.length > 9 ? 64 : name.length > 6 ? 76 : 96
  const args = [
    '-size', '512x512', 'xc:' + BG,
    '-fill', ACCENT, '-draw', 'rectangle 176,282 336,288',
    '-font', FONT, '-fill', 'white', '-gravity', 'center',
    '-pointsize', String(size), '-annotate', '+0-30', name,
    '-pointsize', '34', '-fill', '#e5e5e5', '-annotate', '+0+80', sub,
    path.join(OUT, file)
  ]
  const r = spawnSync(im, args, { stdio: 'inherit' })
  if (r.status !== 0) throw new Error('failed: ' + file)
  console.log('wrote', file)
}
