// SPDX-License-Identifier: AGPL-3.0-or-later
// Helpers for channels whose live feed is a fixed, public HLS URL.

const LOGOS = 'https://raw.githubusercontent.com/tninis/greek-tv-resources/main/Images/'

// feeds: [{ id, name, logo, url }]  (id is the part after "<key>:", logo a file in LOGOS or a full URL)
function liveChannel (key, feeds) {
  const items = feeds.map(f => ({
    ...f,
    fullId: `${key}:${f.id}`,
    logoUrl: /^https?:/.test(f.logo) ? f.logo : LOGOS + f.logo
  }))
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
    // Returns null for ids that are not ours, otherwise the streams.
    liveStreams: (id) => {
      const f = items.find(i => i.fullId === id)
      if (!f) return null
      return [{ url: f.url, name: f.name, description: 'Ζωντανά · HLS' }]
    }
  }
}

// No notWebReady: that flag routes the stream through Stremio's streaming server,
// which rejects live HLS ("Live media is not supported"). Live feeds go straight to
// the player. Some (ERT, Βουλή, ANT1, MAK) carry audio as a separate HLS rendition;
// Stremio's players on Android TV, phone and desktop play that with sound.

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
