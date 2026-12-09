import { test } from 'node:test'
import assert from 'node:assert/strict'
import { freeKiloModels, isFreeKiloModel, kiloModelInfo, parseKiloLine, parseKiloModelLines } from '../src/main/env/kiloToolLink.ts'

test('نماذج Kilo تُقرأ من قائمة الأداة والمجاني منها فقط يُعرض', () => {
  const text = ['kilo/meta/muse-ember-1.1:free', 'kilo/anthropic/claude-opus-4.7', 'kilo/kilo-auto/free', 'opencode/big-pickle', 'kilo/meta/muse-ember-1.1:free'].join('\n')
  assert.deepEqual(parseKiloModelLines(text), ['kilo/meta/muse-ember-1.1:free', 'kilo/anthropic/claude-opus-4.7', 'kilo/kilo-auto/free'])
  assert.deepEqual(freeKiloModels(parseKiloModelLines(text)), ['kilo/meta/muse-ember-1.1:free', 'kilo/kilo-auto/free'])
})

test('المجاني في Kilo: لاحقة :free ومسار auto المجاني', () => {
  assert.equal(isFreeKiloModel('kilo/meta/muse-ember-1.1:free'), true)
  assert.equal(isFreeKiloModel('kilo/kilo-auto/free'), true)
  assert.equal(isFreeKiloModel('kilo/anthropic/claude-opus-4.7'), false)
  assert.deepEqual(kiloModelInfo('kilo/meta/muse-ember-1.1:free').cost, { input: 0, output: 0 })
})

test('أحداث Kilo JSON: نص مجمع لكل جزء وأخطاء موثقة', () => {
  assert.deepEqual(parseKiloLine('{"type":"text","part":{"id":"prt_1","type":"text","text":"ok"}}'), { kind: 'text', partId: 'prt_1', text: 'ok' })
  assert.deepEqual(parseKiloLine('{"type":"reasoning","part":{"id":"prt_2","type":"reasoning","text":"hmm"}}'), { kind: 'thinking', partId: 'prt_2', text: 'hmm' })
  assert.deepEqual(parseKiloLine('{"type":"error","error":{"data":{"message":"Model not found"}}}'), { kind: 'error', text: 'Model not found' })
  assert.deepEqual(parseKiloLine('{"type":"step_start","part":{"type":"step-start"}}'), { kind: 'ignore' })
  assert.deepEqual(parseKiloLine('raw line'), { kind: 'ignore' })
})
