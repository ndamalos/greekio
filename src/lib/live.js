// Helpers for channels whose live feed is a fixed, public HLS URL.
const remux = require('./remux')

// Public address of this add-on, used for remuxed live URLs. Set PUBLIC_URL when
// other devices (an Android box, a hosted copy) must reach it.
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://127.0.0.1:${process.env.PORT || 7000}`).replace(/\/$/, '')

const LOGOS = 'https://raw.githubusercontent.com/tninis/greek-tv-resources/main/Images/'

// feeds: [{ id, name, logo, url }]  (id is the part after "<key>:", logo a file in LOGOS or a full URL)
function liveChannel (key, feeds) {
  const items = feeds.map(f => ({
    ...f,
    fullId: `${key}:${f.id}`,
    logoUrl: /^https?:/.test(f.logo) ? f.logo : LOGOS + f.logo
  }))
  for (const f of items) remux.register(f.fullId, f.url)
  const metaOf = f => ({
    id: f.fullId,
    type: 'tv',
    name: f.name,
    poster: f.logoUrl,
    posterShape: 'square',
    logo: f.logoUrl,
    description: `${f.name} ζωντανά`,
    language: 'ell',
    country: 'GR'
  })
  return {
    live: () => items.map(metaOf),
    liveMeta: (id) => { const f = items.find(i => i.fullId === id); return f ? metaOf(f) : null },
    // Returns null for ids that are not ours, otherwise a Promise of streams.
    liveStreams: (id) => {
      const f = items.find(i => i.fullId === id)
      if (!f) return null
      return streamsFor(f)
    }
  }
}

// No notWebReady: that flag routes the stream through Stremio's streaming server,
// which rejects live HLS ("Live media is not supported"). Live feeds go straight to
// the player. Feeds whose audio is a separate HLS rendition (ERT, Βουλή, ANT1, MAK)
// play silent in Stremio, so those go through our ffmpeg remux (src/lib/remux.js).
//
// LIVE_COMPARE (on unless set to 0): for those feeds offer both the broadcaster's
// own playlist and the remux, so players that handle separate audio (e.g. on
// Android TV) can be compared with the remux.
const LIVE_COMPARE = process.env.LIVE_COMPARE !== '0'

async function streamsFor (f) {
  const direct = { url: f.url, name: f.name, description: 'Ζωντανά · HLS' }
  if (!(await remux.plan(f.url))) return [direct] // audio already in the video
  const viaRemux = {
    url: `${PUBLIC_URL}/remux/${encodeURIComponent(f.fullId)}/index.m3u8`,
    name: f.name,
    description: 'Με ήχο μέσω ffmpeg (remux)'
  }
  const separate = { ...direct, description: 'Απευθείας (direct) · ο ήχος είναι ξεχωριστό κανάλι' }
  if (!remux.ffmpegAvailable()) return [separate]
  return LIVE_COMPARE ? [separate, viaRemux] : [viaRemux]
}

// Builds a live-only channel module.
function liveOnly (key, name, feeds) {
  const ch = liveChannel(key, feeds)
  return {
    key,
    name,
    live: ch.live,
    getMeta: async (id) => ch.liveMeta(id),
    getStreams: async (id) => ch.liveStreams(id) || []
  }
}

module.exports = { LOGOS, liveChannel, liveOnly }
