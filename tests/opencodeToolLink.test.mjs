import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildModelSwitchBody,
  extractAssistantText,
  extractRetryError,
  extractUsage,
  isFreeToolModel,
  parseOpencodeModelLines,
  parseServiceRegistration,
  splitToolModel,
  toolModelInfo
} from '../src/main/env/opencodeToolLink.ts'

test('قائمة نماذج الأداة تلتقط المدمج وDeepSeek وتستبعد المخصّصة', () => {
  const text = ['opencode/big-pickle', 'opencode/muse-ember-1.1-free', 'zen-router/big-pickle', 'opencode/big-pickle', 'deepseek/deepseek-flash', 'chutes/some/model', 'deepseek/deepseek-v4-pro'].join('\n')
  assert.deepEqual(parseOpencodeModelLines(text), ['opencode/big-pickle', 'opencode/muse-ember-1.1-free', 'deepseek/deepseek-flash', 'deepseek/deepseek-v4-pro'])
  assert.deepEqual(parseOpencodeModelLines(''), [])
})

test('جسم تبديل نموذج الجلسة بالشكل الذي يقبله الخادم v2', () => {
  assert.deepEqual(buildModelSwitchBody('deepseek/deepseek-flash'), { model: { id: 'deepseek-flash', providerID: 'deepseek' } })
  assert.deepEqual(buildModelSwitchBody('opencode/muse-ember-1.1-free'), { model: { id: 'muse-ember-1.1-free', providerID: 'opencode' } })
})

test('تفكيك معرّف النموذج الكامل إلى مزوّد ونموذج', () => {
  assert.deepEqual(splitToolModel('opencode/muse-ember-1.1-free'), { providerID: 'opencode', modelID: 'muse-ember-1.1-free' })
  assert.deepEqual(splitToolModel('big-pickle'), { providerID: 'opencode', modelID: 'big-pickle' })
})

test('المجاني في نماذج الأداة: لاحقة free وbig-pickle', () => {
  assert.equal(isFreeToolModel('opencode/muse-ember-1.1-free'), true)
  assert.equal(isFreeToolModel('opencode/big-pickle'), true)
  assert.equal(isFreeToolModel('opencode/gpt-6.1-sol'), false)
})

test('معلومات نموذج الأداة تحمل التكلفة الصفرية للمجاني', () => {
  const free = toolModelInfo('opencode/muse-ember-1.1-free')
  assert.equal(free.id, 'opencode/muse-ember-1.1-free')
  assert.deepEqual(free.cost, { input: 0, output: 0 })
  assert.equal(free.tools, true)
  assert.equal(toolModelInfo('opencode/gpt-6.1-sol').cost, undefined)
})

test('استخراج نص المساعد من أشكال رسائل الأداة المختلفة', () => {
  assert.equal(extractAssistantText({ type: 'assistant', text: 'hello' }), 'hello')
  assert.equal(extractAssistantText({ type: 'assistant', payload: { text: 'streamed' } }), 'streamed')
  assert.equal(extractAssistantText({ type: 'assistant', parts: [{ type: 'text', text: 'a' }, { type: 'tool', text: 'b' }] }), 'ab')
  assert.equal(extractAssistantText({ type: 'user', payload: { text: 'mine' } }), 'mine')
  assert.equal(extractAssistantText(null), '')
  assert.equal(extractAssistantText('nope'), '')
})

test('استخراج الاستخدام من حقول الرموز المتنوعة', () => {
  assert.deepEqual(extractUsage({ tokens: { input: 5, output: 7 } }), { input: 5, output: 7 })
  assert.deepEqual(extractUsage({ usage: { prompt_tokens: 3, completion_tokens: 4 } }), { input: 3, output: 4 })
  assert.deepEqual(extractUsage({}), { input: 0, output: 0 })
})

test('استخراج نص المساعد من مصفوفة content مع تجاهل الاستدلال', () => {
  const msg = { type: 'assistant', content: [{ type: 'reasoning', text: 'thinking...' }, { type: 'text', text: 'Answer' }, { type: 'text', text: ' more' }] }
  assert.equal(extractAssistantText(msg), 'Answer more')
})

test('خطأ إعادة المحاولة (حصة مجانية) يُستخرج نصاً من رسالة المساعد', () => {
  const msg = { type: 'assistant', retry: { attempt: 2, error: { type: 'provider.rate-limit', message: 'Zen free quota is used up.', status: 429 } } }
  assert.equal(extractRetryError(msg), 'Zen free quota is used up.')
  assert.equal(extractRetryError({ type: 'assistant', content: [{ type: 'text', text: 'ok' }] }), null)
})

test('تسجيل الخدمة الخلفية يُقرأ بعنوان وكلمة مرور فقط', () => {
  assert.deepEqual(parseServiceRegistration(JSON.stringify({ id: 'x', version: '2.4.6', url: 'http://127.0.0.1:28894', pid: 1, password: 'pw-123' })), { url: 'http://127.0.0.1:28894', password: 'pw-123' })
  assert.equal(parseServiceRegistration('{}'), null)
  assert.equal(parseServiceRegistration('broken'), null)
  assert.equal(parseServiceRegistration(JSON.stringify({ url: 'http://127.0.0.1:1' })), null)
})
