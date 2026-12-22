// SPDX-License-Identifier: AGPL-3.0-or-later
// Tells viewers why a stream may not start: some broadcasters serve only viewers in
// Greece (or Cyprus). It only explains; Greekio never works around a block and doesn't
// suggest ways to. No dependencies: the Worker uses it.
//
// geo (data/geo.json, written by scripts/geo-probe.js each build):
//   { live: { "<live id>": "GR" | "CY" }, hosts: { "<stream host>": "GR" } }

const HELP = 'https://github.com/ndamalos/greekio#watching-from-outside-greece'

const TEXT = {
  en: {
    GR: 'May not play where you are: the broadcaster seems to limit it to viewers in Greece.',
    CY: 'May not play where you are: the broadcaster seems to limit it to viewers in Cyprus.',
    only: 'Only in Greece',
    ant1: 'ANT1 gives its episodes only to viewers in Greece, so there is nothing to play where you are.'
  },
  el: {
    GR: 'Ίσως δεν παίζει εκεί που βρίσκεστε: το κανάλι φαίνεται να το δίνει μόνο σε θεατές στην Ελλάδα.',
    CY: 'Ίσως δεν παίζει εκεί που βρίσκεστε: το κανάλι φαίνεται να το δίνει μόνο σε θεατές στην Κύπρο.',
    only: 'Μόνο στην Ελλάδα',
    ant1: 'Ο ΑΝΤ1 δίνει τα επεισόδιά του μόνο σε θεατές στην Ελλάδα, οπότε δεν υπάρχει κάτι να παίξει εκεί που βρίσκεστε.'
  }
}
const text = (lang) => TEXT[lang] || TEXT.en

// Cloudflare gives XX when it doesn't know the country and T1 for Tor: say nothing then.
const known = (country) => /^[A-Z]{2}$/.test(country || '') && country !== 'XX'
const outside = (home, country) => !!home && known(country) && country !== home

function hostOf (url) { try { return new URL(url).host } catch { return '' } }

// A live tile with the reason ahead of its description, for viewers it probably won't play for.
function noteMeta (meta, geo, country, lang) {
  const home = geo && geo.live && geo.live[meta.id]
  return outside(home, country) ? { ...meta, description: [text(lang)[home], meta.description].filter(Boolean).join('\n') } : meta
}

// The same for streams: a live feed by its id, an episode or film by its stream's host.
function noteStreams (streams, id, geo, country, lang) {
  if (!geo) return streams
  return streams.map(s => {
    const home = (geo.live && geo.live[id]) || (geo.hosts && geo.hosts[hostOf(s.url)])
    return outside(home, country) ? { ...s, description: [s.description, text(lang)[home]].filter(Boolean).join('\n') } : s
  })
}

// ANT1 episodes aren't even looked up abroad. Stremio would just say it found no streams,
// so this entry gives the reason; opening it leads to the README's explanation.
// Not a stream: isNotice() keeps it out of the play counts.
const ant1Notice = (lang) => ({ name: `Greekio · ANT1\n${text(lang).only}`, description: text(lang).ant1, externalUrl: HELP })
const isNotice = (s) => !!s && s.externalUrl === HELP

module.exports = { HELP, outside, hostOf, noteMeta, noteStreams, ant1Notice, isNotice }
