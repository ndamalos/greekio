// SPDX-License-Identifier: AGPL-3.0-or-later
// Builds the square live-channel tiles in assets/logos/ (512x512 PNG): each channel's
// logo scaled to fit 80% of the tile, centred on a solid background. Stremio shows
// live posters as square tiles and crops wide images, so the tiles are made square here.
//
// One-off tool, not used at runtime: node scripts/make-logos.js  (needs ffmpeg on PATH
// or FFMPEG_PATH). Sources are downloaded once to a temp folder; Wikimedia rate-limits
// bursts, so downloads are spaced out and retried.
//
// Sources and licences (also listed in the README Notice):
// - Wikimedia Commons files below are marked public domain (logos too simple for copyright,
//   "PD-textlogo") and trademarked, except OpenLogo.svg and Mega_News.png (CC BY-SA 4.0:
//   the tiles made from them are CC BY-SA 4.0 too).
// - ertnews.gr's own site icon; hellenicparliament.gr's Βουλή TV logo.
// The logos are the broadcasters' trademarks.
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg'
const OUT = path.join(__dirname, '..', 'assets', 'logos')
const CACHE = path.join(os.tmpdir(), 'greekio-logo-sources')
const UA = 'Greekio/0.3 (Stremio add-on; logo tiles)'
const WM = 'https://upload.wikimedia.org/wikipedia/commons/'
const thumb = (p) => `${WM}thumb/${p}/500px-${path.basename(p)}.png` // 500px is a standard Commons thumb size

const WHITE = '#FFFFFF'
const TILES = [
  { file: 'ert1.png', src: thumb('3/38/ERT1_logo_2020.svg'), bg: WHITE }, // File:ERT1 logo 2020.svg
  { file: 'ert2.png', src: thumb('d/d0/ERT_2_Spor_Logo_2025.svg'), bg: WHITE }, // File:ERT 2 Spor Logo 2025.svg (ERT2 is now ERT2 Sport)
  { file: 'ert3.png', src: thumb('7/7b/ERT3_logo_2020.svg'), bg: WHITE }, // File:ERT3 logo 2020.svg
  { file: 'ertnews.png', src: thumb('2/2a/ERT_NEWS_2025.svg'), bg: WHITE }, // File:ERT NEWS 2025.svg
  { file: 'ertworld.png', src: thumb('2/2c/ERT_World_Logo_2020.svg'), bg: WHITE }, // File:ERT World Logo 2020.svg
  { file: 'mega-news.png', src: WM + '0/06/Mega_News.png', bg: '#BE2B64', crop: '520:58:41:81', fit: 0.88 }, // File:Mega News.png (CC BY-SA 4.0), on MEGA magenta; the source has wide empty margins
  { file: 'ant1.png', src: thumb('7/70/ANT1_logo.svg'), bg: WHITE }, // File:ANT1 logo.svg
  { file: 'alpha.png', src: thumb('e/eb/Alpha_TV_logo.svg'), bg: WHITE }, // File:Alpha TV logo.svg
  { file: 'star.png', src: thumb('3/39/Star_Channel_Greece_logo.svg'), bg: WHITE }, // File:Star Channel Greece logo.svg
  { file: 'skai.png', src: thumb('0/03/Skai_TV_logo.svg'), bg: WHITE }, // File:Skai TV logo.svg
  { file: 'open.png', src: thumb('5/55/OpenLogo.svg'), bg: WHITE }, // File:OpenLogo.svg (CC BY-SA 4.0)
  { file: 'mtv.png', src: thumb('7/7a/Makedonia_TV_2023.svg'), bg: WHITE }, // File:Makedonia TV 2023.svg
  { file: 'action24.png', src: WM + '9/9a/Action_24_new_logo.jpg', bg: WHITE }, // File:Action 24 new logo.jpg
  { file: 'vouli.png', src: 'https://www.hellenicparliament.gr/UserFiles/683211ad-ac7d-4669-b8d1-bc1bef970455/bouliTV_1.png', bg: '#00345A' } // its own blue box, on the same blue
]

const SIZE = 512
const FIT = 0.8 // share of the tile the logo may fill (per-tile fit overrides)
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))

async function download (url, file) {
  if (fs.existsSync(file)) return
  for (let attempt = 1; attempt <= 6; attempt++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA } })
    if (r.ok && /^image\//.test(r.headers.get('content-type') || '')) {
      fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()))
      await sleep(3000)
      return
    }
    console.log(`  ${r.status} for ${url}, retrying`)
    await sleep(attempt * 15000)
  }
  throw new Error('could not download ' + url)
}

;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  fs.mkdirSync(CACHE, { recursive: true })
  const only = process.argv.slice(2)
  for (const t of TILES) {
    if (only.length && !only.includes(t.file)) continue
    const src = path.join(CACHE, t.file + path.extname(new URL(t.src).pathname))
    await download(t.src, src)
    const box = Math.round(SIZE * (t.fit || FIT))
    const filter = `[1:v]format=rgba,${t.crop ? `crop=${t.crop},` : ''}scale=${box}:${box}:force_original_aspect_ratio=decrease:flags=lanczos[l];[0:v][l]overlay=(W-w)/2:(H-h)/2:format=auto,format=rgb24`
    const run = spawnSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${t.bg}:s=${SIZE}x${SIZE}`, '-i', src,
      '-filter_complex', filter, '-frames:v', '1', path.join(OUT, t.file)], { encoding: 'utf8' })
    if (run.status !== 0) throw new Error(`${t.file}: ${run.stderr || run.error}`)
    console.log('made', t.file)
  }
})().catch(e => { console.error(e.message); process.exit(1) })
