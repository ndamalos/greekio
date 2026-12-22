// SPDX-License-Identifier: AGPL-3.0-or-later
// Which streams refuse viewers outside Greece. The nightly build runs on GitHub's
// runners in the US, so asking each stream once from there shows what a viewer abroad
// gets. Writes the data for src/lib/geo.js.
const { uaFetch } = require('../src/lib/http')
const { hostOf } = require('../src/lib/geo')

// Clear refusals only. 404, 5xx and timeouts usually mean the feed is off or slow.
const REFUSED = [401, 403, 410, 451]
const SAMPLES = 4 // on-demand streams asked per host

// true = refused, false = plays, null = can't tell. Follows a playlist down to its
// first segment, since some hosts hand out the playlist and refuse what it lists.
async function refused (url, { fetch = uaFetch, depth = 2 } = {}) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 15e3)
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { Range: 'bytes=0-65535' } })
    if (REFUSED.includes(r.status)) return true
    if (!r.ok) return null
    if (!/\.m3u8(\?|$)/i.test(url) || !depth) return false
    const first = (await r.text()).split(/\r?\n/).map(l => l.trim()).find(l => l && !l.startsWith('#'))
    return first ? await refused(new URL(first, r.url || url).toString(), { fetch, depth: depth - 1 }) : null
  } catch { return null } finally {
    clearTimeout(timer)
    ctrl.abort() // radio and MP4 bodies don't end by themselves
  }
}

// Up to n items spread evenly over the list.
const spread = (list, n) => list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.floor(i * list.length / n)])

// live: [{ meta, group, streams }]; vod: every on-demand stream URL.
async function probe (live, vod, opts) {
  const geo = { live: {}, hosts: {} }
  await Promise.all(live.map(async (f) => {
    const url = f.streams && f.streams[0] && f.streams[0].url
    if (url && await refused(url, opts)) geo.live[f.meta.id] = f.group === 'cyprus' ? 'CY' : 'GR'
  }))
  const byHost = new Map()
  for (const url of new Set(vod)) {
    const host = hostOf(url)
    if (!host) continue
    if (!byHost.has(host)) byHost.set(host, [])
    byHost.get(host).push(url)
  }
  await Promise.all([...byHost].map(async ([host, urls]) => {
    const answers = []
    for (const url of spread(urls, SAMPLES)) answers.push(await refused(url, opts))
    const no = answers.filter(a => a === true).length
    if (no && no >= answers.filter(a => a === false).length) geo.hosts[host] = 'GR'
  }))
  return geo
}

module.exports = { refused, probe }
