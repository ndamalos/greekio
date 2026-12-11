// SPDX-License-Identifier: AGPL-3.0-or-later
// Βουλή live (official public HLS).
const { liveOnly } = require('../lib/live')

module.exports = liveOnly('vouli', 'Βουλή', [
  { id: 'live', name: 'Βουλή TV', logo: 'vouli.png', url: 'https://ert-live.ascdn.broadpeak.io/bpk-tv/VOULITV/default/index.m3u8' }
])
