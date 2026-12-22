// SPDX-License-Identifier: AGPL-3.0-or-later
// After the nightly build: which channels failed, and for how many nights in a row.
//   node scripts/health.js dist/data/status.json [previous-status.json]
// Keeps .cache/health.json ({ channel: nights failed in a row }) between runs, writes a
// summary for the job page and `failing` (channels at the AI threshold) to GITHUB_OUTPUT.
// Exits 1 (stop the deploy) when the whole build looks broken: under half of the shows
// the live site has now.
const fs = require('fs')
const path = require('path')
const config = require('../.github/greekio.json')

const [statusFile, prevFile] = process.argv.slice(2)
const status = JSON.parse(fs.readFileSync(statusFile, 'utf8'))
let prev = null
try { prev = JSON.parse(fs.readFileSync(prevFile, 'utf8')) } catch {}
const HEALTH = path.join(__dirname, '..', '.cache', 'health.json')
let health = {}
try { health = JSON.parse(fs.readFileSync(HEALTH, 'utf8')) } catch {}

const total = (s) => Object.values((s && s.channels) || {}).reduce((n, c) => n + (c.shows || 0), 0)
const lines = ['| Channel | Shows | Episodes | Not checked yet | Live | Errors | Nights failing |', '|---|---|---|---|---|---|---|']
const failing = []
for (const [key, c] of Object.entries(status.channels)) {
  if (key === 'imdb' || key === 'static') continue // build steps, not channels
  const before = prev && prev.channels && prev.channels[key]
  // Shows missing only because the build ran out of time are not a broken channel.
  const outOfTime = (c.notChecked || 0) + (c.skippedShows || 0) > 0
  const broken = c.errors.some(e => /^listSeries/.test(e)) || (!outOfTime && (
    (before && before.shows > 0 && c.shows === 0) ||
    (before && before.shows >= 10 && c.shows < before.shows / 2) ||
    (c.errors.length >= 10 && c.shows === 0 && !c.live)))
  health[key] = broken ? (health[key] || 0) + 1 : 0
  if (health[key] >= config.ai.fixAfterFailedNights) failing.push(key)
  lines.push(`| ${key} | ${c.shows} | ${c.episodes} | ${c.notChecked || 0} | ${c.live || 0} | ${c.errors.length} | ${health[key]} |`)
}
fs.mkdirSync(path.dirname(HEALTH), { recursive: true })
fs.writeFileSync(HEALTH, JSON.stringify(health))

const now = total(status)
const was = total(prev)
const ok = !was || now >= was / 2
const summary = [`### Nightly build ${status.built}`, '', `Shows: ${now} (live site had ${was || 'none yet'}), ${status.seconds}s.` + (ok ? '' : ' **Under half: not deployed.**'), '', ...lines, '']
for (const [key, c] of Object.entries(status.channels)) if (c.errors.length) summary.push(`<details><summary>${key}: ${c.errors.length} errors</summary>\n\n${c.errors.map(e => '- ' + e).join('\n')}\n</details>`)
console.log(summary.join('\n'))
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary.join('\n') + '\n')
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `failing=${failing.join(',')}\n`)
process.exit(ok ? 0 : 1)
