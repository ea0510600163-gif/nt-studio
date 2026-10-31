import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lastUserRequest, originOf } from '../src/main/agent/context.ts'

const msg = (role, blocks, at) => ({ role, content: blocks, at })
const COMPACTION_TEXT = '[ملخص تلقائي لما سبق — ضُغط السياق]\nالمحتوى'

test('lastUserRequest يحدد آخر طلب ويجمع نصّه وصوره', () => {
  const msgs = [
    msg('user', [{ type: 'text', text: 'الطلب الأول' }], 1),
    msg('assistant', [{ type: 'text', text: 'الجواب الأول' }], 2),
    msg('user', [
      { type: 'text', text: 'الطلب الثاني' },
      { type: 'image', mediaType: 'image/png', data: 'AAA' }
    ], 3),
    msg('assistant', [{ type: 'text', text: 'جواب ثانٍ' }], 4)
  ]
  const req = lastUserRequest(msgs)
  assert.equal(req.index, 2)
  assert.equal(req.text, 'الطلب الثاني')
  assert.deepEqual(req.images, [{ mediaType: 'image/png', data: 'AAA' }])
})

test('lastUserRequest يعيد null بلا طلب في السجل', () => {
  assert.equal(lastUserRequest([msg('assistant', [{ type: 'text', text: 'جواب' }], 1)]), null)
  assert.equal(lastUserRequest([]), null)
})

test('إعادة التوليد تقطع السجل عند آخر طلب فتبقى الرسائل السابقة له', () => {
  const msgs = [
    msg('user', [{ type: 'text', text: 'أول' }], 1),
    msg('assistant', [{ type: 'text', text: 'رد' }], 2),
    msg('user', [{ type: 'text', text: 'ثانٍ' }], 3),
    msg('assistant', [{ type: 'text', text: 'رد2' }], 4)
  ]
  const req = lastUserRequest(msgs)
  const kept = msgs.slice(0, req.index)
  assert.deepEqual(kept.map((m) => m.content[0].text), ['أول', 'رد'])
  assert.equal(req.text, 'ثانٍ')
})

test('lastUserRequest يتخطّى نتائج الأدوات ورسائل النظام والتلخيص ويأخذ آخر طلب بشري', () => {
  const msgs = [
    { role: 'user', origin: 'human', content: [{ type: 'text', text: 'الطلب البشري' }], at: 1 },
    msg('assistant', [{ type: 'tool_use', id: 't1', name: 'read_file', input: {} }], 2),
    { role: 'user', origin: 'tool', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'نتيجة' }], at: 3 },
    { role: 'user', origin: 'system', content: [{ type: 'text', text: 'تنبيه النظام' }], at: 4 },
    { role: 'user', origin: 'compaction', content: [{ type: 'text', text: 'ملخص' }], at: 5 },
    msg('assistant', [{ type: 'text', text: 'جواب' }], 6)
  ]
  const req = lastUserRequest(msgs)
  assert.equal(req.index, 0)
  assert.equal(req.text, 'الطلب البشري')
})

test('الرسالة القديمة بلا origin تُستنتج من محتواها', () => {
  const human = msg('user', [{ type: 'text', text: 'طلب قديم' }], 1)
  const tool = msg('user', [{ type: 'tool_result', tool_use_id: 't1', content: 'نتيجة' }], 2)
  const compaction = msg('user', [{ type: 'text', text: COMPACTION_TEXT }], 3)
  assert.equal(originOf(human), 'human')
  assert.equal(originOf(tool), 'tool')
  assert.equal(originOf(compaction), 'compaction')
  assert.equal(lastUserRequest([human, tool, compaction]).index, 0)
})

test('origin الصريح يتقدم على الاستنتاج من المحتوى', () => {
  const taggedSystem = { role: 'user', origin: 'system', content: [{ type: 'text', text: 'نص عادي' }] }
  assert.equal(originOf(taggedSystem), 'system')
  assert.equal(lastUserRequest([taggedSystem]), null)
})

test('رسائل النظام القديمة بلا origin تُصنف system ولا تُعامل كطلب مستخدم', () => {
  const human = msg('user', [{ type: 'text', text: 'طلب حقيقي' }], 1)
  const takeover = msg('user', [{ type: 'text', text: 'The human has taken over and made changes.' }], 2)
  const truncated = msg('user', [{ type: 'text', text: 'قُطع ردك عند حد الإخراج قبل اكتماله.' }], 3)
  const empty = msg('user', [{ type: 'text', text: 'ردّك السابق كان فارغاً. تابع العمل.' }], 4)
  assert.equal(originOf(takeover), 'system')
  assert.equal(originOf(truncated), 'system')
  assert.equal(originOf(empty), 'system')
  const req = lastUserRequest([human, takeover, truncated, empty])
  assert.equal(req.index, 0)
  assert.equal(req.text, 'طلب حقيقي')
})
