// Server-side remux for live feeds whose HLS carries audio as a separate rendition
// (EXT-X-MEDIA TYPE=AUDIO, e.g. ERT, Βουλή, ANT1, MAK). Stremio's player plays those
// without sound, so we copy the best video variant and the audio rendition into one
// muxed MPEG-TS HLS stream with ffmpeg (-c copy: no re-encoding, light on CPU).
//
// A remux starts on the first request for a feed and stops after IDLE_MS without
// requests. The host needs ffmpeg (FFMPEG_PATH, or "ffmpeg" on PATH).
const { spawn, spawnSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { UA } = require('./http')

const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg'
const IDLE_MS = 90 * 1000
const MAX_HEIGHT = Number(process.env.REMUX_MAX_HEIGHT || 1080)
const ROOT = path.join(os.tmpdir(), 'greektv-remux')

let available = null
function ffmpegAvailable () {
  if (available === null) {
    try { available = spawnSync(FFMPEG, ['-version'], { stdio: 'ignore' }).status === 0 } catch { available = false }
    if (!available) console.warn(`remux: ffmpeg not found (${FFMPEG}); feeds with separate audio will play without sound`)
  }
  return available
}

// --- playlist inspection --------------------------------------------------------
const attr = (line, name) => (line.match(new RegExp(`${name}=("([^"]*)"|[^,]*)`)) || [])[2] ??
  (line.match(new RegExp(`${name}=([^,]*)`)) || [])[1]

async function fetchText (url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) })
  if (!r.ok) throw new Error(`${r.status} for ${url}`)
  return { text: await r.text(), url: r.url }
}

// Returns { video, audio } absolute URLs when the master has a separate audio
// rendition, otherwise null (audio already muxed: play the URL as it is).
const planCache = new Map()
async function plan (masterUrl) {
  const hit = planCache.get(masterUrl)
  if (hit && hit.until > Date.now()) return hit.value
  let value = null
  try {
    const { text, url } = await fetchText(masterUrl)
    const lines = text.split('\n').map(s => s.trim())
    const audio = {}
    for (const l of lines) {
      if (l.startsWith('#EXT-X-MEDIA:') && attr(l, 'TYPE') === 'AUDIO' && attr(l, 'URI')) {
        const g = attr(l, 'GROUP-ID')
        if (!audio[g] || attr(l, 'DEFAULT') === 'YES') audio[g] = new URL(attr(l, 'URI'), url).toString()
      }
    }
    if (Object.keys(audio).length) {
      const variants = []
      lines.forEach((l, i) => {
        if (!l.startsWith('#EXT-X-STREAM-INF:')) return
        const height = Number(((attr(l, 'RESOLUTION') || '').split('x')[1]) || 0)
        const uri = lines.slice(i + 1).find(x => x && !x.startsWith('#'))
        variants.push({ bw: Number(attr(l, 'BANDWIDTH') || 0), height, group: attr(l, 'AUDIO'), uri })
      })
      const ok = variants.filter(v => v.uri && audio[v.group] && (!v.height || v.height <= MAX_HEIGHT))
      ok.sort((a, b) => b.bw - a.bw)
      if (ok[0]) value = { video: new URL(ok[0].uri, url).toString(), audio: audio[ok[0].group] }
    }
  } catch (e) {
    console.error('remux plan:', e.message)
  }
  planCache.set(masterUrl, { value, until: Date.now() + 60 * 60 * 1000 })
  return value
}

// --- running remuxes ----------------------------------------------------------------
const sessions = new Map() // id -> { proc, dir, last, timer }

function stop (id) {
  const s = sessions.get(id)
  if (!s) return
  sessions.delete(id)
  clearInterval(s.timer)
  try { s.proc.kill('SIGKILL') } catch {}
  setTimeout(() => fs.rm(s.dir, { recursive: true, force: true }, () => {}), 2000)
}

// Input options: survive dropped connections and skip corrupt packets (the Antenna
// CDN sometimes cuts a segment short, which otherwise makes ffmpeg exit).
const inputOpts = (url) => [
  '-user_agent', UA,
  '-reconnect', '1', '-reconnect_on_network_error', '1', '-reconnect_delay_max', '2',
  '-fflags', '+discardcorrupt+genpts', '-err_detect', 'ignore_err',
  '-live_start_index', '-3', '-i', url
]

function runFfmpeg (id, s, p) {
  const args = [
    '-hide_banner', '-loglevel', 'error',
    ...inputOpts(p.video), ...inputOpts(p.audio),
    '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy',
    '-f', 'hls', '-hls_time', '6', '-hls_list_size', '8',
    // Restarts append to the same playlist with growing segment numbers.
    '-hls_flags', 'delete_segments+omit_endlist+append_list+discont_start',
    '-start_number', String(Math.floor(Date.now() / 1000)),
    '-hls_segment_filename', path.join(s.dir, 'seg%d.ts'),
    path.join(s.dir, 'index.m3u8')
  ]
  const proc = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'pipe'] })
  proc.stderr.on('data', d => console.error(`remux ${id}: ${String(d).trim()}`))
  proc.on('exit', () => {
    // Still being watched: start again (at most once every 3 s), otherwise clean up.
    if (sessions.get(id) !== s) return
    if (Date.now() - s.last < IDLE_MS) setTimeout(() => { if (sessions.get(id) === s) s.proc = runFfmpeg(id, s, p) }, 3000)
    else stop(id)
  })
  return proc
}

function start (id, p) {
  const dir = path.join(ROOT, id.replace(/[^a-z0-9_-]/gi, '_'))
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  const s = { dir, last: Date.now() }
  sessions.set(id, s)
  s.proc = runFfmpeg(id, s, p)
  s.timer = setInterval(() => { if (Date.now() - s.last > IDLE_MS) stop(id) }, 10000)
  return s
}

// Registered feeds: id -> master URL (set by live.js).
const feeds = new Map()
function register (id, masterUrl) { feeds.set(id, masterUrl) }

async function waitFor (file, ms) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (fs.existsSync(file)) return true
    await new Promise(r => setTimeout(r, 300))
  }
  return false
}

// Express handler for /remux/:id/:file
async function handle (req, res) {
  const { id, file } = req.params
  if (!/^[\w.-]+$/.test(file)) return res.status(400).end()
  const master = feeds.get(id)
  if (!master || !ffmpegAvailable()) return res.status(404).end()
  let s = sessions.get(id)
  if (!s) {
    if (file !== 'index.m3u8') return res.status(404).end()
    const p = await plan(master)
    if (!p) return res.redirect(master) // audio is muxed after all
    s = start(id, p)
  }
  s.last = Date.now()
  const full = path.join(s.dir, file)
  // The first playlist appears after the first segment is written.
  if (!(await waitFor(full, file === 'index.m3u8' ? 25000 : 8000))) return res.status(503).end()
  res.set('Access-Control-Allow-Origin', '*')
  res.set('Cache-Control', 'no-cache')
  res.type(file.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp2t')
  res.sendFile(full)
}

// Master URL of a registered feed (lets the availability check probe the source).
const masterUrl = (id) => feeds.get(id)

module.exports = { ffmpegAvailable, plan, register, masterUrl, handle, stopAll: () => [...sessions.keys()].forEach(stop) }
