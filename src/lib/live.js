// SPDX-License-Identifier: AGPL-3.0-or-later
// Helpers for channels whose live feed is a fixed, public HLS URL.

const { baseUrl } = require('./base')

// Square logo tiles made for Stremio's square live posters (assets/logos/, built by
// scripts/make-logos.js from the Wikimedia Commons / broadcaster logos listed there).
const LOGOS = '/assets/logos/'

// feeds: [{ id, name, logo, url, group?, kind?, resolve? }]
//   kind: 'radio' for audio streams (lib/options.js puts group 'radio' in the Radio row)
//   id: the part after "<key>:"; logo: a file in assets/logos/ or a full URL
//   group: optional extra (see lib/extras.js); left out of the Live row unless the user picked it
//   resolve: async () => url, for feeds whose playlist URL changes (used instead of url)
function liveChannel (key, feeds) {
  const items = feeds.map(f => ({
    ...f,
    fullId: `${key}:${f.id}`,
    logoPath: /^https?:/.test(f.logo) ? f.logo : LOGOS + f.logo
  }))
  // Absolute logo URL for this request (our own tiles are served from /assets).
  const logoOf = f => /^https?:/.test(f.logoPath) ? f.logoPath : baseUrl() + f.logoPath
  const metaOf = f => ({
    id: f.fullId,
    type: 'tv',
    name: f.name,
    poster: logoOf(f),
    posterShape: 'square',
    logo: logoOf(f),
    description: f.kind === 'radio' ? `${f.name} · ραδιόφωνο ζωντανά` : `${f.name} ζωντανά`,
    language: 'ell',
    country: 'GR'
  })
  return {
    live: () => items.map(metaOf),
    // id -> extras group, for the feeds that have one
    groups: () => Object.fromEntries(items.filter(f => f.group).map(f => [f.fullId, f.group])),
    liveMeta: (id) => { const f = items.find(i => i.fullId === id); return f ? metaOf(f) : null },
    // Returns null for ids that are not ours, otherwise the streams.
    // Fixed URLs answer at once; resolve() feeds return a promise (callers await getStreams).
    liveStreams: (id) => {
      const f = items.find(i => i.fullId === id)
      if (!f) return null
      const streamOf = url => url ? [{ url, name: f.name, description: f.kind === 'radio' ? 'Ραδιόφωνο · ζωντανά' : 'Ζωντανά · HLS' }] : []
      return f.resolve ? f.resolve().then(streamOf, () => []) : streamOf(f.url)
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
    liveGroups: ch.groups,
    getMeta: async (id) => ch.liveMeta(id),
    getStreams: async (id) => ch.liveStreams(id) || []
  }
}

module.exports = { LOGOS, liveChannel, liveOnly }
