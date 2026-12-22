// SPDX-License-Identifier: AGPL-3.0-or-later
// The Worker against a fake dist/ (no network, no Cloudflare): npm test
import test from 'node:test'
import assert from 'node:assert'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import worker from '../worker/src/index.js'
import shardMod from '../worker/src/shard.js'
import staticAnswers from '../scripts/static-answers.js'
const { shardOf } = shardMod

const files = {
  '/data/manifest.json': { id: 'com.ndamalos.greekio', name: 'Greekio', catalogs: [], behaviorHints: { configurable: true } },
  '/data/live.json': [
    { meta: { id: 'ert:ert1', type: 'tv', name: 'ΕΡΤ1' }, group: null, streams: [{ url: 'https://example/ert1.m3u8' }] },
    { meta: { id: 'ert:kids', type: 'tv', name: 'ERT Kids' }, group: 'kids', streams: [{ url: 'https://example/kids.m3u8' }] },
    { meta: { id: 'ant1:live', type: 'tv', name: 'ANT1' }, group: null, streams: [{ url: 'https://example/ant1.m3u8' }] },
    { meta: { id: 'radio:hit889', type: 'tv', name: 'Hit 88.9' }, group: 'radio', streams: [{ url: 'https://example/hit' }] }
  ],
  '/data/channels.json': [{ key: 'ert', name: 'ERT', series: false, live: true }, { key: 'megatv', name: 'MEGA', series: true, live: true }, { key: 'alpha', name: 'Alpha', series: true, live: true }],
  '/data/catalog/gr-shows.json': { metas: [{ id: 'tt1', name: 'Το Νησί' }, { id: 'alpha:series:x', name: 'Άλλο' }], channels: ['megatv', 'alpha'] },
  [`/data/streams/${shardOf('megatv:1:s:2')}.json`]: { 'megatv:1:s:2': [{ name: 'Greekio · MEGA · 1080p', url: 'https://example/1080.m3u8' }, { name: 'Greekio · MEGA · Auto', url: 'https://example/master.m3u8' }] },
  [`/data/meta/${shardOf('alpha:series:x')}.json`]: { 'alpha:series:x': { id: 'alpha:series:x', name: 'Άλλο', videos: [] } },
  [`/data/streams/${shardOf('alpha:series:x:1')}.json`]: { 'alpha:series:x:1': [{ url: 'https://example/ep1.mp4' }] },
  [`/data/streams/${shardOf('ant1:show:y:abc')}.json`]: { 'ant1:show:y:abc': { resolve: 'ant1' } },
  '/data/catalog/gr-movies.json': { metas: [{ id: 'ertflix:movie:M1', type: 'movie', name: 'Φτηνά Τσιγάρα' }, { id: 'ertflix:movie:M2', type: 'movie', name: 'Άλλη ταινία' }], channels: ['ertflix', 'ertflix'] },
  [`/data/meta/${shardOf('ertflix:movie:M1')}.json`]: { 'ertflix:movie:M1': { id: 'ertflix:movie:M1', type: 'movie', name: 'Φτηνά Τσιγάρα' } },
  [`/data/streams/${shardOf('ertflix:movie:M2')}.json`]: { 'ertflix:movie:M2': [{ name: 'Greekio · ERTFLIX · Auto', url: 'https://films.example/film.m3u8' }] },
  '/data/tt/tt1.json': { '1:2': [{ url: 'https://example/tt.m3u8' }], '1:3': [{ resolve: 'ant1', id: 'ant1:show:y:abc' }, { url: 'https://example/tt3.m3u8' }] },
  '/data/geo.json': { live: { 'ert:ert1': 'GR', 'ert:kids': 'CY' }, hosts: { 'films.example': 'GR' } }
}
const env = {
  ASSETS: { fetch: async (req) => { const p = new URL(req.url).pathname; return p in files ? new Response(JSON.stringify(files[p])) : new Response('nf', { status: 404 }) } }
}
const ctx = { waitUntil () {} }
const get = async (path, cf) => {
  const req = new Request('https://greekio.test' + path)
  if (cf) Object.defineProperty(req, 'cf', { value: cf })
  const r = await worker.fetch(req, env, ctx)
  assert.strictEqual(r.headers.get('access-control-allow-origin'), '*')
  return r.json()
}

test('manifest, with and without extras', async () => {
  assert.strictEqual((await get('/manifest.json')).behaviorHints.configurable, true)
  assert.strictEqual((await get('/kids/manifest.json')).behaviorHints.configurable, false)
})

test('live row follows the picked extras', async () => {
  assert.deepStrictEqual((await get('/catalog/tv/gr-live.json')).metas.map(m => m.id), ['ert:ert1', 'ant1:live'])
  assert.deepStrictEqual((await get('/kids/catalog/tv/gr-live.json')).metas.map(m => m.id), ['ert:ert1', 'ert:kids', 'ant1:live'])
  assert.deepStrictEqual((await get('/catalog/tv/gr-radio.json')).metas.map(m => m.id), ['radio:hit889'])
  assert.deepStrictEqual((await get('/stream/tv/radio:hit889.json')).streams.map(s => s.url), ['https://example/hit'])
})

test('series row and accent-free search', async () => {
  assert.strictEqual((await get('/catalog/series/gr-shows.json')).metas.length, 2)
  const r = await get('/catalog/series/gr-shows/search=' + encodeURIComponent('νησι') + '.json')
  assert.deepStrictEqual(r.metas.map(m => m.id), ['tt1'])
})

test('films row, film search, meta and stream', async () => {
  assert.deepStrictEqual((await get('/catalog/movie/gr-movies.json')).metas.map(m => m.id), ['ertflix:movie:M1', 'ertflix:movie:M2'])
  const r = await get('/catalog/movie/gr-movies/search=' + encodeURIComponent('τσιγαρα') + '.json')
  assert.deepStrictEqual(r.metas.map(m => m.id), ['ertflix:movie:M1'])
  assert.deepStrictEqual((await get('/nofilms/catalog/movie/gr-movies.json')).metas, [], 'nofilms: no row')
  assert.strictEqual((await get('/nofilms/catalog/movie/gr-movies/search=' + encodeURIComponent('ταινια') + '.json')).metas.length, 1, 'nofilms: still searchable')
  assert.deepStrictEqual((await get('/xertflix/catalog/movie/gr-movies.json')).metas, [], 'hidden channel: no films in the row')
  assert.strictEqual((await get('/meta/movie/ertflix%3Amovie%3AM1.json')).meta.name, 'Φτηνά Τσιγάρα')
  assert.strictEqual((await get('/stream/movie/ertflix%3Amovie%3AM2.json')).streams[0].url, 'https://films.example/film.m3u8')
})

test('meta, episode and IMDb streams', async () => {
  assert.strictEqual((await get('/meta/series/alpha%3Aseries%3Ax.json')).meta.name, 'Άλλο')
  assert.strictEqual((await get('/stream/series/alpha%3Aseries%3Ax%3A1.json')).streams[0].url, 'https://example/ep1.mp4')
  assert.strictEqual((await get('/stream/series/tt1%3A1%3A2.json')).streams[0].url, 'https://example/tt.m3u8')
  assert.strictEqual((await get('/stream/tv/ert%3Aert1.json')).streams.length, 1)
})

test('ANT1 on demand is not looked up for viewers outside Greece', async () => {
  const r = await get('/stream/series/ant1%3Ashow%3Ay%3Aabc.json', { country: 'US' })
  assert.strictEqual(r.streams.length, 1)
  assert.match(r.streams[0].description, /only to viewers in Greece/)
  assert.ok(r.streams[0].externalUrl && !r.streams[0].url, 'a notice, not a stream')
  assert.match((await get('/el/stream/series/ant1%3Ashow%3Ay%3Aabc.json', { country: 'US' })).streams[0].description, /μόνο σε θεατές στην Ελλάδα/)
  const tt = await get('/stream/series/tt1%3A1%3A3.json', { country: 'DE' })
  assert.deepStrictEqual(tt.streams.map(s => !!s.url), [true, false], 'our other stream first, then the notice')
  assert.deepStrictEqual((await get('/stream/series/ant1%3Ashow%3Ay%3Aabc.json')).streams, [], 'country unknown: no notice')
})

test('viewers abroad are told when a broadcaster limits a stream to Greece or Cyprus', async () => {
  const note = /limit it to viewers in Greece/
  const live = async (cf) => (await get('/stream/tv/ert%3Aert1.json', cf)).streams[0]
  assert.match((await live({ country: 'DE' })).description, note)
  assert.strictEqual((await live({ country: 'DE' })).url, 'https://example/ert1.m3u8', 'the stream itself is unchanged')
  for (const cf of [{ country: 'GR' }, { country: 'XX' }, { country: 'T1' }, undefined]) assert.doesNotMatch((await live(cf)).description || '', note)
  const row = (await get('/catalog/tv/gr-live.json', { country: 'DE' })).metas
  assert.match(row[0].description, note)
  assert.doesNotMatch(row[1].description || '', note, 'ANT1 live was not refused')
  assert.match((await get('/meta/tv/ert%3Aert1.json', { country: 'DE' })).meta.description, note)
  assert.match((await get('/stream/movie/ertflix%3Amovie%3AM2.json', { country: 'DE' })).streams[0].description, note, 'on demand, by host')
  assert.doesNotMatch((await get('/stream/series/alpha%3Aseries%3Ax%3A1.json', { country: 'DE' })).streams[0].description || '', note)
  assert.match((await get('/stream/tv/ert%3Akids.json', { country: 'GR' })).streams[0].description, /viewers in Cyprus/)
  assert.doesNotMatch((await get('/stream/tv/ert%3Akids.json', { country: 'CY' })).streams[0].description || '', /Cyprus/)
})

test('geo probe: only clear refusals count, playlists are followed to a segment', async () => {
  const { probe } = (await import('../scripts/geo-probe.js')).default
  const answers = {
    'https://a/open.m3u8': [200, '#EXTM3U\nv.m3u8'],
    'https://a/v.m3u8': [200, '#EXTM3U\nseg.ts'],
    'https://a/seg.ts': [200, ''],
    'https://b/master.m3u8': [200, '#EXTM3U\nv.m3u8'],
    'https://b/v.m3u8': [403, ''],
    'https://c/rik.m3u8': [451, ''],
    'https://d/off.m3u8': [404, ''],
    'https://vod/1.mp4': [403, ''],
    'https://vod/2.mp4': [403, ''],
    'https://vod/3.mp4': [200, ''],
    'https://free/1.mp4': [200, '']
  }
  const fetch = async (url) => { const [status, body] = answers[url]; return new Response(body, { status }) }
  const feed = (id, url, group = null) => ({ meta: { id }, group, streams: [{ url }] })
  const geo = await probe([feed('open', 'https://a/open.m3u8'), feed('blocked', 'https://b/master.m3u8'), feed('rik', 'https://c/rik.m3u8', 'cyprus'), feed('off', 'https://d/off.m3u8')],
    ['https://vod/1.mp4', 'https://vod/2.mp4', 'https://vod/3.mp4', 'https://free/1.mp4'], { fetch })
  assert.deepStrictEqual(geo, { live: { blocked: 'GR', rik: 'CY' }, hosts: { vod: 'GR' } })
})

test('stats: a play counts only when there is a stream, the visitor always', async () => {
  const lookup = async (path, cf) => {
    const rows = []
    const waits = []
    const DB = {
      prepare: (sql) => ({ bind: (...args) => ({ table: sql.match(/INTO (\w+)/)[1], args }) }),
      batch: async (stmts) => { rows.push(...stmts) }
    }
    const req = new Request('https://greekio.test' + path)
    if (cf) Object.defineProperty(req, 'cf', { value: cf })
    await worker.fetch(req, { ...env, DB }, { waitUntil: (p) => waits.push(p) })
    await Promise.all(waits)
    return { visitors: rows.filter(r => r.table === 'visitors').length, plays: rows.filter(r => r.table === 'events').map(r => r.args.slice(1).join(' ')) }
  }
  assert.deepStrictEqual(await lookup('/stream/series/tt1%3A1%3A2.json'), { visitors: 1, plays: ['play imdb'] })
  assert.deepStrictEqual(await lookup('/stream/tv/ert%3Aert1.json'), { visitors: 1, plays: ['play ert:ert1'] })
  assert.deepStrictEqual(await lookup('/stream/series/alpha%3Aseries%3Ax%3A1.json'), { visitors: 1, plays: ['play alpha'] })
  const nothing = { visitors: 1, plays: [] }
  assert.deepStrictEqual(await lookup('/stream/series/tt1%3A9%3A9.json'), nothing, 'episode we do not have')
  assert.deepStrictEqual(await lookup('/stream/movie/tt999.json'), nothing, 'title we do not have')
  assert.deepStrictEqual(await lookup('/stream/tv/ert%3Anope.json'), nothing, 'unknown live channel')
  assert.deepStrictEqual(await lookup('/stream/series/ant1%3Ashow%3Ay%3Aabc.json', { country: 'US' }), nothing, 'ANT1 outside Greece')
})

test('install options: rows per channel, hidden channels, search, quality', async () => {
  const m = await get('/el-xalpha-rmegatv/manifest.json')
  assert.deepStrictEqual(m.catalogs.map(c => c.id), ['gr-live', 'gr-radio', 'gr-shows-megatv', 'gr-search', 'gr-movies'])
  assert.strictEqual(m.catalogs[2].name, 'Greekio MEGA Σειρές')
  assert.deepStrictEqual((await get('/el-xalpha-rmegatv/catalog/series/gr-shows-megatv.json')).metas.map(x => x.id), ['tt1'])
  const s = await get('/xmegatv/catalog/series/gr-search/search=' + encodeURIComponent('νησι') + '.json')
  assert.deepStrictEqual(s.metas.map(x => x.id), ['tt1'], 'hidden channels are still found by search')
  assert.deepStrictEqual((await get('/xmegatv/catalog/series/gr-shows.json')).metas.map(x => x.id), ['alpha:series:x'])
  assert.strictEqual((await get('/stream/series/megatv%3A1%3As%3A2.json')).streams.length, 1, 'cached 1080p choice dropped')
  assert.strictEqual((await get('/q1080/stream/series/megatv%3A1%3As%3A2.json')).streams.length, 1, 'old q1080 links still work, one Auto stream')
})

test('backup cron: starts the nightly build only when GitHub skipped it', async () => {
  const { backupCron } = await import('../worker/src/backup-cron.js')
  const now = Date.parse('2026-12-14T02:17:00Z')
  const calls = []
  const realFetch = globalThis.fetch
  let lastRun = '2026-12-13T01:30:00Z'
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', body: init.body, auth: init.headers.authorization })
    if (url.endsWith('/dispatches')) return new Response(null, { status: 204 })
    return new Response(JSON.stringify({ workflow_runs: [{ created_at: lastRun }] }))
  }
  try {
    assert.strictEqual(await backupCron('17 2 * * *', {}, now), 'no-token')
    assert.strictEqual(calls.length, 0)
    const env = { GH_DISPATCH_TOKEN: 't' }
    assert.strictEqual(await backupCron('0 0 * * *', env, now), 'unknown-cron')
    assert.strictEqual(await backupCron('17 2 * * *', env, now), 'dispatched')
    const d = calls.find(c => c.method === 'POST')
    assert.match(d.url, /nightly\.yml\/dispatches$/)
    assert.deepStrictEqual(JSON.parse(d.body), { ref: 'main', inputs: { scheduled: 'true' } })
    assert.strictEqual(d.auth, 'Bearer t')
    calls.length = 0
    lastRun = '2026-12-14T01:40:00Z'
    assert.strictEqual(await backupCron('17 2 * * *', env, now), 'ran')
    assert.ok(calls.every(c => c.method === 'GET'))
    // A build from the previous afternoon doesn't count for tonight (15 Dec 2026 bug).
    lastRun = '2026-12-13T16:08:30Z'
    assert.strictEqual(await backupCron('17 2 * * *', env, now), 'dispatched')
  } finally {
    globalThis.fetch = realFetch
  }
})

test('static answers are the Worker\'s own, and wrangler.toml lets them skip it', async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'greekio-dist-'))
  try {
    for (const [f, v] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true })
      fs.writeFileSync(path.join(out, f), JSON.stringify(v))
    }
    const metas = [{ id: 'alpha:series:x', type: 'series' }, { id: 'ertflix:movie:M1', type: 'movie' }]
    const r = await staticAnswers.writeStaticAnswers(out, [...metas, { id: 'alpha:series:gone', type: 'series' }, { id: 'a/b', type: 'series' }])
    assert.strictEqual(r.files, 5)
    assert.strictEqual(r.failed.length, 2)
    const paths = [...staticAnswers.ROWS, ...metas.map(m => `/meta/${m.type}/${m.id}.json`)]
    for (const p of paths) assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(out, p), 'utf8')), await get(p))
    assert.match(fs.readFileSync(path.join(out, '_headers'), 'utf8'), /Access-Control-Allow-Origin: \*/)

    const toml = fs.readFileSync(new URL('../worker/wrangler.toml', import.meta.url), 'utf8')
    const rules = [...toml.match(/run_worker_first = \[([^]*?)\n\]/)[1].matchAll(/^\s*"!([^"]+)"/gm)].map(m => m[1])
    const skips = (p) => rules.some(r => r.endsWith('*') ? p.startsWith(r.slice(0, -1)) : p === r)
    for (const p of paths) assert.ok(skips(p), p)
    for (const p of ['/manifest.json', '/catalog/tv/gr-live.json', '/catalog/series/gr-shows/search=x.json', '/meta/tv/ert:ert1.json', '/stream/series/tt1:1:2.json', '/kids/catalog/series/gr-shows.json', '/configure', '/status', '/stats']) assert.ok(!skips(p), p)
  } finally { fs.rmSync(out, { recursive: true, force: true }) }
})
