// SPDX-License-Identifier: AGPL-3.0-or-later
// Regional channels (optional extra "regional", see lib/extras.js): local stations'
// own public HLS feeds. Live only. Tiles are plain text (scripts/make-text-tiles.js):
// none of these logos has a free licence.
//
// Feeds were first listed by tninis/greek-tv-resources (its playlist, not its code) and
// checked again in Dec 2026; TV Creta's and Thraki Net's are the ones in the players on
// tvcreta.gr/live-tv/ and thrakinet.tv/live/. Session-bound "chunklist_w..." URLs were
// swapped for each server's stable playlist. Availability hides a feed while it is down.
// Left out: 4E (church channel; stremio-addons.net rules exclude religion), Egnatia (its
// playlist refuses direct requests), Epsilon (its site is a parked domain), ART (on Rumble).
const { liveOnly } = require('../lib/live')

const reg = (f) => ({ ...f, group: 'regional' })

module.exports = liveOnly('regional', 'Περιφερειακά', [
  reg({ id: 'tvcreta', name: 'TV Creta', logo: 'reg-tvcreta.png', url: 'https://live.streams.ovh/tvcreta/tvcreta/playlist.m3u8' }),
  reg({ id: 'thrakinet', name: 'Θράκη Net', logo: 'reg-thrakinet.png', url: 'https://cdn.onestreaming.com/thrakinettv/thrakinettv/playlist.m3u8' }),
  reg({ id: 'aeolos', name: 'Aeolos TV', logo: 'reg-aeolos.png', url: 'https://cdn.istoikona.com/aeolostv/live/playlist.m3u8' }),
  reg({ id: 'syros', name: 'Syros TV1', logo: 'reg-syros.png', url: 'https://eco.streams.ovh:1936/syrostv1/syrostv1/playlist.m3u8' }),
  reg({ id: 'besttv', name: 'Best TV', logo: 'reg-besttv.png', url: 'https://besttv.siliconweb.com/bestTV/live_abr/playlist.m3u8' }),
  reg({ id: 'vergina', name: 'Vergina TV', logo: 'reg-vergina.png', url: 'https://verginanews.gr:8443/hls_live/stream1.m3u8' }),
  reg({ id: 'diavata', name: 'Diavata TV', logo: 'reg-diavata.png', url: 'https://183.giatvcdn.com/giatv/giatv-diavatatvonline/diavatatvonline/playlist.m3u8' }),
  reg({ id: 'pella', name: 'Pella TV', logo: 'reg-pella.png', url: 'https://video.streams.ovh:1936/pellatv/pellatv/playlist.m3u8' }),
  reg({ id: 'ena', name: 'Ena Channel', logo: 'reg-ena.png', url: 'https://cdn5.smart-tv-data.com/ena/ena_channel/playlist.m3u8' }),
  reg({ id: 'starcentral', name: 'Star Κεντρικής Ελλάδας', logo: 'reg-starcentral.png', url: 'https://telmaco-cdn.akamaized.net/starcgr/default/index.m3u8' }),
  reg({ id: 'alert', name: 'Alert TV', logo: 'reg-alert.png', url: 'https://itv.streams.ovh/ALEERT/ALEERT/playlist.m3u8' }),
  reg({ id: 'high', name: 'High TV', logo: 'reg-high.png', url: 'https://live.streams.ovh/hightv/hightv/playlist.m3u8' }),
  reg({ id: 'eurotv', name: 'Euro TV', logo: 'reg-eurotv.png', url: 'https://183.giatvcdn.com/ssh101/ssh101/eurotvlive/playlist.m3u8' }),
  reg({ id: 'gnomi', name: 'Gnomi TV', logo: 'reg-gnomi.png', url: 'https://live.streams.ovh:8081/gnomitv/index.m3u8' })
])
