// Quick live check of every channel against its website: npm run check
const { channels, liveItems } = require('./channels')
const { UA } = require('./lib/http')
const availability = require('./lib/availability')

// Follows an HLS playlist down to one media segment. Returns 'OK ...' or the problem.
async function probeHls (url) {
  try {
    let u = url
    for (let hop = 0; hop < 3; hop++) {
      // 30 s: a remuxed feed's first playlist appears only after its first segment.
      const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) })
      if (!r.ok) return `HTTP ${r.status}`
      const text = await r.text()
      if (!text.includes('#EXTM3U')) return 'not an m3u8 playlist'
      const lines = text.split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#'))
      const next = new URL(lines[lines.length - 1], r.url).toString()
      if (text.includes('#EXT-X-STREAM-INF')) { u = next; continue }
      // Only the first KB of the segment: enough to prove it is served.
      const seg = await fetch(next, { headers: { 'User-Agent': UA, Range: 'bytes=0-1023' }, signal: AbortSignal.timeout(15000) })
      await seg.arrayBuffer()
      return seg.ok ? 'OK' : `segment HTTP ${seg.status}`
    }
    return 'too many playlist levels'
  } catch (e) {
    return 'ERR ' + ((e.cause && e.cause.code) || e.message)
  }
}

;(async () => {
  console.log('=== Live row ===')
  const items = liveItems()
  const results = []
  for (const m of items) results.push(await (async () => {
    const c = channels.find(ch => m.id.startsWith(ch.key + ':'))
    const [s] = await c.getStreams(m.id)
    if (!s) return `${m.name.padEnd(12)} no stream`
    if (s.externalUrl) return `${m.name.padEnd(12)} opens browser: ${s.externalUrl}`
    return `${m.name.padEnd(12)} ${await probeHls(s.url)}  ${s.url}`
  })())
  console.log(results.join('\n'))

  for (const c of channels.filter(ch => ch.listSeries)) {
    console.log(`\n=== ${c.name} (${c.key}) series ===`)
    const series = await c.listSeries()
    console.log(`series row: ${series.length} shows`, series.slice(0, 5).map(s => s.name))
    const meta = await c.getMeta(series[0].id)
    console.log(`${meta.name}: ${meta.videos.length} episodes`)
    const last = meta.videos[meta.videos.length - 1]
    const [s] = await c.getStreams(last.id)
    console.log('latest:', last.title, '→', s ? `${await probeHls(s.url)} ${s.url}` : 'no stream')
    console.log('search series "νησι":', (await c.searchSeries('νησι')).map(x => x.name))
    console.log('search movies "χριστουγ":', (await c.searchMovies('χριστουγ')).map(x => x.name))
  }

  // Availability index, as last saved by the running server (data/availability.json).
  const a = availability.stats()
  console.log('\n=== Availability index ===')
  console.log(`shows: ${a.shows.checked}/${a.shows.total} fully checked, ${a.shows.hidden} hidden (no playable episode)`)
  console.log(`episodes: ${a.episodes.playable}/${a.episodes.checked} checked are playable (${a.episodes.checked - a.episodes.playable} hidden)`)
  console.log(`live: ${a.live.total - a.live.down}/${a.live.total} up${a.downLive.length ? ' · down: ' + a.downLive.join(', ') : ''}`)
  if (a.hiddenShows.length) console.log('hidden shows:\n  ' + a.hiddenShows.join('\n  '))
})().catch(e => { console.error(e); process.exit(1) })
