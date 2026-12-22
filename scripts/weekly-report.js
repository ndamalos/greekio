// SPDX-License-Identifier: AGPL-3.0-or-later
// Weekly report: users, plays, broken channels, open AI PRs and expiring tokens, posted
// as a comment on one issue ("Greekio weekly report"), so GitHub emails it to the owner.
const config = require('../.github/greekio.json')
const { gh } = require('./github')

const REPO = process.env.REPO
const TOKEN = process.env.GITHUB_TOKEN
const TITLE = 'Greekio weekly report'
// Play keys come from public requests: show them as inline code, so they can't add
// links, images or @mentions to the comment.
const code = (s) => '`' + String(s).replace(/[`\n\r]/g, '').slice(0, 60) + '`'

// Our report issue among the search results: opened by the repo's owner or by this
// workflow (github-actions[bot]), never an outsider's look-alike. The newest one wins.
function pickIssue (items, owner) {
  const ours = [owner.toLowerCase(), 'github-actions[bot]']
  return items.filter(i => i.title === TITLE && i.user && ours.includes(i.user.login.toLowerCase()))
    .sort((a, b) => b.number - a.number)[0]
}

async function main () {
  const auth = 'Basic ' + Buffer.from('stats:' + process.env.STATS_PASSWORD).toString('base64')
  let s = null
  try {
    const r = await fetch(`${config.site}/stats.json`, { headers: { Authorization: auth }, signal: AbortSignal.timeout(30000) })
    if (r.ok) s = await r.json()
  } catch {}
  const week = (s && s.days || []).slice(0, 7)
  const prev = (s && s.days || []).slice(7, 14)
  const sum = (list, k) => list.reduce((n, d) => n + (d[k] || 0), 0)
  const avg = (list) => list.length ? Math.round(sum(list, 'users') / list.length) : 0
  const lines = [`## Week to ${new Date().toISOString().slice(0, 10)}`, '']
  if (s) {
    lines.push(`- **Users per day:** ${avg(week)} on average (the week before: ${avg(prev)}); busiest day ${Math.max(0, ...week.map(d => d.users))}`)
    lines.push(`- **Installs:** ${sum(week, 'installs')} · **Plays:** ${sum(week, 'plays')} · **Searches:** ${sum(week, 'searches')}`)
    if (s.topPlays && s.topPlays.length) lines.push(`- **Most played:** ${s.topPlays.slice(0, 5).map(p => `${code(p.k)} (${Number(p.n) || 0})`).join(', ')}`)
  } else lines.push('- Stats unavailable (could not read /stats.json).')

  const status = s && s.status
  if (status) {
    const bad = Object.entries(status.channels || {}).filter(([k, c]) => k !== 'imdb' && (c.errors.length >= 5 || (!c.shows && !c.live)))
    lines.push(`- **Last build:** ${status.built}, ${Object.values(status.channels).reduce((n, c) => n + c.shows, 0)} shows. ${bad.length ? 'Problems: ' + bad.map(([k, c]) => `${k} (${c.errors.length} errors)`).join(', ') : 'No channel problems.'}`)
  }
  const ai = (await gh('GET', `/repos/${REPO}/pulls?state=open&per_page=100`, TOKEN)).filter(p => p.labels.some(l => l.name === 'ai-fix'))
  lines.push(`- **AI fix PRs waiting for you:** ${ai.length}${ai.map(i => `\n  - [${i.title}](${i.html_url})`).join('')}`)
  for (const t of config.tokens) {
    const days = Math.round((new Date(t.expires) - Date.now()) / 864e5)
    if (days <= 21) lines.push(`- **Renew soon:** ${t.name} expires in ${days} days (${t.expires}): ${t.renew}`)
  }
  lines.push('', `[Full stats](${config.site}/stats) · [Status](${config.site}/status)`)

  const found = await gh('GET', `/search/issues?q=${encodeURIComponent(`repo:${REPO} is:issue in:title "${TITLE}"`)}`, TOKEN)
  let issue = pickIssue(found.items, REPO.split('/')[0])
  if (!issue) issue = await gh('POST', `/repos/${REPO}/issues`, TOKEN, { title: TITLE, body: 'A comment lands here every Monday with how Greekio is doing. Subscribe to this issue to get it by email.', assignees: [REPO.split('/')[0]] })
  if (issue.state === 'closed') await gh('PATCH', `/repos/${REPO}/issues/${issue.number}`, TOKEN, { state: 'open' })
  // GitHub's schedule can fire many hours late, after the Worker's backup cron already
  // started this week's report: then don't post a second one.
  if (process.env.GITHUB_EVENT_NAME === 'schedule') {
    const since = new Date(Date.now() - 3 * 864e5).toISOString()
    const recent = await gh('GET', `/repos/${REPO}/issues/${issue.number}/comments?since=${since}&per_page=100`, TOKEN)
    if (recent.some(c => c.user && c.user.type === 'Bot' && String(c.body).startsWith('## Week to'))) {
      console.log('A report was already posted in the last 3 days; skipping the late scheduled run.')
      return
    }
  }
  await gh('POST', `/repos/${REPO}/issues/${issue.number}/comments`, TOKEN, { body: lines.join('\n') })
  console.log(lines.join('\n'))
}

if (require.main === module) main().catch(e => { console.error(e); process.exit(1) })
module.exports = { pickIssue }
