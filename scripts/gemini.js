// SPDX-License-Identifier: AGPL-3.0-or-later
// One call to the Gemini API (free tier), used by the AI fix and review workflows.
// Tries the models in .github/greekio.json in order; a model that answers 404 (not
// available) is skipped. On 429 (quota) it stops at once and returns null: no retries.
const config = require('../.github/greekio.json')

async function ask (prompt, { maxOutputTokens = 8192 } = {}) {
  const key = process.env.GEMINI_API_KEY
  if (!key) throw new Error('GEMINI_API_KEY is not set')
  const text = prompt.slice(0, config.ai.maxPromptChars)
  for (const model of config.ai.models) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text }] }], generationConfig: { temperature: 0.2, maxOutputTokens } }),
      signal: AbortSignal.timeout(120000)
    })
    if (r.status === 429) { console.log(`Gemini ${model}: quota reached (429), stopping for today.`); return null }
    if (r.status === 404 || r.status === 400) { console.log(`Gemini ${model}: ${r.status}, trying the next model.`); continue }
    if (!r.ok) throw new Error(`Gemini ${model}: HTTP ${r.status} ${(await r.text()).slice(0, 300)}`)
    const j = await r.json()
    const out = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts || []).map(p => p.text || '').join('')
    return { model, text: out }
  }
  console.log('Gemini: no configured model is available.')
  return null
}

module.exports = { ask }
