// SPDX-License-Identifier: AGPL-3.0-or-later
// Builds the square Radio tiles in assets/logos/radio-<id>.png (512x512): the station's
// name and frequency as plain text on a colour per station, so no station logo is
// copied. One-off tool: node scripts/make-radio-tiles.js  (needs ImageMagick's
// `convert` with the DejaVu fonts, which cover Greek). Run it after adding a station
// to src/channels/radio.js.
const path = require('path')
const { spawnSync } = require('child_process')
const radio = require('../src/channels/radio')

const OUT = path.join(__dirname, '..', 'assets', 'logos')
// Calm, dark colours that keep white text readable; picked by position.
const COLOURS = ['#1f4e79', '#7a1f3d', '#1e6b52', '#5b2c83', '#8a4b08', '#24515e', '#6b2d2d', '#2f4f2f', '#4a3b7a']

radio.live().forEach((m, i) => {
  const name = m.name
  const freq = (name.match(/\d+(?:\.\d+)?$/) || [''])[0]
  const label = freq ? name.slice(0, -freq.length).trim() : name
  const file = path.join(OUT, `radio-${m.id.split(':')[1]}.png`)
  const args = ['-size', '512x512', `xc:${COLOURS[i % COLOURS.length]}`, '-fill', 'white', '-gravity', 'center',
    '-font', 'DejaVu-Sans-Bold']
  if (freq) {
    args.push('-pointsize', '150', '-annotate', '+0-40', freq,
      '-font', 'DejaVu-Sans', '-pointsize', label.length > 10 ? '52' : '64', '-annotate', '+0+90', label)
  } else {
    args.push('-pointsize', label.length > 10 ? '54' : label.length > 7 ? '64' : '80', '-annotate', '+0-20', label)
  }
  args.push('-font', 'DejaVu-Sans', '-pointsize', '34', '-fill', '#ffffffb0', '-annotate', '+0+190', 'RADIO', file)
  const r = spawnSync('convert', args, { stdio: 'inherit' })
  if (r.status !== 0) throw new Error('convert failed for ' + name)
  console.log(file)
})
