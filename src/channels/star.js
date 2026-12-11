// Star live (official public HLS).
const { liveOnly } = require('../lib/live')

module.exports = liveOnly('star', 'Star', [
  { id: 'live', name: 'Star', logo: 'star.png', url: 'https://livestar.siliconweb.com/starvod/star4/star4newhd.m3u8' }
])
