// SPDX-License-Identifier: AGPL-3.0-or-later
// Privacy-friendly usage counts in D1 (schema in worker/schema.sql).
// Stremio sends no user id, so a "user" is SHA-256(day + IP + user agent + secret), cut
// to 16 hex characters and kept only with its day. The salt changes daily, so the same
// person can't be linked across days, and no IP is stored. A household on one Wi-Fi
// counts once; numbers run slightly low.

const today = () => new Date().toISOString().slice(0, 10)

async function visitorHash (req, secret) {
  const ip = req.headers.get('cf-connecting-ip') || ''
  const ua = req.headers.get('user-agent') || ''
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${today()}|${ip}|${ua}|${secret || ''}`))
  return [...new Uint8Array(buf)].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('')
}

// kind: 'install' | 'play' | 'search' | null (a plain visit); k: what (channel, query...)
async function record (env, req, kind, k) {
  if (!env.DB) return
  try {
    const day = today()
    const stmts = [env.DB.prepare('INSERT OR IGNORE INTO visitors (day, h) VALUES (?, ?)').bind(day, await visitorHash(req, env.STATS_PASSWORD))]
    if (kind) {
      stmts.push(env.DB.prepare('INSERT INTO events (day, kind, k, n) VALUES (?, ?, ?, 1) ON CONFLICT (day, kind, k) DO UPDATE SET n = n + 1')
        .bind(day, kind, String(k || '').slice(0, 60)))
    }
    await env.DB.batch(stmts)
  } catch (e) {
    console.log('stats:', e.message)
  }
}

async function summary (env, days = 14) {
  const since = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10)
  const q = (sql, ...b) => env.DB.prepare(sql).bind(...b).all().then(r => r.results)
  const [users, events, top, searches] = await Promise.all([
    q('SELECT day, COUNT(*) AS users FROM visitors WHERE day >= ? GROUP BY day ORDER BY day DESC', since),
    q('SELECT day, kind, SUM(n) AS n FROM events WHERE day >= ? GROUP BY day, kind', since),
    q("SELECT k, SUM(n) AS n FROM events WHERE kind = 'play' AND day >= ? GROUP BY k ORDER BY n DESC LIMIT 20", since),
    q("SELECT k, SUM(n) AS n FROM events WHERE kind = 'search' AND day >= ? GROUP BY k ORDER BY n DESC LIMIT 20", since)
  ])
  const byDay = {}
  for (const u of users) byDay[u.day] = { day: u.day, users: u.users, installs: 0, plays: 0, searches: 0 }
  for (const e of events) {
    const d = byDay[e.day] = byDay[e.day] || { day: e.day, users: 0, installs: 0, plays: 0, searches: 0 }
    if (e.kind === 'install') d.installs = e.n
    if (e.kind === 'play') d.plays = e.n
    if (e.kind === 'search') d.searches = e.n
  }
  return { since, days: Object.values(byDay).sort((a, b) => b.day.localeCompare(a.day)), topPlays: top, topSearches: searches }
}

const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

function page (s, status) {
  const rows = (list, cols) => list.map(r => `<tr>${cols.map(c => `<td>${esc(r[c])}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length}">none yet</td></tr>`
  const failing = status ? Object.entries(status.channels || {}).filter(([, c]) => c.errors.length || !c.shows && !c.live) : []
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Greekio stats</title>
<style>body{font-family:system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;background:#111;color:#eee}table{border-collapse:collapse;width:100%;margin:.5rem 0 1.5rem}td,th{text-align:left;padding:.3rem .5rem;border-bottom:1px solid #333}th{color:#aaa;font-weight:500}.muted{color:#999;font-size:.9rem}</style></head><body>
<h1>Greekio stats</h1>
<p class="muted">Last ${s.days.length ? s.days.length : 0} days with activity since ${esc(s.since)}. Users are counted per day (no tracking across days).${status ? ' Last build: ' + esc(status.built) + '.' : ''}</p>
<h2>Per day</h2><table><tr><th>Day</th><th>Users</th><th>Installs</th><th>Plays</th><th>Searches</th></tr>${rows(s.days, ['day', 'users', 'installs', 'plays', 'searches'])}</table>
<h2>Most played</h2><table><tr><th>What</th><th>Plays</th></tr>${rows(s.topPlays, ['k', 'n'])}</table>
<h2>Searches</h2><table><tr><th>Words</th><th>Times</th></tr>${rows(s.topSearches, ['k', 'n'])}</table>
<h2>Channels with problems in the last build</h2><table><tr><th>Channel</th><th>Shows</th><th>First error</th></tr>${failing.map(([k, c]) => `<tr><td>${esc(k)}</td><td>${c.shows}</td><td>${esc(c.errors[0] || '')}</td></tr>`).join('') || '<tr><td colspan="3">none</td></tr>'}</table>
</body></html>`
}

// HTTP Basic auth: any user name, the STATS_PASSWORD secret as password.
function authorised (req, env) {
  if (!env.STATS_PASSWORD) return false
  const h = req.headers.get('authorization') || ''
  const m = h.match(/^Basic\s+(.+)$/i)
  if (!m) return false
  let decoded
  try { decoded = atob(m[1]) } catch { return false }
  const pass = decoded.slice(decoded.indexOf(':') + 1)
  // constant-time-ish compare
  if (pass.length !== env.STATS_PASSWORD.length) return false
  let diff = 0
  for (let i = 0; i < pass.length; i++) diff |= pass.charCodeAt(i) ^ env.STATS_PASSWORD.charCodeAt(i)
  return diff === 0
}

async function cleanup (env) {
  if (!env.DB) return
  await env.DB.prepare("DELETE FROM visitors WHERE day < date('now', '-90 day')").run()
  await env.DB.prepare("DELETE FROM events WHERE day < date('now', '-400 day')").run()
}

export { record, summary, page, authorised, cleanup }
