// SPDX-License-Identifier: AGPL-3.0-or-later
// robots.txt, as far as it costs no content (Nikos's rule, Dec 2026: no channel or show
// may be lost). Each site's robots.txt is read once a day; the group for "Greekio" wins
// over "*".
//   - Crawl-delay is kept: requests to that site are spaced out (slower, nothing lost).
//   - Disallow is reported, not obeyed: a disallowed page is still fetched, and the
//     nightly build counts these in status.json, so it's visible which channels
//     depend on pages a site asks crawlers to skip (e.g. tvopen.gr's /templates/).
// Only channel sites' pages and APIs go through this (lib/http.js siteFetch); a
// lookup made when a viewer presses play is the viewer's request, not crawling.
const DAY = 864e5
const AGENT = 'greekio'
const cache = new Map() // origin -> { until, value: { rules, delay } }
const disallowedHits = new Map() // origin -> count, for status reports

// robots.txt text -> { rules: [{ allow, path }], delay: seconds } for our agent.
function parse (text) {
  const groups = [] // { agents: [], rules: [], delay }
  let cur = null
  let lastWasAgent = false
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim()
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i)
    if (!m) continue
    const key = m[1].toLowerCase()
    const val = m[2].trim()
    if (key === 'user-agent') {
      if (!lastWasAgent) { cur = { agents: [], rules: [], delay: 0 }; groups.push(cur) }
      cur.agents.push(val.toLowerCase())
      lastWasAgent = true
      continue
    }
    lastWasAgent = false
    if (!cur) continue
    if (key === 'crawl-delay') cur.delay = Number(val) || 0
    else if ((key === 'allow' || key === 'disallow') && val) cur.rules.push({ allow: key === 'allow', path: val })
  }
  const ours = groups.filter(g => g.agents.some(a => a.replace(/\/.*/, '') === AGENT))
  const chosen = ours.length ? ours : groups.filter(g => g.agents.includes('*'))
  return { rules: chosen.flatMap(g => g.rules), delay: Math.max(0, ...chosen.map(g => g.delay)) }
}

// Rule path -> RegExp ('*' any, '$' end), as in Google's parser.
function toRegex (p) {
  const end = p.endsWith('$')
  const body = (end ? p.slice(0, -1) : p).split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')
  return new RegExp('^' + body + (end ? '$' : ''))
}

// Longest matching rule wins, Allow wins a tie, no match = allowed.
function allowedBy (rules, pathAndQuery) {
  let best = null
  for (const r of rules) {
    if (!toRegex(r.path).test(pathAndQuery)) continue
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r
  }
  return !best || best.allow
}

async function rulesFor (origin, ua) {
  const hit = cache.get(origin)
  if (hit && hit.until > Date.now()) return hit.value
  let value = { rules: [], delay: 0 }
  let ttl = DAY
  try {
    const r = await fetch(origin + '/robots.txt', { headers: { 'User-Agent': ua }, signal: AbortSignal.timeout(10000) })
    if (r.ok) value = parse(await r.text())
    else if (r.status >= 500) ttl = 3600e3
  } catch { ttl = 3600e3 }
  cache.set(origin, { until: Date.now() + ttl, value })
  return value
}

// Before a site request: note if robots.txt disallows it, and wait out its Crawl-delay
// (requests to one site at least `delay` seconds apart, in this process).
const nextSlot = new Map() // origin -> time
async function before (url, ua) {
  const u = new URL(url)
  const { rules, delay } = await rulesFor(u.origin, ua)
  if (!allowedBy(rules, u.pathname + u.search)) disallowedHits.set(u.host, (disallowedHits.get(u.host) || 0) + 1)
  if (!delay) return
  const now = Date.now()
  const at = Math.max(now, nextSlot.get(u.origin) || 0)
  nextSlot.set(u.origin, at + delay * 1000)
  if (at > now) await new Promise(resolve => setTimeout(resolve, at - now))
}

// { host: number of requests robots.txt disallows } since start.
const report = () => Object.fromEntries(disallowedHits)

module.exports = { parse, allowedBy, before, report }
