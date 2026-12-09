import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildDeepAiHeaders,
  deepAiModel,
  deepAiModelInfo,
  machineDigest,
  parseDeepAiAccount,
  parseDeepAiEntries
} from '../src/main/env/deepaiLink.ts'
import { resolveHeaderTemplates } from '../src/shared/endpoint.ts'

const account = JSON.stringify({ apiKey: 'test-key-123', username: 'tester', isPro: false })

const catalog = JSON.stringify({
  accountId: 'acc_fixture',
  models: [
    { id: 'glm-5.3-flash', name: 'GLM 5.3 Flash', reasoning: true, input: ['text', 'image'], contextWindow: 320000, maxTokens: 131072, premier: false, theosPerRequest: '0' },
    { id: 'claude-fable-5-2', name: 'Claude Fable 5.2', reasoning: true, input: ['text', 'image'], contextWindow: 320000, maxTokens: 131072, premier: true, theosPerRequest: '20' },
    { id: 'glyph-cluster', name: 'Glyph Cluster', reasoning: true, input: ['text'], contextWindow: 256000, maxTokens: 131072, premier: false, theosPerRequest: '0' },
    { id: 'glm-5.3-flash', name: 'duplicate', premier: true, theosPerRequest: '5' }
  ]
})

test('حساب DeepAI يُقرأ من JSON محلي ولا يُقبل بلا مفتاح', () => {
  assert.deepEqual(parseDeepAiAccount(account), { apiKey: 'test-key-123', username: 'tester', isPro: false })
  assert.equal(parseDeepAiAccount('{}'), null)
  assert.equal(parseDeepAiAccount('not json'), null)
  assert.equal(parseDeepAiAccount(JSON.stringify({ apiKey: '  ' })), null)
})

test('كتالوج DeepAI يميّز Models المجانية من Theos ويكمل الحقول الناقصة', () => {
  const entries = parseDeepAiEntries(catalog)
  assert.equal(entries.length, 3)
  const flash = entries.find((m) => m.id === 'glm-5.3-flash')
  assert.equal(flash.free, true)
  assert.equal(flash.vision, true)
  assert.equal(flash.contextWindow, 320000)
  const premier = entries.find((m) => m.id === 'claude-fable-5-2')
  assert.equal(premier.free, false)
  const glyph = entries.find((m) => m.id === 'glyph-cluster')
  assert.equal(glyph.vision, false)
  assert.deepEqual(parseDeepAiEntries('broken'), [])
  assert.equal(parseDeepAiEntries(JSON.stringify({ models: [{ name: 'no id' }] })).length, 0)
})

test('نموذج DeepAI المحلي يحمل الاسم والقدرات، والمجاني بسعر صفر', () => {
  const [flash, premier] = parseDeepAiEntries(catalog)
  assert.deepEqual(deepAiModel(flash), { id: 'glm-5.3-flash', name: 'GLM 5.3 Flash', free: true, vision: true, contextWindow: 320000, maxOutput: 131072 })
  const info = deepAiModelInfo(flash)
  assert.equal(info.apiStyle, 'openai')
  assert.equal(info.tools, true)
  assert.deepEqual(info.cost, { input: 0, output: 0 })
  assert.equal(deepAiModelInfo(premier).cost, undefined)
})

test('بصمة الجهاز sha256 ثابتة وغير حساسة لحالة الأحرف', () => {
  const digest = machineDigest('ABC-123')
  assert.match(digest, /^[0-9a-f]{64}$/)
  assert.equal(digest, machineDigest('abc-123'))
  assert.notEqual(digest, machineDigest('abc-124'))
})

test('ترويسات DeepAI لا تحتوي مفتاحاً حقيقياً بل قالباً يُستبدل وقت الطلب', () => {
  const headers = buildDeepAiHeaders({ machine: 'machine-hex', instance: 'instance-hex' })
  assert.equal(headers['Api-Key'], '{apiKey}')
  assert.equal(headers['X-DeepAI-Code-Theos'], '9')
  assert.equal(headers['X-DeepAI-Code-Machine'], 'machine-hex')
  assert.equal(headers['X-DeepAI-Code-Instance'], 'instance-hex')
  assert.equal(JSON.stringify(headers).includes('test-key-123'), false)
})

test('قالب الترويسات يستبدل {apiKey} فقط ويحفظ بقية القيم', () => {
  assert.deepEqual(
    resolveHeaderTemplates({ 'Api-Key': '{apiKey}', 'X-Lane': '9', 'X-Pair': 'a-{apiKey}-b' }, 'secret'),
    { 'Api-Key': 'secret', 'X-Lane': '9', 'X-Pair': 'a-secret-b' }
  )
  assert.deepEqual(resolveHeaderTemplates(undefined, 'secret'), {})
  assert.deepEqual(resolveHeaderTemplates({ 'Api-Key': '{apiKey}' }, ''), { 'Api-Key': '' })
})
