// SPDX-License-Identifier: AGPL-3.0-or-later
// Quality choices for on-demand HLS: "1080p" first, "Auto" (the adaptive master) second.
//
// Players on Android boxes often start an adaptive stream low and stay there. Offering
// the 1080p variant playlist on its own gives a fixed top quality, with the master as
// the fallback. Applies to every channel's episodes and movies; live stays "Auto" only.
//
// The 1080p choice is offered only when the master has at least two video variants and
// the chosen variant carries its own audio: a variant whose AUDIO group points to a
// separate audio playlist (EXT-X-MEDIA ... URI=) would play silent on its own. Subtitle
// tracks that live only in the master (EXT-X-MEDIA TYPE=SUBTITLES) are not in the variant.
const { UA, cached, uaFetch } = require('./http')

const TARGET = 1080
const TTL = 12 * 60 * 60 * 1000

const attr = (line, name) => {
  const m = line.match(new RegExp(`(?:^|,|:)${name}=("([^"]*)"|[^,]*)`))
  return m ? (m[2] !== undefined ? m[2] : m[1]) : null
}

// Returns { url, height } for the variant to offer, or null when there is no real choice.
function pickVariant (text, base) {
  if (!text.includes('#EXT-X-STREAM-INF')) return null
  const lines = text.split(/\r?\n/).map(l => l.trim())
  const audioWithUri = new Set(lines
    .filter(l => l.startsWith('#EXT-X-MEDIA:') && attr(l, 'TYPE') === 'AUDIO' && attr(l, 'URI'))
    .map(l => attr(l, 'GROUP-ID')))
  const variants = []
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith('#EXT-X-STREAM-INF:')) continue
    const inf = lines[i]
    const uri = lines.slice(i + 1).find(l => l && !l.startsWith('#'))
    const res = attr(inf, 'RESOLUTION')
    if (!uri || !res) continue // audio-only variants
    variants.push({
      height: Number(res.split('x')[1]) || 0,
      bandwidth: Number(attr(inf, 'BANDWIDTH')) || 0,
      separateAudio: audioWithUri.has(attr(inf, 'AUDIO')),
      url: new URL(uri, base).toString()
    })
  }
  if (new Set(variants.map(v => v.height)).size < 2) return null
  const at = variants.filter(v => v.height === TARGET)
  const pool = at.length ? at : variants.filter(v => v.height === Math.max(...variants.map(x => x.height)))
  const best = pool.sort((a, b) => b.bandwidth - a.bandwidth)[0]
  return best.separateAudio ? null : { url: best.url, height: best.height }
}

// The fixed-quality variant of an HLS master, cached per URL (null if none).
function variantFor (stream) {
  const extra = stream.behaviorHints && stream.behaviorHints.proxyHeaders && stream.behaviorHints.proxyHeaders.request
  return cached('quality:' + stream.url, TTL, async () => {
    try {
      const r = await uaFetch(stream.url, { headers: { 'User-Agent': UA, ...(extra || {}) }, signal: AbortSignal.timeout(10000) })
      if (!r.ok) return null
      const text = await r.text()
      // Resolve against the address we were given when that works: after a redirect the
      // CDN's address can hold a session id (MEGA) that expires. Else use where we landed.
      const own = pickVariant(text, stream.url)
      if (own && r.url !== stream.url && !(await isPlaylist(own.url, extra))) return pickVariant(text, r.url)
      return own
    } catch { return null }
  })
}

async function isPlaylist (url, extra) {
  try {
    const r = await uaFetch(url, { headers: { 'User-Agent': UA, ...(extra || {}) }, signal: AbortSignal.timeout(10000) })
    return r.ok && (await r.text()).includes('#EXTM3U')
  } catch { return false }
}

const isHls = (s) => s && s.url && /\.m3u8(\?|$)/i.test(s.url)

// The last description line says what the choice does: the channel modules write
// "HLS · έως 1080p" ("up to"), which is true only of Auto.
function describe (description, line) {
  const lines = String(description || '').split('\n')
  if (/^HLS\b/.test(lines[lines.length - 1] || '')) lines.pop()
  return [...lines.filter(Boolean), line].join('\n')
}

// streams: one channel's streams for an episode or movie. label: e.g. "Greekio · MEGA".
async function withQuality (streams, label) {
  const out = []
  for (const s of streams) {
    const v = isHls(s) ? await variantFor(s) : null
    if (!v) { out.push({ ...s, name: label }); continue }
    const bh = s.behaviorHints || {}
    const fixed = `${v.height}p`
    out.push({
      ...s,
      url: v.url,
      name: `${label} · ${fixed}`,
      description: describe(s.description, `HLS · ${fixed} only (fixed)`),
      behaviorHints: { ...bh, ...(bh.bingeGroup ? { bingeGroup: `${bh.bingeGroup}-${fixed}` } : {}) }
    })
    out.push({ ...s, name: `${label} · Auto`, description: describe(s.description, `HLS · Auto (adapts to your connection, up to ${fixed})`) })
  }
  return out
}

module.exports = { withQuality, pickVariant, variantFor, describe }
