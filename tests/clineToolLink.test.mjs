import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseClineLine, parseClineModels } from '../src/main/env/clineToolLink.ts'

const providers = JSON.stringify({
  version: 1,
  lastUsedProvider: 'groq',
  providers: {
    openaiCompatible: { settings: { provider: 'openai-compatible', model: 'custom-model-1' } },
    groq: { settings: { provider: 'groq', model: 'llama-3.3-70b' } },
    cline: { settings: { provider: 'cline', model: 'cline-model-x' } },
    noModel: { settings: { provider: 'sap', timeout: 10 } }
  }
})

test('نماذج Cline من إعداداتها مع تقديم المستخدم الأخير', () => {
  assert.deepEqual(parseClineModels(providers), ['llama-3.3-70b', 'custom-model-1', 'cline-model-x'])
  assert.deepEqual(parseClineModels('broken'), [])
})

test('أسطر NDJSON: نتيجة نهائية وأحداث نصية وأخطاء', () => {
  assert.deepEqual(parseClineLine('{"ts":"t","type":"run_result","finishReason":"completed","text":"final answer"}'), { kind: 'result', text: 'final answer' })
  assert.deepEqual(parseClineLine('{"type":"agent_event","event":{"type":"content_update","text":"Hel"}}'), { kind: 'text', text: 'Hel' })
  assert.deepEqual(parseClineLine('{"type":"agent_event","event":{"type":"reasoning","text":"thinking"}}'), { kind: 'thinking', text: 'thinking' })
  assert.deepEqual(parseClineLine('{"type":"error","message":"boom"}'), { kind: 'error', text: 'boom' })
  assert.deepEqual(parseClineLine('plain text line'), { kind: 'ignore' })
  assert.deepEqual(parseClineLine('{"type":"hook_event"}'), { kind: 'ignore' })
})
