// SPDX-License-Identifier: AGPL-3.0-or-later
// Optional extra channels, picked when the add-on is installed.
//
// The default install (/manifest.json) shows the main channels only. A user who wants
// extras installs a URL with the groups in its first path segment, joined by "-":
//   /kids-sports/manifest.json, /cyprus/manifest.json, /kids-sports-starint-cyprus/manifest.json
// Short and typable on a TV box, and each combination is just a folder, so it also works
// when the add-on is served as static files. /configure builds the URL with checkboxes.
//
// A live feed joins a group with `group: '<key>'` in its channel module (see lib/live.js).

const GROUPS = [
  { key: 'kids', title: 'ERT Kids' },
  { key: 'sports', title: 'ERT Sports 1-4 (μόνο όταν μεταδίδουν)' },
  { key: 'starint', title: 'Star International' },
  { key: 'cyprus', title: 'Κύπρος: ΡΙΚ 1, ΡΙΚ 2, ΡΙΚ HD, ΡΙΚ Sat, Omega, Sigma, ANT1 Cyprus' }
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

// Express middleware: /<groups>/... -> /<sdk config>/... so the SDK router passes
// { extras: [...] } to the handlers as `config`.
function middleware (req, res, next) {
  const m = req.url.match(/^\/([^/?]+)(\/.*)$/)
  const keys = m && parse(m[1])
  if (keys) req.url = '/' + encodeURIComponent(JSON.stringify({ extras: keys })) + m[2]
  next()
}

const picked = (config) => (config && Array.isArray(config.extras)) ? config.extras : []

module.exports = { GROUPS, KEYS, parse, segmentFor, middleware, picked }
