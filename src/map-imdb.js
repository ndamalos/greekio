// SPDX-License-Identifier: AGPL-3.0-or-later
// Fills data/imdb-map.json: links every channel's series to an IMDb id.
//   npm run map-imdb            map shows not in the map yet (and retry errors)
//   npm run map-imdb -- --all   re-check every show
//   npm run map-imdb -- megatv  only these channel keys
// Prints the unmatched, low-confidence and mismatched shows at the end.
const { channels } = require('./channels')
const imdb = require('./lib/imdb')

const args = process.argv.slice(2)
const all = args.includes('--all')
const only = args.filter(a => !a.startsWith('--'))
const CONCURRENCY = 3

;(async () => {
  const map = imdb.loadMap()
  const jobs = []
  for (const c of channels) {
    if (!c.listSeries || (only.length && !only.includes(c.key))) continue
    const shows = await c.listSeries().catch(e => { console.error(c.key, e.message); return [] })
    for (const show of shows) {
      const prev = map.shows[show.id]
      if (!all && prev && prev.status !== 'error') continue
      jobs.push({ c, show })
    }
  }
  console.log(`checking ${jobs.length} shows`)

  let done = 0
  let lastSave = Date.now()
  async function worker () {
    while (jobs.length) {
      const { c, show } = jobs.shift()
      const entry = await imdb.resolve(show, c.key, () => c.getMeta(show.id))
        .catch(e => ({ name: show.name, status: 'error', reason: e.message }))
      entry.checked = new Date().toISOString().slice(0, 10)
      map.shows[show.id] = entry
      done++
      const tag = entry.status === 'ok' ? '✓' : entry.status === 'unmatched' ? '·' : '?'
      console.log(`${tag} [${done}] ${show.id} "${show.name}" → ${entry.imdb || '-'} ${entry.imdbName ? `(${entry.imdbName}, ${entry.ours}/${entry.theirs} eps)` : ''} ${entry.status}`)
      if (Date.now() - lastSave > 15000) { imdb.saveMap(map); lastSave = Date.now() }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))
  imdb.saveMap(map)

  const rows = Object.entries(map.shows)
  const count = (s) => rows.filter(([, e]) => e.status === s).length
  console.log(`\nmap: ${count('ok')} ok, ${count('low')} low-confidence, ${count('mismatch')} mismatch, ${count('unmatched')} unmatched, ${count('error')} errors (of ${rows.length})`)
  for (const s of ['low', 'mismatch', 'error']) {
    const list = rows.filter(([, e]) => e.status === s)
    if (!list.length) continue
    console.log(`\n--- ${s} (add to "overrides" in data/imdb-map.json to force a match or null) ---`)
    for (const [id, e] of list) console.log(`${id}  "${e.name}" → ${e.imdb || '-'} ${e.imdbName || ''} ${e.reason || `(${e.ours}/${e.theirs} eps)`}`)
  }
})().catch(e => { console.error(e); process.exit(1) })
