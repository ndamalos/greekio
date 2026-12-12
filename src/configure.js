// SPDX-License-Identifier: AGPL-3.0-or-later
// /configure: pick the optional extra channels and get the install URL.
// Plain HTML, no build step. Shows the https URL (for Nuvio, or to type on a TV box)
// and a stremio:// install button.
const { GROUPS, segmentFor } = require('./lib/extras')
const { baseUrl } = require('./lib/base')

const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

function configurePage (manifest, picked) {
  const base = baseUrl()
  const boxes = GROUPS.map(g => `
      <label><input type="checkbox" value="${g.key}"${picked.includes(g.key) ? ' checked' : ''}> ${esc(g.title)}</label>`).join('')
  return `<!DOCTYPE html>
<html lang="el"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(manifest.name)}: εγκατάσταση</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 34rem; margin: 2rem auto; padding: 0 1rem; background: #111; color: #eee; }
  label { display: block; margin: .6rem 0; font-size: 1.05rem; }
  input[type=checkbox] { transform: scale(1.3); margin-right: .5rem; }
  code { display: block; word-break: break-all; background: #222; padding: .7rem; border-radius: 6px; margin: .5rem 0; }
  a.btn, button { display: inline-block; margin: .3rem .4rem .3rem 0; padding: .6rem 1rem; border-radius: 6px; border: 0; background: #7b5cff; color: #fff; text-decoration: none; font-size: 1rem; cursor: pointer; }
  button.alt { background: #333; }
  .muted { color: #999; font-size: .9rem; }
</style></head><body>
  <h1>${esc(manifest.name)}</h1>
  <p>${esc(manifest.description)}</p>
  <h2>Επιπλέον κανάλια (προαιρετικά)</h2>
  <form id="f">${boxes}
  </form>
  <h2>Εγκατάσταση</h2>
  <code id="url"></code>
  <a class="btn" id="install" href="#">Εγκατάσταση στο Stremio</a>
  <button class="alt" id="copy" type="button">Αντιγραφή διεύθυνσης</button>
  <p class="muted">Στο Nuvio ή σε άλλη συσκευή, επικόλλησε τη διεύθυνση στην αναζήτηση πρόσθετων.</p>
<script>
  const base = ${JSON.stringify(base)}
  const order = ${JSON.stringify(GROUPS.map(g => g.key))}
  const f = document.getElementById('f')
  function update () {
    const picked = [...f.querySelectorAll('input:checked')].map(i => i.value)
    const seg = order.filter(k => picked.includes(k)).join('-')
    const url = base + (seg ? '/' + seg : '') + '/manifest.json'
    document.getElementById('url').textContent = url
    document.getElementById('install').href = url.replace(/^https?:/, 'stremio:')
  }
  f.addEventListener('change', update)
  document.getElementById('copy').onclick = () => navigator.clipboard.writeText(document.getElementById('url').textContent)
  update()
</script>
</body></html>`
}

module.exports = { configurePage, segmentFor }
