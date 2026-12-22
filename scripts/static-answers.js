// SPDX-License-Identifier: AGPL-3.0-or-later
// Ready-made answers in dist/ for the requests most default installs make: the Series,
// Films and Radio rows, and the page of every show and film. Cloudflare serves them as
// static files (free, no daily limit) without starting the Worker; the matching `!/`
// lines are in worker/wrangler.toml. The Worker itself writes them here, reading dist/
// from disk, so they can't differ from what it would answer.
//
// Installs with options (/<options>/...) still go to the Worker, and so do the manifest,
// the Live row, search and streams: they are what the usage counts are made of.
const fs = require('fs')
const path = require('path')

const ROWS = ['/catalog/series/gr-shows.json', '/catalog/movie/gr-movies.json', '/catalog/tv/gr-radio.json']

// Static files get no headers from the Worker; Stremio web needs the CORS one.
const HEADERS = ['/catalog/*', '/meta/*'].map(p => `${p}
  Access-Control-Allow-Origin: *
  Access-Control-Allow-Headers: *
  ! Cache-Control
  Cache-Control: public, max-age=1800
`).join('')

// out: the dist folder, with data/ complete. metas: every show's and film's { id, type }.
// Returns { files, failed: [path] }; a failed page answers 404 on the live site.
async function writeStaticAnswers (out, metas) {
  const { default: worker } = await import('../worker/src/index.js')
  const env = {
    ASSETS: {
      fetch: async (req) => {
        try { return new Response(fs.readFileSync(path.join(out, new URL(req.url).pathname))) } catch { return new Response('', { status: 404 }) }
      }
    }
  }
  const save = async (url, file) => {
    const r = await worker.fetch(new Request('https://build.invalid' + url), env, { waitUntil () {} })
    const text = await r.text()
    const body = JSON.parse(text)
    if (body.error || body.meta === null) throw new Error('no answer')
    fs.mkdirSync(path.dirname(path.join(out, file)), { recursive: true })
    fs.writeFileSync(path.join(out, file), text)
  }
  for (const row of ROWS) await save(row, row)
  const failed = []
  for (const { id, type } of metas) {
    const file = `/meta/${type}/${id}.json`
    // An id with a slash can't be one file name.
    try {
      if (/[/\\]/.test(id)) throw new Error('slash in id')
      await save(`/meta/${type}/${encodeURIComponent(id)}.json`, file)
    } catch (e) { failed.push(`${file}: ${e.message}`) }
  }
  fs.writeFileSync(path.join(out, '_headers'), HEADERS)
  return { files: ROWS.length + metas.length - failed.length, failed }
}

module.exports = { ROWS, HEADERS, writeStaticAnswers }
