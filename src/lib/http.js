// SPDX-License-Identifier: AGPL-3.0-or-later
// Shared helpers for channel modules: fetch HTML, cache results, normalise text.
const cheerio = require('cheerio')
const robots = require('./robots')
const pkg = require('../../package.json')

// Greekio says who it is first. If a site refuses that (401/403/406), the same request
// is tried once more as a regular Chrome browser, so a channel keeps working
// (Nikos's call, Dec 2026). Counted in fallbackHits for the build's status report.
const UA = `Greekio/${pkg.version} (+https://github.com/ndamalos/greekio)`
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
const REFUSED = [401, 403, 406]
const fallbackHits = new Map() // host -> count

// fetch() for a channel's own website or API: honest user agent, the site's
// robots.txt Crawl-delay (lib/robots.js), and the browser fallback above. Stream
// playlists and segments on CDNs use plain fetch().
async function siteFetch (url, opts = {}) {
  await robots.before(url, UA)
  return uaFetch(url, opts)
}

// Honest user agent with the browser fallback, without the robots.txt step: for
// stream playlists and CDN checks (lib/quality.js, availability, check.js).
async function uaFetch (url, opts = {}) {
  const headers = opts.headers || {}
  const res = await fetch(url, { ...opts, headers: { ...headers, 'User-Agent': UA } })
  if (!REFUSED.includes(res.status)) return res
  const host = new URL(url).host
  fallbackHits.set(host, (fallbackHits.get(host) || 0) + 1)
  return fetch(url, { ...opts, headers: { ...headers, 'User-Agent': BROWSER_UA } })
}
const fallbackReport = () => Object.fromEntries(fallbackHits)

// Tiny in-memory cache. Failed lookups are not cached.
const cache = new Map()
async function cached (key, ttlMs, fn) {
  const hit = cache.get(key)
  if (hit && hit.until > Date.now()) return hit.value
  const value = await fn()
  cache.set(key, { value, until: Date.now() + ttlMs })
  return value
}

// Returns a cheerio document, or null on 404.
async function getHtml (url, headers = {}) {
  const res = await siteFetch(url, { headers: { 'Accept-Language': 'el-GR,el;q=0.9', ...headers } })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`${res.status} for ${url}`)
  return cheerio.load(await res.text())
}

// Lowercase and drop Greek accents so "νησι" finds "Το Νησί".
function normalise (s) {
  return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

module.exports = { UA, BROWSER_UA, cached, getHtml, siteFetch, uaFetch, fallbackReport, normalise }
