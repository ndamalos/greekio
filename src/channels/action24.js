// SPDX-License-Identifier: AGPL-3.0-or-later
// Action24 live (official public HLS).
const { liveOnly } = require('../lib/live')

module.exports = liveOnly('action24', 'Action24', [
  { id: 'live', name: 'Action24', logo: 'action24.png', url: 'https://actionlive.siliconweb.com/actionabr/actiontv/actionlive/actiontv_source/chunks.m3u8' }
])
