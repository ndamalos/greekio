// SPDX-License-Identifier: AGPL-3.0-or-later
// Kontra Channel: live only. Feed from the player on kontrachannel.gr/livetv-kontrachannel.html
// (kontra.siliconweb.com/webtv/kontrachannel/iframe.jsp), Dec 2026.
const { liveOnly } = require('../lib/live')

module.exports = liveOnly('kontra', 'Kontra', [
  { id: 'live', name: 'Kontra', logo: 'kontra.png', url: 'https://kontralive.siliconweb.com/live/kontratv/playlist.m3u8' }
])
