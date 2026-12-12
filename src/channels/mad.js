// SPDX-License-Identifier: AGPL-3.0-or-later
// MAD TV live. Mad's own site (mad.gr/madtv) embeds its live stream from Kick
// (kick.com/madtvgreece); Mad has no YouTube live. Kick's public channel API gives the
// current HLS playlist with a viewer token, the same one Kick's player gets, so the URL
// is looked up when someone presses play and cached briefly.
// Dec 2026: Kick's API refuses Node's fetch (403 "blocked by security policy"), so this
// returns no stream for now and availability hides the feed.
const { liveOnly } = require('../lib/live')
const { cached, UA, siteFetch } = require('../lib/http')

const API = 'https://kick.com/api/v2/channels/madtvgreece/livestream'

async function playbackUrl () {
  return cached('mad:live', 5 * 60 * 1000, async () => {
    const r = await siteFetch(API, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(15000) })
    if (!r.ok) throw new Error(`kick ${r.status}`)
    const j = await r.json()
    const url = j && j.data && j.data.playback_url
    if (!url) throw new Error('mad: not live')
    return url
  })
}

module.exports = liveOnly('mad', 'MAD TV', [
  { id: 'live', name: 'MAD TV', logo: 'mad.png', resolve: playbackUrl }
])
