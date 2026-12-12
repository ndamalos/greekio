// SPDX-License-Identifier: AGPL-3.0-or-later
// Cyprus live channels (optional extra "cyprus", see lib/extras.js): the public
// broadcaster RIK (CyBC) and the main private channels, on their own CDN (cloudskep).
// RIK 1/2/HD are Cyprus-only for viewers; RIK Sat is the open satellite feed.
// Sigma does not stream around the clock; availability hides it while it is off.
const { liveOnly } = require('../lib/live')

const cy = (f) => ({ ...f, group: 'cyprus' })

module.exports = liveOnly('cyprus', 'Κύπρος', [
  cy({ id: 'rik1', name: 'ΡΙΚ 1', logo: 'rik1.png', url: 'https://l6.cloudskep.com/rikct/rik1/playlist.m3u8' }),
  cy({ id: 'rik2', name: 'ΡΙΚ 2', logo: 'rik2.png', url: 'https://l6.cloudskep.com/rikct/rik2/playlist.m3u8' }),
  cy({ id: 'rikhd', name: 'ΡΙΚ HD', logo: 'rikhd.png', url: 'https://l6.cloudskep.com/rikct/rikhd/playlist.m3u8' }),
  cy({ id: 'riksat', name: 'ΡΙΚ Sat', logo: 'riksat.png', url: 'https://l3.cloudskep.com/cybcsat/abr/playlist.m3u8' }),
  cy({ id: 'omega', name: 'Omega', logo: 'omega.png', url: 'https://l1.cloudskep.com/omegatv/omcy/playlist.m3u8' }),
  cy({ id: 'sigma', name: 'Sigma', logo: 'sigma.png', url: 'https://sl2.sigmatv.com/hls/live.m3u8' }),
  cy({ id: 'ant1cy', name: 'ANT1 Cyprus', logo: 'ant1cy.png', url: 'https://l2.cloudskep.com/ant1cm2/abr/playlist.m3u8' })
])
