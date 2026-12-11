// ANT1 live (official public HLS).
const { liveOnly } = require('../lib/live')

module.exports = liveOnly('ant1', 'ANT1', [
  { id: 'live', name: 'ANT1', logo: 'ant1.png', url: 'https://mcdn.antennaplus.gr/live/media0/Ant1/HLS/Ant1.m3u8' }
])
