// SPDX-License-Identifier: AGPL-3.0-or-later
// Loads every channel module in this folder. A module is any other .js file here.
const fs = require('fs')
const path = require('path')

// Order of channels in the Live row (roughly the Greek channel numbering).
// Channels not listed here come after, alphabetically.
const ORDER = ['ert', 'megatv', 'ant1', 'alpha', 'star', 'skai', 'open', 'mak', 'action24', 'mad', 'vouli', 'cyprus']
const rank = (key) => { const i = ORDER.indexOf(key); return i === -1 ? ORDER.length : i }

const channels = fs.readdirSync(__dirname)
  .filter(f => f.endsWith('.js') && f !== 'index.js')
  .map(f => require(path.join(__dirname, f)))
  .sort((a, b) => rank(a.key) - rank(b.key) || a.key.localeCompare(b.key))

// Every id starts with "<channel key>:", e.g. megatv:live, ert:ert1, megatv:2529859:sygkrousi.
function channelFor (id) {
  const prefix = String(id).split(':')[0]
  return channels.find(c => c.key === prefix)
}

// Every channel's live items, flattened. live() may return one meta or an array.
// Includes the optional extras; the catalog filters them with liveGroup().
function liveItems () {
  return channels.filter(c => c.live).flatMap(c => [].concat(c.live()))
}

// Live id -> extras group (lib/extras.js), or undefined for main channels.
const groupMap = () => Object.assign({}, ...channels.filter(c => c.liveGroups).map(c => c.liveGroups()))
function liveGroup (id) { return groupMap()[id] }

// The Live row for one install: main channels plus the extras it picked, in ORDER.
function liveRow (extras = []) {
  const groups = groupMap()
  return liveItems().filter(m => !groups[m.id] || extras.includes(groups[m.id]))
}

module.exports = { channels, channelFor, liveItems, liveGroup, liveRow }
