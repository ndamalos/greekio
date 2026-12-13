// SPDX-License-Identifier: AGPL-3.0-or-later
// /configure: pick the install options (lib/options.js) and get the install URL.
// Plain HTML, no build step, English or Greek (switch at the top). The page reads any
// options already in its own URL (/<options>/configure), so the same static file works
// for every install. Shows the https URL (for Nuvio, or to type on a TV box) and a
// stremio:// install button.
const { GROUPS } = require('./lib/extras')

const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

// Every text on the page, by language. data-t="key" elements get T[lang][key].
const T = {
  en: {
    title: 'Greekio: install',
    tagline: 'Greek TV in Stremio and Nuvio: live channels and the free episodes Greek broadcasters publish on their own websites.',
    rows: 'Rows on the Board',
    rowLive: 'Live channels',
    rowSeries: 'Series',
    rowRadio: 'Radio (Greek stations)',
    rowFilms: 'Films (ERTFLIX)',
    stations: 'Radio stations',
    stationsNote: 'Untick the stations you don\'t want. With none ticked, the Radio row is off.',
    selectAll: 'Select all',
    channels: 'Channels',
    channelsNote: 'Untick a channel to hide it from the rows. Hidden channels still show up in search. "Own row" gives a channel\'s series a row of their own.',
    colChannel: 'Channel',
    colShow: 'Show',
    colRow: 'Own row',
    extras: 'Extra live channels',
    install: 'Install',
    installBtn: 'Install in Stremio',
    copy: 'Copy address',
    copied: 'Copied',
    note: 'In Nuvio or on another device, paste the address into the add-on search. Most channels only play from Greece.',
    footer: 'Free and open source.'
  },
  el: {
    title: 'Greekio: εγκατάσταση',
    tagline: 'Ελληνική τηλεόραση στο Stremio και στο Nuvio: ζωντανά κανάλια και τα δωρεάν επεισόδια που ανεβάζουν τα κανάλια στις σελίδες τους.',
    rows: 'Γραμμές στην αρχική',
    rowLive: 'Ζωντανά κανάλια',
    rowSeries: 'Σειρές',
    rowRadio: 'Ραδιόφωνο (ελληνικοί σταθμοί)',
    rowFilms: 'Ταινίες (ERTFLIX)',
    stations: 'Ραδιοφωνικοί σταθμοί',
    stationsNote: 'Ξετίκαρε τους σταθμούς που δεν θέλεις. Χωρίς κανέναν σταθμό, η γραμμή Ραδιόφωνο κλείνει.',
    selectAll: 'Επιλογή όλων',
    channels: 'Κανάλια',
    channelsNote: 'Ξετίκαρε ένα κανάλι για να μη φαίνεται στις γραμμές της αρχικής. Θα το βρίσκεις ακόμα στην αναζήτηση. Το "Δική του γραμμή" δίνει στις σειρές ενός καναλιού δική τους γραμμή.',
    colChannel: 'Κανάλι',
    colShow: 'Εμφάνιση',
    colRow: 'Δική του γραμμή',
    extras: 'Επιπλέον ζωντανά κανάλια',
    install: 'Εγκατάσταση',
    installBtn: 'Εγκατάσταση στο Stremio',
    copy: 'Αντιγραφή διεύθυνσης',
    copied: 'Αντιγράφηκε',
    note: 'Στο Nuvio ή σε άλλη συσκευή, επικόλλησε τη διεύθυνση στην αναζήτηση πρόσθετων. Τα περισσότερα κανάλια παίζουν μόνο από την Ελλάδα.',
    footer: 'Δωρεάν και ανοιχτού κώδικα.'
  }
}

// chans: [{ key, name, series, main }] in row order (addon.channelList()). Channels made
// only of extra live feeds (Cyprus) are picked under "Extra live channels" instead.
// stations: [{ id, name, logo }] for the Radio row (id without "radio:"); all start
// ticked. The Radio row box follows them: none ticked = off, any ticked = on.
function configurePage (manifest, chans, stations = []) {
  const radio = stations.map(st => `
        <label class="station"><input type="checkbox" data-station="${esc(st.id)}" checked>${st.logo ? ` <img src="${esc(st.logo)}" alt="">` : ''} ${esc(st.name)}</label>`).join('')
  const rows = chans.filter(c => c.main).map(c => `
        <tr><td>${esc(c.name)}</td>
          <td><input type="checkbox" data-show="${esc(c.key)}" checked aria-label="${esc(c.name)}"></td>
          <td>${c.series ? `<input type="checkbox" data-row="${esc(c.key)}" aria-label="${esc(c.name)}">` : ''}</td></tr>`).join('')
  const groups = GROUPS.map(g => `
      <label><input type="checkbox" data-extra="${g.key}"> <span data-en="${esc(g.en)}" data-el="${esc(g.title)}">${esc(g.en)}</span>${g.warnEn ? `
        <small class="warn" data-en="${esc(g.warnEn)}" data-el="${esc(g.warnEl)}">${esc(g.warnEn)}</small>` : ''}</label>`).join('')
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(manifest.name)}: install</title>
<link rel="icon" href="/assets/greekio.png">
<style>
  :root { --bg: #101114; --card: #1a1c21; --line: #2a2d34; --fg: #eceef2; --muted: #9aa0ab; --accent: #7b5cff; }
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, Segoe UI, sans-serif; max-width: 40rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; background: var(--bg); color: var(--fg); line-height: 1.45; }
  header { display: flex; align-items: center; gap: .9rem; }
  header img { width: 56px; height: 56px; }
  header h1 { margin: 0; font-size: 1.7rem; flex: 1; }
  .lang { display: flex; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }
  .lang button { background: none; color: var(--muted); border: 0; padding: .4rem .7rem; font-size: .95rem; cursor: pointer; }
  .lang button[aria-pressed=true] { background: var(--accent); color: #fff; }
  .tagline { color: var(--muted); margin: .8rem 0 1.2rem; }
  section { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: .9rem 1.1rem; margin: 1rem 0; }
  h2 { font-size: 1.1rem; margin: 0 0 .5rem; }
  label { display: block; margin: .45rem 0; cursor: pointer; }
  .stations { display: grid; grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr)); gap: 0 .8rem; }
  label.station { display: flex; align-items: center; gap: .1rem; }
  label.station img { width: 28px; height: 28px; border-radius: 6px; margin-right: .35rem; }
  input[type=checkbox], input[type=radio] { transform: scale(1.25); margin-right: .55rem; accent-color: var(--accent); }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: .38rem .3rem; border-bottom: 1px solid var(--line); text-align: left; }
  th:not(:first-child), td:not(:first-child) { text-align: center; width: 7.5rem; }
  th { color: var(--muted); font-weight: 600; font-size: .9rem; }
  tr:last-child td { border-bottom: 0; }
  td input[type=checkbox] { margin: 0; }
  input:disabled { opacity: .35; }
  .muted { color: var(--muted); font-size: .9rem; }
  .warn { display: block; margin: .15rem 0 0 2rem; color: #f0b45b; font-size: .85rem; }
  code { display: block; word-break: break-all; background: #0b0c0e; padding: .7rem; border-radius: 8px; margin: .5rem 0 .7rem; }
  a.btn, button.btn { display: inline-block; margin: .2rem .4rem .2rem 0; padding: .65rem 1.1rem; border-radius: 8px; border: 0; background: var(--accent); color: #fff; text-decoration: none; font-size: 1rem; cursor: pointer; }
  button.alt { background: #33363e; }
  footer { margin-top: 1.5rem; text-align: center; }
  footer a { color: var(--muted); }
</style></head><body>
  <header>
    <img src="/assets/greekio.png" alt="">
    <h1>${esc(manifest.name)}</h1>
    <div class="lang" role="group" aria-label="Language">
      <button type="button" data-lang="en" aria-pressed="true">EN</button>
      <button type="button" data-lang="el" aria-pressed="false">ΕΛ</button>
    </div>
  </header>
  <p class="tagline" data-t="tagline"></p>
  <form id="f">
    <section>
      <h2 data-t="channels"></h2>
      <p class="muted" data-t="channelsNote"></p>
      <table>
        <thead><tr><th data-t="colChannel"></th><th data-t="colShow"></th><th data-t="colRow"></th></tr></thead>
        <tbody>${rows}
        </tbody>
      </table>
    </section>
    <section>
      <h2 data-t="extras"></h2>${groups}
    </section>
    ${radio ? `<section>
      <h2 data-t="stations"></h2>
      <p class="muted" data-t="stationsNote"></p>
      <label><input type="checkbox" id="allStations" checked> <span data-t="selectAll"></span></label>
      <div class="stations">${radio}
      </div>
    </section>` : ''}
    <section>
      <h2 data-t="rows"></h2>
      <label><input type="checkbox" id="live" checked> <span data-t="rowLive"></span></label>
      <label><input type="checkbox" id="series" checked> <span data-t="rowSeries"></span></label>
      <label><input type="checkbox" id="radio" checked> <span data-t="rowRadio"></span></label>
      <label><input type="checkbox" id="films" checked> <span data-t="rowFilms"></span></label>
    </section>
  </form>
  <section>
    <h2 data-t="install"></h2>
    <code id="url"></code>
    <a class="btn" id="install" href="#" data-t="installBtn"></a>
    <button class="btn alt" id="copy" type="button" data-t="copy"></button>
    <p class="muted" data-t="note"></p>
  </section>
  <footer class="muted"><span data-t="footer"></span> <a href="https://github.com/ndamalos/greekio">GitHub</a></footer>
<script>
  const T = ${JSON.stringify(T)}
  const EXTRAS = ${JSON.stringify(GROUPS.map(g => g.key))}
  const f = document.getElementById('f')
  const $$ = (sel) => [...document.querySelectorAll(sel)]
  let lang = 'en'

  // Same tokens as src/lib/options.js: extras, el, nolive, noseries, noradio, nofilms, x<ch>, r<ch>,
  // p<station>, n<station> ("radio" from older links is the default).
  function readUrl () {
    const seg = location.pathname.replace(/\\/configure\\/?$/, '').split('/').filter(Boolean).pop() || ''
    const left = []
    const picks = []
    let none = false
    for (const t of seg.split('-')) {
      const box = (sel) => { const b = f.querySelector(sel); if (b) b.checked = !b.checked }
      if (EXTRAS.includes(t)) box('[data-extra="' + t + '"]')
      else if (t === 'el') lang = 'el'
      else if (t === 'nolive') box('#live')
      else if (t === 'noseries') box('#series')
      else if (t === 'radio') { /* the default */ }
      else if (t === 'noradio') none = true
      else if (t === 'nofilms') box('#films')
      else if (/^x[a-z0-9]+$/.test(t)) box('[data-show="' + t.slice(1) + '"]')
      else if (/^r[a-z0-9]+$/.test(t)) box('[data-row="' + t.slice(1) + '"]')
      else if (/^p[a-z0-9]+$/.test(t)) picks.push(t.slice(1))
      else if (/^n[a-z0-9]+$/.test(t)) left.push(t.slice(1))
    }
    for (const b of $$('[data-station]')) {
      const id = b.dataset.station
      b.checked = !none && (picks.length ? picks.includes(id) : !left.includes(id))
    }
    syncRadio()
  }
  function segment () {
    const on = (sel) => $$(sel).filter(b => b.checked)
    const hide = $$('[data-show]').filter(b => !b.checked).map(b => b.dataset.show).sort()
    const radioOn = document.getElementById('radio').checked
    const all = $$('[data-station]')
    const picked = all.filter(b => b.checked).map(b => b.dataset.station)
    return [
      ...on('[data-extra]').map(b => b.dataset.extra),
      lang === 'el' && 'el',
      !document.getElementById('live').checked && 'nolive',
      !document.getElementById('series').checked && 'noseries',
      (!radioOn || picked.length === 0) && 'noradio',
      !document.getElementById('films').checked && 'nofilms',
      ...hide.map(k => 'x' + k),
      ...on('[data-row]').map(b => b.dataset.row).filter(k => !hide.includes(k)).sort().map(k => 'r' + k),
      // A subset: list whichever is shorter, the picked stations or the left-out ones.
      ...(radioOn && picked.length > 0 && picked.length < all.length
        ? (picked.length <= all.length - picked.length
            ? picked.sort().map(k => 'p' + k)
            : all.filter(b => !b.checked).map(b => b.dataset.station).sort().map(k => 'n' + k))
        : [])
    ].filter(Boolean).join('-')
  }
  function update () {
    const st = $$('[data-station]')
    const all = document.getElementById('allStations')
    if (all) { all.checked = st.length > 0 && st.every(b => b.checked); all.indeterminate = !all.checked && st.some(b => b.checked) }
    // Own rows don't depend on the combined Series row (noseries + rmegatv = just a MEGA row).
    for (const b of $$('[data-row]')) b.disabled = !f.querySelector('[data-show="' + b.dataset.row + '"]').checked
    const seg = segment()
    const url = location.origin + (seg ? '/' + seg : '') + '/manifest.json'
    document.getElementById('url').textContent = url
    document.getElementById('install').href = url.replace(/^https?:/, 'stremio:')
  }
  function setLang (l) {
    lang = l
    document.documentElement.lang = l
    document.title = T[l].title
    for (const el of $$('[data-t]')) el.textContent = T[l][el.dataset.t]
    for (const el of $$('[data-en]')) el.textContent = el.dataset[l]
    for (const b of $$('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === l))
    update()
  }
  // The Radio row box follows the stations: none ticked = off, any ticked = on; ticking
  // or unticking the row itself ticks or unticks every station.
  function syncRadio () {
    document.getElementById('radio').checked = $$('[data-station]').some(b => b.checked)
  }
  f.addEventListener('change', (e) => {
    const t = e.target
    if (t.id === 'allStations' || t.id === 'radio') for (const b of $$('[data-station]')) b.checked = t.checked
    if (t.dataset.station !== undefined || t.id === 'allStations') syncRadio()
    update()
  })
  for (const b of $$('[data-lang]')) b.onclick = () => setLang(b.dataset.lang)
  document.getElementById('copy').onclick = async (e) => {
    await navigator.clipboard.writeText(document.getElementById('url').textContent)
    e.target.textContent = T[lang].copied
    setTimeout(() => { e.target.textContent = T[lang].copy }, 1500)
  }
  readUrl()
  setLang(lang)
</script>
</body></html>`
}

module.exports = { configurePage, T }
