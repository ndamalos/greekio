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
