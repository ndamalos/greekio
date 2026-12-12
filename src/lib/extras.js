// SPDX-License-Identifier: AGPL-3.0-or-later
// Optional extra channels, picked when the add-on is installed.
//
// The default install (/manifest.json) shows the main channels only. A user who wants
// extras installs a URL with the groups in its first path segment, joined by "-":
//   /kids-sports/manifest.json, /cyprus/manifest.json, /kids-sports-starint-cyprus/manifest.json, /regional/manifest.json
// Short and typable on a TV box, and each combination is just a folder, so it also works
// when the add-on is served as static files. /configure builds the URL with checkboxes.
// They are one kind of install option; lib/options.js parses the whole segment.
//
// A live feed joins a group with `group: '<key>'` in its channel module (see lib/live.js).

const GROUPS = [
  { key: 'kids', title: 'ERT Kids', en: 'ERT Kids' },
  {
    key: 'sports',
    title: 'ERT Sports 1-4 (μόνο όταν μεταδίδουν)',
    en: 'ERT Sports 1-4 (only while they broadcast)',
    // Shown under the checkbox: sports rights are stricter, so this one is the user's call.
    warnEl: 'Οι αθλητικές μεταδόσεις έχουν συχνά αυστηρότερα δικαιώματα. Τις ενεργοποιείς με δική σου ευθύνη.',
    warnEn: 'Sports broadcasts often come with stricter rights. Turn them on at your own risk.'
  },
  { key: 'starint', title: 'Star International', en: 'Star International' },
  { key: 'cyprus', title: 'Κύπρος: ΡΙΚ 1, ΡΙΚ 2, ΡΙΚ HD, ΡΙΚ Sat, Omega, Sigma, ANT1 Cyprus', en: 'Cyprus: RIK 1, RIK 2, RIK HD, RIK Sat, Omega, Sigma, ANT1 Cyprus' },
  { key: 'regional', title: 'Περιφερειακά: TV Creta, Θράκη Net, Aeolos, Syros TV1, Best TV, Vergina και άλλα', en: 'Regional: TV Creta, Thraki Net, Aeolos, Syros TV1, Best TV, Vergina and more' }
]
const KEYS = GROUPS.map(g => g.key)

// "kids-cyprus" -> ['kids', 'cyprus'] (known keys only, fixed order). Anything else -> null.
function parse (segment) {
  if (!segment || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(segment)) return null
  const picked = segment.split('-')
  if (!picked.every(k => KEYS.includes(k))) return null
  return KEYS.filter(k => picked.includes(k))
}

const segmentFor = (keys) => KEYS.filter(k => keys.includes(k)).join('-')


module.exports = { GROUPS, KEYS, parse, segmentFor }
