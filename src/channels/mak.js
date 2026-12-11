// SPDX-License-Identifier: AGPL-3.0-or-later
// MAK TV (Makedonia TV, Antenna group) live: official public HLS on Antenna's CDN.
// maktv.gr only describes its shows (reruns); it has no episodes to play, so MAK is live only.
const { liveOnly } = require('../lib/live')

module.exports = liveOnly('mak', 'MAK TV', [
  { id: 'live', name: 'MAK TV', logo: 'mtv.png', url: 'https://mcdn.antennaplus.gr/live/media0/MAK/HLS/MAK.m3u8' }
])
