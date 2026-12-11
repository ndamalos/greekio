// SPDX-License-Identifier: AGPL-3.0-or-later
// ERT live (official public HLS).
const { liveOnly } = require('../lib/live')

module.exports = liveOnly('ert', 'ERT', [
  { id: 'ert1', name: 'ΕΡΤ1', logo: 'ert1.png', url: 'https://ert-live.ascdn.broadpeak.io/bpk-tv/ERT1/default/index.m3u8' },
  { id: 'ert2', name: 'ΕΡΤ2', logo: 'ert2.png', url: 'https://ert-live.ascdn.broadpeak.io/bpk-tv/ERT2/default/index.m3u8' },
  { id: 'ert3', name: 'ΕΡΤ3', logo: 'ert3.png', url: 'https://ert-live.ascdn.broadpeak.io/bpk-tv/ERT3/default/index.m3u8' },
  { id: 'ertnews', name: 'ΕΡΤ News', logo: 'ertnews.png', url: 'https://ert-live.ascdn.broadpeak.io/bpk-tv/ERTNews/default/index.m3u8' },
  { id: 'ertworld', name: 'ΕΡΤ World', logo: 'ertworld.png', url: 'https://ert-live.ascdn.broadpeak.io/bpk-tv/ERTCosmos/default/index.m3u8' }
])
