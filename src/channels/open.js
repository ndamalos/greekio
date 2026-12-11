// Open live (official public HLS).
const { liveOnly } = require('../lib/live')

module.exports = liveOnly('open', 'Open', [
  { id: 'live', name: 'Open', logo: 'open.png', url: 'https://liveopen.siliconweb.com/openTvLive/liveopen/playlist.m3u8' }
])
