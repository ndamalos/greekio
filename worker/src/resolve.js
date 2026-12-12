// SPDX-License-Identifier: AGPL-3.0-or-later
// Streams looked up when someone presses play, instead of in the nightly build:
//   ant1: antenna.gr gives its free episodes only to viewers in Greece (from elsewhere
//         it returns a "not in Greece" video). Looked up only when Cloudflare places the
//         viewer in Greece; everyone else gets no stream. Nothing is proxied or spoofed:
//         the player then fetches the MP4 straight from ANT1.
//   mad:  MAD TV's live playlist comes from Kick's public channel API with a short-lived
//         viewer token. One plain request with an honest user agent; if Kick refuses it,
//         MAD simply has no stream (and is not retried in other ways).

const UA = 'Greekio/1.0 (+https://github.com/ndamalos/greekio)'
const memo = new Map() // per isolate, short-lived

async function remember (key, ttlMs, fn) {
  const hit = memo.get(key)
  if (hit && hit.until > Date.now()) return hit.value
  const value = await fn()
  memo.set(key, { value, until: Date.now() + ttlMs })
  if (memo.size > 500) memo.delete(memo.keys().next().value)
  return value
}

const tidy = (s) => (s || '').replace(/\s+/g, ' ').trim()

async function ant1 (episodeId, country) {
  if (country !== 'GR') return []
  const cid = String(episodeId).split(':')[3]
  if (!cid || !/^[a-z0-9]+$/.test(cid)) return []
  const d = await remember('ant1:' + cid, 6 * 3600e3, async () => {
    const r = await fetch(`https://www.antenna.gr/templates/data/PlayerDataGraphQL_v2?cid=${cid}`, { headers: { 'User-Agent': UA } })
    if (!r.ok) throw new Error(`ant1 ${r.status}`)
    return r.json()
  })
  const url = d && (d.url || d.video_url)
  if (!url || /noGR/i.test(url)) return []
  return [{
    url,
    name: 'Greekio · ANT1',
    description: `${tidy(d.title)}\nMP4`,
    subtitles: d.subtitle ? [{ id: 'ant1-' + (d.slang || 'el'), url: d.subtitle, lang: d.slang || 'ell' }] : [],
    behaviorHints: { bingeGroup: 'ant1-mp4' }
  }]
}

async function mad () {
  const url = await remember('mad', 4 * 60e3, async () => {
    const r = await fetch('https://kick.com/api/v2/channels/madtvgreece/livestream', { headers: { 'User-Agent': UA, Accept: 'application/json' } })
    if (!r.ok) return null
    const j = await r.json().catch(() => null)
    return (j && j.data && j.data.playback_url) || null
  })
  return url ? [{ url, name: 'MAD TV', description: 'Ζωντανά · HLS' }] : []
}

// marker: { resolve: 'ant1' | 'mad', id? }
async function resolveMarker (marker, id, country) {
  try {
    if (marker.resolve === 'ant1') {
      const out = await ant1(marker.id || id, country)
      return marker.title ? out.map(s => ({ ...s, description: [marker.title, s.description].join('\n') })) : out
    }
    if (marker.resolve === 'mad') return await mad()
  } catch (e) {
    console.log(`resolve ${marker.resolve} ${id}: ${e.message}`)
  }
  return []
}

export { resolveMarker, UA }
