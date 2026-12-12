// Poster format check for the static build.
//
// Some sites serve AVIF (or WebP) behind a .jpg name: megatv.com's WordPress converts
// many uploads. Stremio shows those, but Nuvio desktop and older Android TV boxes can't
// decode AVIF, so the tile stays blank (seen Dec 2026). For a WordPress upload we then
// point at the "medium_large" size WordPress makes (768 px wide), which is a real JPEG.
// Nothing is re-hosted: the poster still loads from the broadcaster's own site.
//
// Only the first bytes of each image are read (Range request, body cancelled), and the
// build keeps the answer for POSTER_CACHE_DAYS, so this costs a few hundred small
// requests once a month.

const { uaFetch } = require('./http')

const HEAD_BYTES = 4096

// Image format from its first bytes.
function sniff (b) {
  if (!b || b.length < 12) return 'unknown'
  if (b[0] === 0xFF && b[1] === 0xD8) return 'jpeg'
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return 'png'
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'gif'
  const ascii = (from, to) => String.fromCharCode(...b.slice(from, to))
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp'
  if (ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12)
    if (brand === 'avif' || brand === 'avis') return 'avif'
    if (/^hei|^hev|^mif1/.test(brand)) return 'heic'
  }
  return 'unknown'
}

// Formats that some players we care about can't show.
const UNSAFE = new Set(['avif', 'webp', 'heic'])

// Width and height from an AVIF/HEIF 'ispe' box (in the header, before the pixels).
function ispe (b) {
  for (let i = 4; i + 16 <= b.length; i++) {
    if (b[i] === 0x69 && b[i + 1] === 0x73 && b[i + 2] === 0x70 && b[i + 3] === 0x65) {
      const u32 = (o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0
      const w = u32(i + 8); const h = u32(i + 12)
      if (w > 0 && h > 0 && w < 20000 && h < 20000) return { w, h }
    }
  }
  return null
}

// WordPress's 768-wide copy of an upload, or null when this isn't one or it's too small.
// WordPress rounds the height: round(h * 768 / w).
function wpMediumLarge (url, size) {
  const m = /^(https?:\/\/[^?#]+\/wp-content\/uploads\/[^?#]+?)(\.(?:jpe?g|png))$/i.exec(url)
  if (!m || !size || size.w <= 768) return null
  if (/-\d+x\d+$/.test(m[1])) return null // already a resized copy
  return `${m[1]}-768x${Math.round(size.h * 768 / size.w)}${m[2]}`
}

async function head (url, fetchFn = uaFetch) {
  const res = await fetchFn(url, { headers: { Range: `bytes=0-${HEAD_BYTES - 1}` } })
  if (!res.ok) { try { await res.body?.cancel() } catch {} ; return { status: res.status } }
  const chunks = []; let n = 0
  const reader = res.body.getReader()
  try {
    while (n < HEAD_BYTES) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value); n += value.length
    }
  } finally { try { await reader.cancel() } catch {} }
  const bytes = new Uint8Array(n); let o = 0
  for (const c of chunks) { bytes.set(c, o); o += c.length }
  return { status: res.status, bytes }
}

// The poster URL to publish: the original when it's a format every player shows,
// otherwise a JPEG/PNG copy where one exists (else the original, unchanged).
async function safePoster (url, fetchFn = uaFetch) {
  const first = await head(url, fetchFn)
  if (!first.bytes) return { url, format: 'error', status: first.status }
  const format = sniff(first.bytes)
  if (!UNSAFE.has(format)) return { url, format }
  const alt = wpMediumLarge(url, ispe(first.bytes))
  if (alt) {
    const second = await head(alt, fetchFn).catch(() => ({}))
    const f2 = second.bytes ? sniff(second.bytes) : 'error'
    if (f2 === 'jpeg' || f2 === 'png') return { url: alt, format, replaced: true }
  }
  return { url, format }
}

module.exports = { sniff, ispe, wpMediumLarge, safePoster, UNSAFE }
