// SPDX-License-Identifier: AGPL-3.0-or-later
// Builds the TV guide behind "What's on now" (lib/epg-now.js) from two public sources:
// - Digea's programme guide (digea.gr, the private channels' terrestrial network):
//   POST /el/api/epg/get-events with action=get_events&date=YYYY-MM-DD gives every
//   channel's events of that day as one JSON array (~2.6 MB), Athens local time,
//   titles prefixed with the age rating ("[K12] ...").
// - ERT's own programme pages (ert.gr/tv/program/<slug>/?dt=YYYY-MM-DD) for ERT's
//   channels and Βουλή: <article id="broadcast_..." data-start-time data-end-time> with
//   the title in strong.section-title.
// MEGA News, MAK's own feed details, Cyprus and the radio have no guide here.
// Result: { "<live id>": [[startMs, endMs, title], ...] }, today and tomorrow (Athens).
const { siteFetch, getHtml } = require('./http')

// Digea channel ids -> our live ids (checked against the day's programme, Dec 2026).
// MEGA is 3600, but the Live row has MEGA News, not MEGA, so it is left out.
const DIGEA = { 3100: 'alpha:live', 3200: 'skai:live', 3300: 'ant1:live', 3400: 'open:live', 3500: 'star:live', 3700: 'mak:live', 5000: 'action24:live' }
// ert.gr programme slugs -> our live ids. ERT World is "ERT Cosmos" there now.
const ERT = { ert1: 'ert:ert1', ert2: 'ert:ert2', ert3: 'ert:ert3', ertnews: 'ert:ertnews', 'ert-cosmos': 'ert:ertworld', 'ert-sports-1': 'ert:ertsports1', 'ert-sports-2': 'ert:ertsports2', 'ert-sports-3': 'ert:ertsports3', 'vouli-tv': 'vouli:live' }

// "2026-12-12 07:00:00+0200" or ("2026-12-12 07:00:00", offset hours) -> ms
const toMs = (s, offsetHours) => {
  if (offsetHours !== undefined) s = `${s}+${String(offsetHours).padStart(2, '0')}00`
  const m = String(s).match(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)([+-]\d\d)(\d\d)$/)
  return m ? Date.parse(`${m[1]}T${m[2]}${m[3]}:${m[4]}`) : NaN
}
const tidy = (t) => String(t || '').replace(/^\s*\[[^\]]*\]\s*/, '').replace(/\s+/g, ' ').trim()

// Athens calendar date (YYYY-MM-DD) for a time.
const athensDate = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Athens' }).format(new Date(ms))

function parseDigea (events) {
  const out = {}
  for (const ev of Array.isArray(events) ? events : []) {
    const id = DIGEA[ev.channel_id]
    if (!id) continue
    const off = Number(ev.utc_offset) || 2
    const s = toMs(ev.actual_time, off)
    const e = toMs(ev.end_time, off)
    if (!(s < e)) continue
    ;(out[id] = out[id] || []).push([s, e, tidy(ev.title)])
  }
  return out
}

function parseErt ($) {
  const out = []
  $('article[id^="broadcast_"]').each((_, a) => {
    const s = toMs($(a).attr('data-start-time'))
    const e = toMs($(a).attr('data-end-time'))
    const title = tidy($(a).find('strong.section-title').first().text())
    if (s < e && title) out.push([s, e, title])
  })
  return out
}

async function digea (date) {
  const r = await siteFetch('https://www.digea.gr/el/api/epg/get-events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: `action=get_events&date=${date}`,
    signal: AbortSignal.timeout(60000)
  })
  if (!r.ok) throw new Error(`digea ${r.status}`)
  return parseDigea(await r.json())
}

async function ert (slug, date) {
  const $ = await getHtml(`https://www.ert.gr/tv/program/${slug}/?dt=${date}`)
  return $ ? parseErt($) : []
}

// Merges per-channel lists: sorted, duplicates (same start) dropped.
function merge (into, part) {
  for (const [id, list] of Object.entries(part)) {
    const seen = new Set((into[id] || []).map(x => x[0]))
    into[id] = [...(into[id] || []), ...list.filter(x => !seen.has(x[0]) && seen.add(x[0]))].sort((a, b) => a[0] - b[0])
  }
  return into
}

// The guide for today and tomorrow. errors: list to push problems into.
async function build (now = Date.now(), errors = []) {
  const days = [athensDate(now), athensDate(now + 864e5)]
  const guide = {}
  for (const d of days) {
    try { merge(guide, await digea(d)) } catch (e) { errors.push(`digea ${d}: ${e.message}`) }
    for (const [slug, id] of Object.entries(ERT)) {
      try { merge(guide, { [id]: await ert(slug, d) }) } catch (e) { errors.push(`ert ${slug} ${d}: ${e.message}`) }
    }
  }
  // Keep from 6 hours ago on (the build runs once a night, the Worker serves it all day).
  for (const id of Object.keys(guide)) {
    guide[id] = guide[id].filter(x => x[1] > now - 6 * 3600e3)
    if (!guide[id].length) delete guide[id]
  }
  return guide
}

module.exports = { build, parseDigea, parseErt, toMs, tidy, athensDate, DIGEA, ERT }
