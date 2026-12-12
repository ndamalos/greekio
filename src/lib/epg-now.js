// SPDX-License-Identifier: AGPL-3.0-or-later
// "What's on now" for the Live row: picks the current and next programme from the guide
// (data/epg.json, built by lib/epg.js) and writes them into a live tile's description.
// No dependencies, so the Worker uses it too.
//
// guide: { "<live id>": [[startMs, endMs, "title"], ...] } sorted by start.

const hhmm = (ms) => new Intl.DateTimeFormat('el-GR', { timeZone: 'Europe/Athens', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms))

function nowNext (list, now = Date.now()) {
  if (!Array.isArray(list)) return {}
  const i = list.findIndex(([s, e]) => s <= now && now < e)
  const cur = i >= 0 ? list[i] : null
  const next = list.find(([s]) => s > now) || null
  return { cur, next }
}

const TEXT = { en: { now: 'Now', next: 'Next' }, el: { now: 'Τώρα', next: 'Μετά' } }

// Lines for one channel, or '' when the guide has nothing for it right now.
function lines (list, lang = 'en', now = Date.now()) {
  const t = TEXT[lang] || TEXT.en
  const { cur, next } = nowNext(list, now)
  const out = []
  if (cur) out.push(`${t.now}: ${cur[2]} (${hhmm(cur[0])}–${hhmm(cur[1])})`)
  if (next) out.push(`${t.next}: ${next[2]} (${hhmm(next[0])})`)
  return out.join('\n')
}

// meta: a live tile. Returns a copy with "Now / Next" ahead of its description.
function withNow (meta, guide, lang, now = Date.now()) {
  const l = guide && lines(guide[meta.id], lang, now)
  return l ? { ...meta, description: [l, meta.description].filter(Boolean).join('\n') } : meta
}

module.exports = { nowNext, lines, withNow, hhmm }
