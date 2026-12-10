import { test } from 'node:test'
import assert from 'node:assert/strict'
import { freeKiloModels, isFreeKiloModel, kiloModelInfo, kiloShortId, parseGatewayCatalog } from '../src/main/env/kiloToolLink.ts'

test('المجاني فقط من كتالوج بوابة Kilo', () => {
  const ids = ['meta/muse-ember-1.1:free', 'anthropic/claude-opus-4.7', 'kilo-auto/free', 'google/gemini-3.1-pro-preview']
  assert.deepEqual(freeKiloModels(ids), ['kilo-auto/free', 'meta/muse-ember-1.1:free'])
  assert.equal(isFreeKiloModel('kilo/meta/muse-ember-1.1:free'), true)
  assert.equal(isFreeKiloModel('anthropic/claude-opus-4.7'), false)
})

test('كتالوج بوابة Kilo يزوّد context_length الحقيقي بدل 128K', () => {
  const text = JSON.stringify({
    data: [
      { id: 'meta/muse-ember-1.1:free', context_length: 1048576, top_provider: { max_completion_tokens: 131072 }, architecture: { input_modalities: ['text', 'image'] } },
      { id: 'kilo-auto/free', context_length: 256000, top_provider: {} }
    ]
  })
  const map = parseGatewayCatalog(text)
  assert.deepEqual(map.get('meta/muse-ember-1.1:free'), { contextWindow: 1048576, maxOutput: 131072, vision: true, tools: true })
  const info = kiloModelInfo('kilo/meta/muse-ember-1.1:free', map.get('meta/muse-ember-1.1:free'))
  assert.equal(info.id, 'meta/muse-ember-1.1:free')
  assert.equal(info.contextWindow, 1048576)
  assert.equal(info.maxOutput, 131072)
  assert.equal(info.vision, true)
  assert.deepEqual(info.cost, { input: 0, output: 0 })
  assert.equal(parseGatewayCatalog('broken').size, 0)
})

test('معرّف Kilo القصير يجرّد البادئة عند الربط القديم', () => {
  assert.equal(kiloShortId('kilo/meta/muse-ember-1.1:free'), 'meta/muse-ember-1.1:free')
  assert.equal(kiloShortId('meta/muse-ember-1.1:free'), 'meta/muse-ember-1.1:free')
  assert.equal(kiloModelInfo('kilo/kilo-auto/free').id, 'kilo-auto/free')
})
