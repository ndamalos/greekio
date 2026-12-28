// SPDX-License-Identifier: AGPL-3.0-or-later
// Offline unit tests (no network): npm test
const test = require('node:test')
const assert = require('node:assert')
const { shardOf } = require('../worker/src/shard')
const extras = require('../src/lib/extras')
const { normalise } = require('../src/lib/http')

test('shardOf is stable, two hex digits', () => {
  assert.strictEqual(shardOf('megatv:123:slug'), shardOf('megatv:123:slug'))
  assert.match(shardOf('x'), /^[0-9a-f]{2}$/)
  const seen = new Set(Array.from({ length: 2000 }, (_, i) => shardOf('id' + i)))
  assert.ok(seen.size > 200, 'spreads over the shards')
})

test('extras.parse keeps known groups in fixed order', () => {
  assert.deepStrictEqual(extras.parse('cyprus-kids'), ['kids', 'cyprus'])
  assert.deepStrictEqual(extras.parse('kids-sports-starint-cyprus'), ['kids', 'sports', 'starint', 'cyprus'])
  assert.strictEqual(extras.parse('catalog'), null)
  assert.strictEqual(extras.parse('kids-nope'), null)
  assert.strictEqual(extras.parse(''), null)
})

test('normalise drops Greek accents and case', () => {
  assert.strictEqual(normalise('Το Νησί'), 'το νησι')
  assert.ok(normalise('ΣΚΆΪ').includes('σκαι'))
})

test('channel modules load and follow the interface', () => {
  const { channels } = require('../src/channels')
  assert.ok(channels.length >= 10)
  for (const c of channels) {
    assert.match(c.key, /^[a-z0-9]+$/, 'key')
    assert.ok(c.name, `${c.key} has a name`)
    assert.strictEqual(typeof c.getStreams, 'function', `${c.key}.getStreams`)
  }
})

test('manifest is valid for Stremio', () => {
  const { manifest } = require('../src/addon')
  assert.strictEqual(manifest.id, 'com.ndamalos.greekio')
  assert.ok(manifest.catalogs.some(c => c.id === 'gr-live'))
  assert.ok(manifest.catalogs.some(c => c.id === 'gr-shows'))
})

test('hosted manifest claims only the IMDb ids it has streams for', () => {
  const { manifest, manifestForTt } = require('../src/addon')
  const m = manifestForTt(manifest, ['tt0200', 'tt0100'])
  const stream = m.resources.find(r => r.name === 'stream')
  assert.ok(!stream.idPrefixes.includes('tt'))
  assert.deepStrictEqual(stream.idPrefixes.slice(0, 2), ['tt0100', 'tt0200'])
  assert.ok(stream.idPrefixes.includes('megatv:'))
  assert.ok(manifest.resources.find(r => r.name === 'stream').idPrefixes.includes('tt'), 'local server keeps tt')
})

const options = require('../src/lib/options')
const CHANS = [
  { key: 'ert', name: 'ERT', series: false, live: true },
  { key: 'megatv', name: 'MEGA', series: true, live: true },
  { key: 'skai', name: 'Skai', series: true, live: true }
]
const ids = (m) => m.catalogs.map(c => c.id)

test('options.parse / format round trip, unknown tokens rejected', () => {
  const o = options.parse('cyprus-kids-el-q1080-noseries-xskai-rmegatv-rskai')
  assert.deepStrictEqual(o.extras, ['kids', 'cyprus'])
  assert.strictEqual(o.lang, 'el')
  assert.strictEqual(o.noSeries, true)
  assert.deepStrictEqual(o.hide, ['skai'])
  assert.deepStrictEqual(o.rows, ['megatv'], 'a hidden channel gets no own row')
  assert.strictEqual(options.format(o), 'kids-cyprus-el-noseries-xskai-rmegatv')
  assert.deepStrictEqual(options.parse('kids-cyprus').extras, ['kids', 'cyprus'], 'old extras URLs still work')
  for (const s of ['catalog', 'meta', 'configure', 'kids-zzz', '', 'manifest.json']) assert.strictEqual(options.parse(s), null, s)
  assert.strictEqual(options.format(options.DEFAULTS), '')
})

test('manifestFor: default rows, own rows, search-only catalog, language', () => {
  const base = { name: 'Greekio', behaviorHints: { configurable: true } }
  const d = options.manifestFor(base, options.DEFAULTS, CHANS)
  assert.deepStrictEqual(ids(d), ['gr-live', 'gr-radio', 'gr-shows', 'gr-movies'], 'Radio row on by default')
  assert.strictEqual(d.catalogs[2].name, 'Greekio Series')
  assert.strictEqual(d.catalogs[3].name, 'Greekio Films')
  assert.strictEqual(d.catalogs[3].extra[0].isRequired, false, 'Films row on the Board by default')
  assert.strictEqual(options.manifestFor(base, options.parse('nofilms'), CHANS).catalogs[3].extra[0].isRequired, true, 'nofilms: search only')
  assert.strictEqual(options.format(options.parse('el-nofilms')), 'el-nofilms')
  assert.strictEqual(d.behaviorHints.configurable, true)
  const o = options.manifestFor(base, options.parse('el-nolive-noradio-rmegatv'), CHANS)
  assert.deepStrictEqual(ids(o), ['gr-shows', 'gr-shows-megatv', 'gr-search', 'gr-movies'])
  assert.strictEqual(o.catalogs[1].name, 'Greekio MEGA Σειρές')
  assert.strictEqual(o.behaviorHints.configurable, false)
  assert.ok(!o.catalogs[0].extra, 'the Board row has no search, gr-search does')
  assert.deepStrictEqual(ids(options.manifestFor(base, options.parse('rmegatv-rskai'), CHANS)), ['gr-live', 'gr-radio', 'gr-shows-megatv', 'gr-shows-skai', 'gr-search', 'gr-movies'])
  assert.deepStrictEqual(ids(options.manifestFor(base, options.parse('noseries-noradio'), CHANS)), ['gr-live', 'gr-search', 'gr-movies'])
  assert.strictEqual(options.manifestFor(base, options.parse('el'), CHANS).catalogs[1].name, 'Greekio Ραδιόφωνο')
  assert.deepStrictEqual(ids(options.manifestFor(base, options.parse('noseries-noradio-rmegatv'), CHANS)), ['gr-live', 'gr-shows-megatv', 'gr-search', 'gr-movies'], 'own row without the Series row')
  assert.deepStrictEqual(ids(options.manifestFor(base, options.parse('pmusic892'), CHANS)), ['gr-live', 'gr-radio', 'gr-shows', 'gr-movies'], 'picked stations keep the Radio row')
})

test('seriesCatalog: hidden channels stay searchable, own rows split out', () => {
  const shows = [{ meta: { id: 'tt1', name: 'Νησί' }, ch: 'megatv' }, { meta: { id: 'skai:1', name: 'Άλλο νησί' }, ch: 'skai' }]
  const o = options.parse('xskai')
  assert.deepStrictEqual(options.seriesCatalog('gr-shows', shows, o).map(m => m.id), ['tt1'])
  assert.deepStrictEqual(options.seriesCatalog('gr-search', shows, o, 'νησι').map(m => m.id), ['tt1', 'skai:1'])
  assert.deepStrictEqual(options.seriesCatalog('gr-shows', shows, o, 'νησι'), [])
  const r = options.parse('rmegatv')
  assert.deepStrictEqual(options.seriesCatalog('gr-shows-megatv', shows, r).map(m => m.id), ['tt1'])
  assert.deepStrictEqual(options.seriesCatalog('gr-shows', shows, r).map(m => m.id), ['skai:1'])
  assert.deepStrictEqual(options.seriesCatalog('gr-shows', shows, options.DEFAULTS, 'αλλο').map(m => m.id), ['skai:1'])
})

test('liveFilter and filterQuality', () => {
  const feeds = [{ meta: { id: 'ert:ert1' }, group: null }, { meta: { id: 'ert:kids' }, group: 'kids' }, { meta: { id: 'skai:live' }, group: null }]
  const feeds2 = [...feeds, { meta: { id: 'radio:hit889' }, group: 'radio' }]
  assert.deepStrictEqual(options.liveFilter(feeds2, options.parse('kids-xskai')).map(f => f.meta.id), ['ert:ert1', 'ert:kids'])
  assert.deepStrictEqual(options.liveFilter(feeds2, options.DEFAULTS, 'radio').map(f => f.meta.id), ['radio:hit889'], 'radio only in its own row')
  const feeds3 = [...feeds2, { meta: { id: 'radio:music892' }, group: 'radio' }]
  const nm = options.parse('nmusic892')
  assert.deepStrictEqual(options.liveFilter(feeds3, nm, 'radio').map(f => f.meta.id), ['radio:hit889'], 'n<station> leaves a station out')
  assert.strictEqual(options.format(nm), 'nmusic892')
  assert.strictEqual(nm.radio, true)
  assert.strictEqual(options.splitSeries(nm), false, 'leaving out a station keeps the Series row as it is')
  const pm = options.parse('pmusic892')
  assert.deepStrictEqual(options.liveFilter(feeds3, pm, 'radio').map(f => f.meta.id), ['radio:music892'], 'p<station> keeps only the picked ones')
  assert.strictEqual(options.format(pm), 'pmusic892')
  const r = options.parse('radio')
  assert.deepStrictEqual([r.radio, r.rows, options.format(r)], [true, [], ''], '"radio" (links of 13 Dec) is the default, not an own row for "adio"')
  assert.strictEqual(options.parse('noradio-nmusic892').radio, false)
  assert.strictEqual(options.DEFAULTS.radio, true)
  assert.strictEqual(options.format(options.parse('noradio')), 'noradio')
  const both = [{ name: 'Greekio · MEGA · 1080p' }, { name: 'Greekio · MEGA · Auto' }]
  assert.deepStrictEqual(options.filterQuality(both).map(s => s.name), ['Greekio · MEGA · Auto'], 'old cached builds: only Auto')
  const one = [{ name: 'Greekio · Alpha' }]
  assert.deepStrictEqual(options.filterQuality(one), one)
})

const robots = require('../src/lib/robots')

test('robots.txt parsing: our group or *, longest match, Allow on ties, crawl delay', () => {
  const open = robots.parse('User-agent: *\nAllow: /\nDisallow: /templates/\nDisallow: /news')
  assert.strictEqual(robots.allowedBy(open.rules, '/shows'), true)
  assert.strictEqual(robots.allowedBy(open.rules, '/templates/data/player?cid=1'), false)
  const ant1 = robots.parse('User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /\nCrawl-delay: 20')
  assert.strictEqual(robots.allowedBy(ant1.rules, '/shows'), true)
  assert.strictEqual(ant1.delay, 20)
  const ours = robots.parse('User-agent: *\nDisallow: /\n\nUser-agent: Greekio\nDisallow: /private')
  assert.strictEqual(robots.allowedBy(ours.rules, '/shows'), true, 'the Greekio group replaces *')
  const wild = robots.parse('User-agent: *\nDisallow: /*?*feed=\nDisallow: /feed/\nAllow: /feed/$\nDisallow:')
  assert.strictEqual(robots.allowedBy(wild.rules, '/x?a=1&feed=rss'), false)
  assert.strictEqual(robots.allowedBy(wild.rules, '/feed/'), true)
  assert.strictEqual(robots.allowedBy(wild.rules, '/feed/atom'), false)
  assert.deepStrictEqual(robots.parse('').rules, [])
})

test('uaFetch says Greekio first, then retries as a browser when refused', async () => {
  const http = require('../src/lib/http')
  const seen = []
  const real = global.fetch
  global.fetch = async (url, opts) => { seen.push(opts.headers['User-Agent']); return new Response('', { status: seen.length === 1 ? 403 : 200 }) }
  try {
    const r = await http.uaFetch('https://example.test/x')
    assert.strictEqual(r.status, 200)
    assert.match(seen[0], /^Greekio\//)
    assert.strictEqual(seen[1], http.BROWSER_UA)
    assert.strictEqual(http.fallbackReport()['example.test'], 1)
  } finally { global.fetch = real }
})

test('episodes get one Auto stream', async () => {
  const { describe, withQuality } = require('../src/lib/quality')
  const out = await withQuality([{ url: 'https://x/master.m3u8', description: 'Επεισόδιο 2\nHLS · έως 1080p' }, { url: 'https://x/a.mp4' }], 'Greekio · MEGA')
  assert.deepStrictEqual(out.map(s => s.name), ['Greekio · MEGA', 'Greekio · MEGA'])
  assert.strictEqual(out[0].description, 'Επεισόδιο 2\nHLS · Auto (adapts to your connection, up to the best quality)')
  assert.strictEqual(describe('Επεισόδιο 2\nHLS · έως 1080p', 'HLS · 1080p only (fixed)'), 'Επεισόδιο 2\nHLS · 1080p only (fixed)')
  assert.strictEqual(describe('Title', 'HLS · Auto'), 'Title\nHLS · Auto')
  assert.strictEqual(describe(undefined, 'HLS · Auto'), 'HLS · Auto')
})

test('EPG: Digea and ERT parsing, now/next lines', () => {
  const epg = require('../src/lib/epg')
  const epgNow = require('../src/lib/epg-now')
  const d = epg.parseDigea([
    { channel_id: '3100', utc_offset: '2', actual_time: '2026-12-12 13:00:00', end_time: '2026-12-12 15:00:00', title: '[K8] Ειδήσεις' },
    { channel_id: '9999', utc_offset: '2', actual_time: '2026-12-12 13:00:00', end_time: '2026-12-12 14:00:00', title: 'Άλλο' }
  ])
  assert.deepStrictEqual(Object.keys(d), ['alpha:live'])
  assert.deepStrictEqual(d['alpha:live'][0], [Date.parse('2026-12-12T11:00:00Z'), Date.parse('2026-12-12T13:00:00Z'), 'Ειδήσεις'])
  const cheerio = require('cheerio')
  const $ = cheerio.load('<article id="broadcast_1" data-start-time="2026-12-12 15:00:00+0200" data-end-time="2026-12-12 16:00:00+0200"><strong class="section-title fs-lg">Ό,τι Αξίζει</strong></article>')
  assert.deepStrictEqual(epg.parseErt($), [[Date.parse('2026-12-12T13:00:00Z'), Date.parse('2026-12-12T14:00:00Z'), 'Ό,τι Αξίζει']])
  const guide = { 'alpha:live': [...d['alpha:live'], ...epg.parseErt($)] }
  const at = Date.parse('2026-12-12T12:00:00Z') // 14:00 Athens
  assert.strictEqual(epgNow.lines(guide['alpha:live'], 'el', at), 'Τώρα: Ειδήσεις (13:00–15:00)\nΜετά: Ό,τι Αξίζει (15:00)')
  const m = epgNow.withNow({ id: 'alpha:live', description: 'Alpha ζωντανά' }, guide, 'en', at)
  assert.strictEqual(m.description, 'Now: Ειδήσεις (13:00–15:00)\nNext: Ό,τι Αξίζει (15:00)\nAlpha ζωντανά')
  assert.strictEqual(epgNow.withNow({ id: 'x:live', description: 'X' }, guide, 'en', at).description, 'X')
})

test('poster: sniff formats, AVIF size, WordPress 768 copy', async () => {
  const poster = require('../src/lib/poster')
  const ascii = (s) => [...s].map(c => c.charCodeAt(0))
  const avif = new Uint8Array([0, 0, 0, 0x1c, ...ascii('ftypavif'), 0, 0, 0, 0, ...ascii('ispe'), 0, 0, 0, 0, 0, 0, 0x03, 0x52, 0, 0, 0x04, 0x42])
  assert.strictEqual(poster.sniff(new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 0, 0, 0, 0, 0, 0, 0, 0])), 'jpeg')
  assert.strictEqual(poster.sniff(avif), 'avif')
  assert.strictEqual(poster.sniff(new Uint8Array([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP')])), 'webp')
  assert.deepStrictEqual(poster.ispe(avif), { w: 850, h: 1090 })
  const url = 'https://www.megatv.com/wp-content/uploads/2026/10/Poster_Ntanta_ths_geitonias_850X1090-1.jpg'
  const alt = 'https://www.megatv.com/wp-content/uploads/2026/10/Poster_Ntanta_ths_geitonias_850X1090-1-768x985.jpg'
  assert.strictEqual(poster.wpMediumLarge(url, { w: 850, h: 1090 }), alt)
  assert.strictEqual(poster.wpMediumLarge('https://x.gr/img/a.jpg', { w: 850, h: 1090 }), null)
  assert.strictEqual(poster.wpMediumLarge(alt, { w: 768, h: 985 }), null)
  const jpeg = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 0, 0, 0, 0, 0, 0, 0, 0])
  const fake = (map) => async (u) => {
    const b = map[u]
    if (!b) return { ok: false, status: 404, body: { cancel: async () => {} } }
    return new Response(b, { status: 206 })
  }
  assert.deepStrictEqual(await poster.safePoster(url, fake({ [url]: avif, [alt]: jpeg })), { url: alt, format: 'avif', replaced: true })
  assert.deepStrictEqual(await poster.safePoster(url, fake({ [url]: avif })), { url, format: 'avif' })
  assert.deepStrictEqual(await poster.safePoster(url, fake({ [url]: jpeg })), { url, format: 'jpeg' })
})

test('star refuses ids that are not star.gr path segments, without a request', async () => {
  const star = require('../src/channels/star')
  const realFetch = global.fetch
  global.fetch = () => { throw new Error('no request expected') }
  try {
    assert.strictEqual(await star.getMeta('star:seires:(a+)+$'), null)
    assert.strictEqual(await star.getMeta('star:seires:x"]y'), null)
    assert.deepStrictEqual(await star.getStreams('star:seires:a:b.c'), [])
    assert.deepStrictEqual(await star.getStreams('star:seires:a'), [])
  } finally { global.fetch = realFetch }
})

test('ertflix reads its snapshot when ERTFLIX_SOURCE=snapshot', async () => {
  const fs = require('fs')
  const path = require('path')
  const file = path.join(__dirname, '..', 'data', 'ertflix-snapshot.json')
  const had = fs.existsSync(file)
  const backup = had && fs.readFileSync(file)
  const vid = 'ertflix:S1:E1'
  fs.writeFileSync(file, JSON.stringify({
    built: 'x',
    series: [{ id: 'ertflix:S1', type: 'series', name: 'Έρημη Χώρα' }],
    metas: { 'ertflix:S1': { id: 'ertflix:S1', type: 'series', name: 'Έρημη Χώρα', videos: [{ id: vid, season: 1, episode: 1 }] } },
    urls: { [vid]: 'https://ert-ucdn.broadpeak-aas.com/bpk-vod/vod-nodrm/default/x/index.m3u8' },
    movies: []
  }))
  process.env.ERTFLIX_SOURCE = 'snapshot'
  try {
    const ertflix = require('../src/channels/ertflix')
    assert.strictEqual((await ertflix.listSeries()).length, 1)
    assert.strictEqual((await ertflix.getMeta('ertflix:S1')).videos.length, 1)
    assert.match((await ertflix.getStreams(vid))[0].url, /vod-nodrm/)
    assert.deepStrictEqual(await ertflix.getStreams('ertflix:S1:nope'), [])
  } finally {
    delete process.env.ERTFLIX_SOURCE
    if (had) fs.writeFileSync(file, backup); else fs.unlinkSync(file)
  }
})

test('ertarchive parses an archive.ert.gr post', () => {
  const { _test } = require('../src/channels/ertarchive')
  const post = {
    id: 121055,
    title: { rendered: 'ΑΓΝΩΣΤΟΣ, Ο' },
    content: {
      rendered: '<p><strong>Επεισόδιο:002</strong><br />\n<strong>0000093405</strong></p>\n' +
        '<p><iframe loading="lazy" src="https://archive.ert.gr/assets/archive/webtv/live-uni/vod/dt-uni-vod-arxeio-mp4.php?f=0000093405/0000/media.mp4" width="100%"></iframe><br />\nΚοινωνική σειρά.</p>\n' +
        '<p><strong>Χρονολογία Παραγωγής<br />\n</strong>1988</p>\n<p><strong>Ημερομηνία Πρώτης Προβολής<br />\n</strong> 27/01/1988</p>\n' +
        '<p><strong>Περίληψη</strong><br />\nΚοινωνική σειρά, δεκατριών επεισοδίων.</p>\n' +
        '<p><strong>Περιγραφή Περιεχομένου<br />\n</strong>Στο δεύτερο επεισόδιο &#8211; ο ΔΗΜΗΤΡΗΣ.</p>'
    },
    _embedded: { 'wp:featuredmedia': [{ source_url: 'https://archive.ert.gr/wp-content/uploads/2016/02/x.jpg' }] }
  }
  const e = _test.parsePost(post)
  assert.strictEqual(e.episode, 2)
  assert.strictEqual(e.year, '1988')
  assert.strictEqual(e.released, '1988-01-27T00:00:00.000Z')
  assert.strictEqual(e.path, '0000093405/0000/media.mp4')
  assert.strictEqual(e.summary, 'Κοινωνική σειρά, δεκατριών επεισοδίων.')
  assert.strictEqual(e.overview, 'Στο δεύτερο επεισόδιο – ο ΔΗΜΗΤΡΗΣ.')
  assert.strictEqual(_test.displayName('ΑΓΝΩΣΤΟΣ, Ο'), 'Ο ΑΓΝΩΣΤΟΣ')
  assert.strictEqual(_test.parsePost({ id: 1, title: { rendered: 'x' }, content: { rendered: '<p>no player</p>' } }), null)
})

test('regional channels are an opt-in extra with tiles on disk', () => {
  const fs = require('fs')
  const path = require('path')
  const options = require('../src/lib/options')
  const { channels, liveGroup } = require('../src/channels')
  const regional = channels.find(c => c.key === 'regional')
  const feeds = regional.live()
  assert.ok(feeds.length >= 10)
  for (const m of feeds) {
    assert.strictEqual(liveGroup(m.id), 'regional', m.id)
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'assets', 'logos', path.basename(m.poster))), m.poster)
  }
  for (const key of ['one', 'kontra', 'groovy']) {
    const m = channels.find(c => c.key === key).live()[0]
    assert.strictEqual(liveGroup(m.id), undefined, key + ' is in the main Live row')
  }
  const o = options.parse('regional-el-xskai')
  assert.deepStrictEqual(o.extras, ['regional'])
  assert.deepStrictEqual(o.rows, [], '"regional" is an extra, not a row token')
  const all = feeds.map(meta => ({ meta, group: 'regional' }))
  assert.strictEqual(options.liveFilter(all, options.parse('el')).length, 0, 'off by default')
  assert.strictEqual(options.liveFilter(all, o).length, feeds.length)
})

test('youtube keeps only full-episode playlists of official channels and never leaks the key', async () => {
  const yt = require('../src/channels/youtube')
  const { seconds, showName, episodeNumber, seasonNumber } = yt._test
  assert.strictEqual(seconds('PT1H2M3S'), 3723)
  assert.strictEqual(seconds('PT45M'), 2700)
  assert.strictEqual(showName('Ακτή Ονείρων - Ολόκληρα Επεισόδια'), 'Ακτή Ονείρων')
  assert.strictEqual(episodeNumber('7 Ουρανοί - Επεισόδιο 12'), 12)
  assert.strictEqual(episodeNumber('Το Σόι σου | Επ. 3'), 3)
  assert.strictEqual(seasonNumber('Κύριε Πρόεδρε - Κύκλος 2'), 2)
  assert.strictEqual(seasonNumber('Κάτι'), 1)

  const realFetch = global.fetch
  const realKey = process.env.YOUTUBE_API_KEY
  process.env.YOUTUBE_API_KEY = 'SECRETKEY123'
  const vid = (n) => ('vid' + n).padEnd(11, 'x')
  const pl = (id, title, count) => ({ id, snippet: { title, thumbnails: { high: { url: 'https://i.ytimg.com/' + id + '.jpg' } } }, contentDetails: { itemCount: count } })
  const playlists = [pl('PLfullshow0001', 'Ακτή Ονείρων - Ολόκληρα Επεισόδια', 4), pl('PLclips0000001', 'Αποσπάσματα', 4), pl('PLnews0000001', 'Ειδήσεις', 4)]
  const items = { PLfullshow0001: [1, 2, 3, 4], PLclips0000001: [5, 6, 7, 8] }
  const durations = { 1: 'PT44M', 2: 'PT45M', 3: 'PT43M', 4: 'PT2M', 5: 'PT3M', 6: 'PT1M', 7: 'PT40M', 8: 'PT2M' }
  const calls = []
  global.fetch = async (url) => {
    const u = new URL(url)
    calls.push(u.pathname)
    const json = (o) => ({ ok: true, status: 200, json: async () => o })
    if (u.pathname.endsWith('/playlists')) return json({ items: u.searchParams.get('channelId') === 'UCIv8T6uoU9IuzkjB8yJDXCg' ? playlists : [] })
    if (u.pathname.endsWith('/playlistItems')) {
      return json({ items: (items[u.searchParams.get('playlistId')] || []).map(n => ({ snippet: { title: 'Ακτή Ονείρων - Επεισόδιο ' + n }, contentDetails: { videoId: vid(n), videoPublishedAt: '2020-01-0' + n + 'T00:00:00Z' } })) })
    }
    if (u.pathname.endsWith('/videos')) {
      return json({ items: u.searchParams.get('id').split(',').map(id => ({ id, contentDetails: { duration: durations[id.slice(3, 4)] }, status: { privacyStatus: 'public', embeddable: true } })) })
    }
    return { ok: false, status: 404, json: async () => ({}) }
  }
  try {
    const list = await yt.listSeries()
    assert.deepStrictEqual(list.map(s => s.name), ['Ακτή Ονείρων'])
    assert.ok(!calls.some(p => p.includes('PLnews')), 'news playlist skipped by title')
    const meta = await yt.getMeta('youtube:PLfullshow0001')
    assert.deepStrictEqual(meta.videos.map(v => v.episode), [1, 2, 3], 'the 2-minute clip is left out')
    const streams = await yt.getStreams(meta.videos[0].id)
    assert.strictEqual(streams[0].ytId, vid(1))
    assert.ok(!JSON.stringify([list, meta, streams]).includes('SECRETKEY123'))
    assert.strictEqual(await yt.hasStream('youtube:PLfullshow0001:' + vid(4)), false)
    assert.deepStrictEqual(await yt.getStreams('youtube:../x:bad'), [])
    // an API error message carries no URL (build errors are public in status.json)
    global.fetch = async () => ({ ok: false, status: 403, json: async () => ({ error: { errors: [{ reason: 'quotaExceeded' }] } }) })
    const http = require('../src/lib/http')
    await assert.rejects(http.cached('yt-test', 1, () => yt._test.api('playlists', {})), (e) => !e.message.includes('SECRETKEY123') && /quotaExceeded/.test(e.message))
  } finally {
    global.fetch = realFetch
    if (realKey === undefined) delete process.env.YOUTUBE_API_KEY; else process.env.YOUTUBE_API_KEY = realKey
  }
})

test('imdb.pickMode lines our episodes up with Cinemeta by S:E, absolute number or order', () => {
  const imdb = require('../src/lib/imdb')
  // Cinemeta: 5 seasons of 80 episodes (like Το Σόι σου, 400 on IMDb).
  const theirs = []
  for (let s = 1; s <= 5; s++) for (let e = 1; e <= 80; e++) theirs.push({ season: s, episode: e })
  // Alpha keeps only season 5 (numbers from the page slug): 'se', not order.
  const alpha = Array.from({ length: 80 }, (_, i) => ({ id: 'a' + i, season: 5, episode: i + 1, numbered: true }))
  assert.strictEqual(imdb.pickMode(alpha, theirs), 'se')
  const i = theirs.findIndex(v => v.season === 5 && v.episode === 3)
  assert.strictEqual(imdb.ourEpisodeAt('se', alpha, theirs, i).id, 'a2')
  assert.strictEqual(imdb.ourEpisodeAt('se', alpha, theirs, 0), undefined) // S1E1: we don't have it
  // MEGA style: all season 1, "Επεισόδιο 161..240" running on across seasons: 'abs'.
  const mega = Array.from({ length: 80 }, (_, i) => ({ id: 'm' + i, season: 1, episode: 161 + i, numbered: true }))
  assert.strictEqual(imdb.pickMode(mega, theirs), 'abs')
  assert.strictEqual(imdb.ourEpisodeAt('abs', mega, theirs, 160).id, 'm0')
  // No numbers from the site: only close counts count, by order.
  const plain = Array.from({ length: 398 }, (_, i) => ({ id: 'p' + i, season: 1, episode: i + 1 }))
  assert.strictEqual(imdb.pickMode(plain, theirs), 'order')
  assert.strictEqual(imdb.pickMode(plain.slice(0, 83), theirs), null)
  // A different show with the same name: numbers that don't exist there.
  const other = Array.from({ length: 30 }, (_, i) => ({ id: 'o' + i, season: 9, episode: i + 1, numbered: true }))
  assert.strictEqual(imdb.pickMode(other, theirs), null)
})

// A fresh youtube module (and its cache) with a stubbed API.
async function withYoutube (fetchStub, fn) {
  const paths = ['../src/channels/youtube', '../src/lib/http'].map(p => require.resolve(p))
  const saved = paths.map(p => require.cache[p])
  for (const p of paths) delete require.cache[p]
  const realFetch = global.fetch
  const realKey = process.env.YOUTUBE_API_KEY
  process.env.YOUTUBE_API_KEY = 'SECRETKEY123'
  global.fetch = fetchStub
  try { await fn(require('../src/channels/youtube')) } finally {
    global.fetch = realFetch
    if (realKey === undefined) delete process.env.YOUTUBE_API_KEY; else process.env.YOUTUBE_API_KEY = realKey
    paths.forEach((p, i) => { if (saved[i]) require.cache[p] = saved[i]; else delete require.cache[p] })
  }
}

test('youtube skips a playlist that is gone and keeps the others', async () => {
  const ok = (o) => ({ ok: true, status: 200, json: async () => o })
  let blips = 0
  await withYoutube(async (url) => {
    const u = new URL(url)
    if (u.pathname.endsWith('/playlists')) {
      if (blips++ === 0) throw new TypeError('fetch failed') // one network blip: retried
      return ok({ items: u.searchParams.get('channelId') === 'UCIv8T6uoU9IuzkjB8yJDXCg' ? ['PLgone0000001', 'PLfullshow0001'].map(id => ({ id, snippet: { title: 'Σειρά ' + id }, contentDetails: { itemCount: 3 } })) : [] })
    }
    if (u.pathname.endsWith('/playlistItems')) {
      if (u.searchParams.get('playlistId') === 'PLgone0000001') return { ok: false, status: 404, json: async () => ({ error: { errors: [{ reason: 'playlistNotFound' }] } }) }
      return ok({ items: [1, 2, 3].map(n => ({ snippet: { title: 'Επεισόδιο ' + n }, contentDetails: { videoId: ('vid' + n).padEnd(11, 'x') } })) })
    }
    return ok({ items: u.searchParams.get('id').split(',').map(id => ({ id, contentDetails: { duration: 'PT44M' }, status: { privacyStatus: 'public' } })) })
  }, async (yt) => {
    assert.deepStrictEqual((await yt.listSeries()).map(s => s.id), ['youtube:PLfullshow0001'])
  })
})

test('youtube does not list again for every episode after a failed listing', async () => {
  let calls = 0
  await withYoutube(async () => {
    calls++
    return { ok: false, status: 403, json: async () => ({ error: { errors: [{ reason: 'quotaExceeded' }] } }) }
  }, async (yt) => {
    await assert.rejects(yt.listSeries(), /quotaExceeded/)
    const id = 'youtube:PLfullshow0001:vid1xxxxxxx'
    await Promise.all([1, 2, 3].map(() => assert.rejects(yt.getStreams(id), /quotaExceeded/)))
    assert.strictEqual(calls, 1)
  })
})

test('youtube: builds on the same day share one listing, a failed one is not kept', async () => {
  const os = require('node:os')
  const fs = require('node:fs')
  const dir = fs.mkdtempSync(require('node:path').join(os.tmpdir(), 'yt-'))
  const file = dir + '/youtube.json'
  process.env.YOUTUBE_CACHE_FILE = file
  const ok = (o) => ({ ok: true, status: 200, json: async () => o })
  let calls = 0
  let quota = true
  const api = async (url) => {
    calls++
    const u = new URL(url)
    if (quota) return { ok: false, status: 403, json: async () => ({ error: { errors: [{ reason: 'quotaExceeded' }] } }) }
    if (u.pathname.endsWith('/playlists')) return ok({ items: [{ id: 'PLfullshow0001', snippet: { title: 'Ολόκληρα Επεισόδια Σειρά' }, contentDetails: { itemCount: 3 } }] })
    if (u.pathname.endsWith('/playlistItems')) return ok({ items: [1, 2, 3].map(n => ({ snippet: { title: 'Επεισόδιο ' + n }, contentDetails: { videoId: ('vid' + n).padEnd(11, 'x') } })) })
    return ok({ items: u.searchParams.get('id').split(',').map(id => ({ id, contentDetails: { duration: 'PT44M' }, status: { privacyStatus: 'public' } })) })
  }
  const build = () => withYoutube(api, async (yt) => { assert.ok((await yt.listSeries()).length); assert.strictEqual((await yt.getStreams('youtube:PLfullshow0001:vid1xxxxxxx')).length, 1) })
  try {
    await withYoutube(api, (yt) => assert.rejects(yt.listSeries(), /quotaExceeded/))
    assert.ok(!fs.existsSync(file))
    quota = false
    await build()
    const first = calls
    await build()
    assert.strictEqual(calls, first, 'the second build asks YouTube nothing')
    const e = JSON.parse(fs.readFileSync(file, 'utf8'))
    fs.writeFileSync(file, JSON.stringify({ ...e, t: e.t - 21 * 36e5 }))
    await build()
    assert.ok(calls > first, 'an old listing is fetched again')
    const second = calls
    fs.writeFileSync(file, JSON.stringify({ ...e, code: 'other' }))
    await build()
    assert.ok(calls > second, 'a changed module lists again')
  } finally {
    delete process.env.YOUTUBE_CACHE_FILE
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('health: a quota that ran out is told apart from a broken scraper', () => {
  const { failed, outOfQuota } = require('../scripts/health')
  const c = (o) => ({ shows: 5, errors: [], ...o })
  const quota = c({ errors: ['listSeries: YouTube API playlistItems 403 quotaExceeded'] })
  assert.ok(failed(quota) && outOfQuota(quota))
  const refused = c({ errors: ['listSeries: 403 for https://example.gr'] })
  assert.ok(failed(refused) && !outOfQuota(refused))
  assert.ok(failed(c({ shows: 0 }), { shows: 5 }))
  assert.ok(!failed(c({ shows: 0, notChecked: 3 }), { shows: 5 }), 'out of time is not a failure')
  assert.ok(!failed(c(), { shows: 5 }))
})

test('last-good keeps a channel\'s shows and streams when a night fails', () => {
  const { showList, staleStreams } = require('../scripts/last-good')
  const day = 864e5
  const cache = {}
  const shows = [{ id: 'ant1:show:a' }]
  assert.deepStrictEqual(showList(cache, 'ant1', null, 14, 0), { list: [], kept: false }, 'nothing to fall back on')
  assert.deepStrictEqual(showList(cache, 'ant1', shows, 14, 0), { list: shows, kept: false })
  assert.deepStrictEqual(showList(cache, 'ant1', null, 14, day), { list: shows, kept: true }, 'listing failed')
  assert.deepStrictEqual(showList(cache, 'ant1', [], 14, day), { list: shows, kept: true }, 'listing came back empty')
  assert.deepStrictEqual(showList(cache, 'ant1', null, 14, 15 * day), { list: [], kept: false }, 'too old')
  cache.x = { s: [{ url: 'u' }], t: 0 }
  cache.none = { s: [], t: 0 }
  assert.deepStrictEqual(staleStreams(cache, 'x', 14, day), [{ url: 'u' }])
  assert.strictEqual(staleStreams(cache, 'x', 14, 15 * day), null)
  assert.strictEqual(staleStreams(cache, 'none', 14, day), null)
})
