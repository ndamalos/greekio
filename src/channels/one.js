// SPDX-License-Identifier: AGPL-3.0-or-later
// ONE Channel: live only. Feed from the player on onechannel.gr/live-tv/
// (deliver.siliconweb.com/onechannel/live_dvr.html), Dec 2026.
const { liveOnly } = require('../lib/live')

module.exports = liveOnly('one', 'ONE', [
  { id: 'live', name: 'ONE', logo: 'one.png', url: 'https://onechannel.siliconweb.com/one/live_abr/playlist_dvr.m3u8' }
])
