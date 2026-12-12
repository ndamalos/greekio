// SPDX-License-Identifier: AGPL-3.0-or-later
// Groovy TV (music channel): live only. Its public HLS feed on onair-radio.eu, Dec 2026
// (the channel's own site was not reachable to cross-check it).
const { liveOnly } = require('../lib/live')

module.exports = liveOnly('groovy', 'Groovy', [
  { id: 'live', name: 'Groovy', logo: 'groovy.png', url: 'https://web.onair-radio.eu/groovytv/groovytv/playlist.m3u8' }
])
