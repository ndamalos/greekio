// SPDX-License-Identifier: AGPL-3.0-or-later
// Greek radio: the stations' own live audio streams (Icecast/Shoutcast, MP3 or AAC), as
// their websites' players use them. They show in their own "Radio" row (catalog gr-radio,
// opt-in with the `radio` or p<station> install options), never in the Live row: group 'radio' is not an
// extras group, lib/options.js keeps the two rows apart.
// Found and tested from Greece, Dec 2026, on each station's own player page; none needs a
// Referer, cookie or login. The revma.com links redirect to a short-lived token URL by
// themselves, so the stable address is the one to keep. Tiles are the stations' logos on
// a square, made by scripts/make-radio-tiles.js (sources in assets/logo-sources/radio/).
const { liveOnly } = require('../lib/live')

const S = (id, name, url) => ({ id, name, logo: `radio-${id}.png`, group: 'radio', kind: 'radio', url })

module.exports = liveOnly('radio', 'Radio', [
  // Nikos's first four (Athens)
  S('hit889', 'Hit 88.9', 'https://stream.rcs.revma.com/r0yaerez1duvv'),
  S('music892', 'Music 89.2', 'https://netradio.live24.gr/music892'),
  S('deejay952', 'Athens DeeJay 95.2', 'https://stream.rcs.revma.com/f663xvvehkcwv'),
  S('maxi998', 'Μάχη 99.8', 'https://maxhfm.streams.gr/ic/maxhfm/stream'),
  // ERT (ertecho.gr station pages)
  S('ertproto', 'ΕΡΤ Πρώτο', 'https://radiostreaming.ert.gr/ert-proto'),
  S('ertdeftero', 'ΕΡΤ Δεύτερο', 'https://radiostreaming.ert.gr/ert-deftero'),
  S('erttrito', 'ΕΡΤ Τρίτο', 'https://radiostreaming.ert.gr/ert-trito'),
  S('erasport', 'ΕΡΑ Σπορ', 'https://radiostreaming.ert.gr/ert-erasport'),
  S('ertkosmos', 'ΕΡΤ Kosmos', 'https://radiostreaming.ert.gr/ert-kosmos'),
  // Other Athens stations
  S('menta880', 'Menta 88.0', 'https://netradio.live24.gr/menta88ath'),
  S('lampsi923', 'Λάμψη 92.3', 'https://stream.rcs.revma.com/hnqr3yvehkcwv'),
  S('pepper966', 'Pepper 96.6', 'https://netradio.live24.gr/pepper9660'),
  S('love975', 'Love Radio 97.5', 'https://loveradio.live24.gr/loveradio-1000'),
  S('real978', 'Real FM 97.8', 'https://realfm.live24.gr/realfm'),
  S('melodia992', 'Μελωδία 99.2', 'https://stream.rcs.revma.com/8tdwa6ez1duvv'),
  S('skai1003', 'ΣΚΑΪ 100.3', 'https://skai.live24.gr/skai1003'),
  S('sfera1022', 'Sfera 102.2', 'https://sfera.live24.gr/sfera4132')
])
