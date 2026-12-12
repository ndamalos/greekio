// SPDX-License-Identifier: AGPL-3.0-or-later
// Which data file an id lives in: FNV-1a hash of the id, 256 shards.
// Shared by the static build (scripts/build-static.js) and the Worker.
function shardOf (id) {
  let h = 0x811c9dc5
  const s = String(id)
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return (h % 256).toString(16).padStart(2, '0')
}

module.exports = { shardOf }
