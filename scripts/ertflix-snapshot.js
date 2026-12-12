// SPDX-License-Identifier: AGPL-3.0-or-later
// npm run ertflix-snapshot: reads the ERTFLIX catalogue from its live API and writes
// data/ertflix-snapshot.json for the hosted build (see src/channels/ertflix.js).
//
// Run it on a computer in Greece (ERTFLIX refuses GitHub's US runners and Cloudflare),
// about once a month, then commit the file. It uses the same guest token as ertflix.gr
// (no account) and keeps only DRM-free videos. Takes a few minutes.
const fs = require('fs')
process.env.ERTFLIX_SOURCE = 'api'
const ertflix = require('../src/channels/ertflix')

;(async () => {
  const snap = await ertflix.takeSnapshot(msg => console.log(msg))
  const episodes = Object.keys(snap.urls).length
  if (!snap.series.length || episodes < 100) {
    console.error(`Only ${snap.series.length} series / ${episodes} episodes: not writing the snapshot (is this computer in Greece?)`)
    process.exit(1)
  }
  fs.writeFileSync(ertflix.SNAPSHOT_FILE, JSON.stringify(snap) + '\n')
  console.log(`Wrote ${ertflix.SNAPSHOT_FILE}: ${snap.series.length} series, ${episodes} episodes, ${snap.movies.length} films. Commit it.`)
})().catch(e => { console.error(e); process.exit(1) })
