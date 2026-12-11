// Skai live (official public HLS).
const { liveOnly } = require('../lib/live')

module.exports = liveOnly('skai', 'Skai', [
  { id: 'live', name: 'Skai', logo: 'skai.png', url: 'https://skai-live-gr.siliconweb.com/media/cambria4/index.m3u8' }
])
