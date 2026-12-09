import { test } from 'node:test'
import assert from 'node:assert/strict'

const { contextTokensOf, dropStaleImages } = await import(new URL('../src/main/agent/context.ts', import.meta.url).href)

test('استهلاك السياق يجمع الإدخال العادي + الكاش المقروء + الكاش المكتوب', () => {
  assert.equal(contextTokensOf({ input: 100, output: 20 }), 100)
  assert.equal(contextTokensOf({ input: 100, output: 20, cachedRead: 900 }), 1000)
  assert.equal(contextTokensOf({ input: 100, output: 20, cachedRead: 900, cacheWrite: 50 }), 1050)
})

test('dropStaleImages يحتفظ بآخر صورتين فقط عبر كل أنواع الكتل', () => {
  const img = (data) => ({ type: 'image', mediaType: 'image/jpeg', data })
  const msgs = [
    { role: 'user', content: [{ type: 'text', text: 'ابدأ' }, img('old-user-shot')] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'a', content: 'نتيجة', images: [{ mediaType: 'image/jpeg', data: 'shot1' }] }] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'b', content: 'نتيجة', images: [{ mediaType: 'image/jpeg', data: 'shot2' }] }] }
  ]
  assert.equal(dropStaleImages(msgs), true)
  assert.deepEqual(msgs[0].content[1], { type: 'text', text: '[لقطة قديمة حُذفت من السياق]' })
  assert.equal(msgs[1].content[0].images[0].data, 'shot1')
  assert.equal(msgs[2].content[0].images[0].data, 'shot2')
  assert.equal(dropStaleImages(msgs), false)
})

test('قيم غائبة أو سالبة لا تُنقص الاستهلاك', () => {
  assert.equal(contextTokensOf({ input: 0, output: 0 }), 0)
  assert.equal(contextTokensOf({ input: -5, output: 0, cachedRead: -2 }), 0)
})
