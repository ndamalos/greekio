// Alpha live (official public HLS).
const { liveOnly } = require('../lib/live')

module.exports = liveOnly('alpha', 'Alpha', [
  { id: 'live', name: 'Alpha', logo: 'alpha.png', url: 'https://alphatvlive2.siliconweb.com/alphatvlive/live_abr/playlist.m3u8' }
])
