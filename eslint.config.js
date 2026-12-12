// SPDX-License-Identifier: AGPL-3.0-or-later
// Lint: catches real mistakes (undefined names, unreachable code), not style.
const js = require('@eslint/js')
const globals = require('globals')

module.exports = [
  { ignores: ['dist/', 'node_modules/', 'worker/node_modules/', '.cache/', '.wrangler/', 'worker/.wrangler/'] },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'commonjs', globals: { ...globals.node } },
    rules: {
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-misleading-character-class': 'off'
    }
  },
  {
    files: ['worker/src/**/*.js', 'test/**/*.mjs'],
    languageOptions: { sourceType: 'module', globals: { ...globals.serviceworker, ...globals.node } }
  },
  { files: ['worker/src/shard.js'], languageOptions: { sourceType: 'commonjs' } }
]
