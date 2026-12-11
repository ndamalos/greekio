// SPDX-License-Identifier: AGPL-3.0-or-later
// Shared helpers for channel modules: fetch HTML, cache results, normalise text.
const cheerio = require('cheerio')

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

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
  const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'el-GR,el;q=0.9', ...headers } })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`${res.status} for ${url}`)
  return cheerio.load(await res.text())
}

// Lowercase and drop Greek accents so "νησι" finds "Το Νησί".
function normalise (s) {
  return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

module.exports = { UA, cached, getHtml, normalise }
