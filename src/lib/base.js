// SPDX-License-Identifier: AGPL-3.0-or-later
// The add-on's own public address, per request, for links to files it serves itself
// (e.g. /assets/logos/*.png). Taken from the request (works behind a tunnel or proxy:
// X-Forwarded-Proto/Host), or from BASE_URL when set.
const { AsyncLocalStorage } = require('async_hooks')

const store = new AsyncLocalStorage()
const FIXED = (process.env.BASE_URL || '').replace(/\/$/, '')

// Express middleware: remembers this request's base URL for the handlers it calls.
function middleware (req, _res, next) {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim()
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim()
  store.run(FIXED || (host ? `${proto}://${host}` : ''), next)
}

const baseUrl = () => FIXED || store.getStore() || `http://127.0.0.1:${process.env.PORT || 7000}`

module.exports = { middleware, baseUrl }
