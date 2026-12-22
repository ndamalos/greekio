// SPDX-License-Identifier: AGPL-3.0-or-later
// Last good answers for the nightly build, kept in .cache/streams.json: when a site or
// API fails for one night, yesterday's list and streams stand in, so a channel's shows
// don't vanish from the live site until the next build (Dec 2026: YouTube and ANT1 did).

// A channel's show list. `list` is tonight's, or null when listSeries failed. An empty
// answer counts as a failure too when an earlier night had shows.
// -> { list, kept }: kept = tonight's list failed and an earlier one stands in.
function showList (cache, key, list, keepDays, now = Date.now()) {
  if (list && list.length) {
    cache['list:' + key] = { t: now, list }
    return { list, kept: false }
  }
  const e = cache['list:' + key]
  if (e && now - e.t < keepDays * 864e5) return { list: e.list, kept: true }
  return { list: list || [], kept: false }
}

// An episode's cached streams, usable after a failed lookup; null when there are none.
function staleStreams (cache, id, keepDays, now = Date.now()) {
  const e = cache[id]
  return e && e.s && e.s.length && now - e.t < keepDays * 864e5 ? e.s : null
}

module.exports = { showList, staleStreams }
