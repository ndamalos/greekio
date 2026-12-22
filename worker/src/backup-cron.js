// SPDX-License-Identifier: AGPL-3.0-or-later
// Backup scheduler. GitHub's own `schedule:` trigger is best effort and skipped the nightly
// build on its first nights (Dec 2026), so the Worker's Cloudflare cron starts the
// workflows through workflow_dispatch when GitHub hasn't run them on time.
// Needs the GH_DISPATCH_TOKEN secret: a fine-grained token for ndamalos/greekio only, with
// Actions: Read and write. Without it this does nothing.

const REPO = 'ndamalos/greekio'
const API = `https://api.github.com/repos/${REPO}/actions/workflows`

// cron expression (wrangler.toml) -> workflow to check, how recent a run must be, inputs.
// The windows only cover tonight's (this Monday's) slot: GitHub's schedule here has fired
// 14-20 hours late, and a push or late run from the day before must not stand in for it
// (a 20-hour window let the 16:08 UTC push build of 14 Dec skip the night of 15 Dec).
const JOBS = {
  '17 2 * * *': { file: 'nightly.yml', withinHours: 3, inputs: { scheduled: 'true' } }, // since 23:17 UTC
  // Monday: Cloudflare's weekdays run 1 (Sunday) to 7, unlike GitHub's cron.
  '47 7 * * 2': { file: 'weekly-report.yml', withinHours: 12, inputs: {} } // since Sunday 19:47 UTC
}

function gh (env, path, init = {}) {
  return fetch(`${API}/${path}`, {
    ...init,
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${env.GH_DISPATCH_TOKEN}`,
      'user-agent': 'greekio-worker',
      'x-github-api-version': '2022-11-28',
      ...(init.body ? { 'content-type': 'application/json' } : {})
    }
  })
}

// Returns what it did, for the log and tests: 'no-token' | 'unknown-cron' | 'ran' | 'dispatched' | 'error <status>'
async function backupCron (cron, env, now = Date.now()) {
  if (!env.GH_DISPATCH_TOKEN) return 'no-token'
  const job = JOBS[cron]
  if (!job) return 'unknown-cron'
  // Any run counts (schedule, push, manual): the site was rebuilt recently enough.
  const r = await gh(env, `${job.file}/runs?per_page=1`)
  if (!r.ok) return `error ${r.status}`
  const last = (await r.json()).workflow_runs?.[0]
  if (last && now - Date.parse(last.created_at) < job.withinHours * 3600e3) return 'ran'
  const d = await gh(env, `${job.file}/dispatches`, { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: job.inputs }) })
  return d.ok ? 'dispatched' : `error ${d.status}`
}

export { backupCron, JOBS }
