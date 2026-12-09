import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ROBOT_POSES } from '../src/shared/types.ts'
import { HudConversation } from '../src/main/desktop/hudConversation.ts'
import { entryPoint, hudLayout, hudTipOffset, hudTrackingPose, PET_HEIGHT } from '../src/main/desktop/hudRules.ts'

test('كل وضعية يختارها النموذج لها صورة PNG شفافة', () => {
  for (const name of ROBOT_POSES) {
    const data = readFileSync(new URL('../src/renderer/assets/robot/' + name + '.png', import.meta.url))
    assert.equal(data.toString('ascii', 1, 4), 'PNG')
    assert.equal(data[25], 6)
  }
})

test('فتح الترس أو تمديد الرد يحفظ مكان الجسم عبر حواف الشاشة', () => {
  const work = { x: -400, y: 34, width: 1200, height: 820 }
  for (const x of [-400, 175, 795]) for (const y of [34, 285, 644, 850]) {
    const point = { x, y }
    const anchor = ({ bounds, centerX, panelBelow }) => [bounds.x + centerX, bounds.y + (panelBelow ? 0 : bounds.height - PET_HEIGHT)]
    const folded = hudLayout(work, point, 0)
    for (const height of [34, 76, 220]) {
      const open = hudLayout(work, point, height)
      assert.deepEqual(anchor(open), anchor(folded))
      assert.ok(open.bounds.x >= work.x && open.bounds.y >= work.y)
      assert.ok(open.bounds.x + open.bounds.width <= work.x + work.width)
      assert.ok(open.bounds.y + open.bounds.height <= work.y + work.height)
    }
  }
})

test('رأس القلم واليد عند نقطة النقر مع انعكاس الاتجاه اليساري', () => {
  assert.deepEqual(hudTipOffset('pen', false), { x: -12, y: 51 })
  assert.deepEqual(hudTipOffset('pen', true), { x: 12, y: 51 })
  assert.deepEqual(hudTipOffset('pointer', false), { x: 41, y: -4 })
  assert.deepEqual(hudTipOffset('pointer', true), { x: -41, y: -4 })
  assert.deepEqual(hudTipOffset('hero', false), { x: 24, y: 22 })
  assert.equal(hudTrackingPose('left_click_drag', ''), 'pen')
  assert.equal(hudTrackingPose('left_click', 'pen'), 'pen')
  assert.equal(hudTrackingPose('left_click', ''), 'pointer')
  assert.equal(hudTrackingPose('type', ''), '')
})

test('الوصول لحواف الشاشة أثناء التتبع يبقي النافذة داخل مساحة العمل', () => {
  const work = { x: 0, y: 0, width: 1366, height: 738 }
  for (const point of [{ x: 1366, y: 300 }, { x: 0, y: 300 }, { x: 1366, y: 738 }]) {
    const { bounds, centerX } = hudLayout(work, point, 0, true)
    assert.ok(bounds.x >= work.x && bounds.y >= work.y)
    assert.ok(bounds.x + bounds.width <= work.x + work.width)
    assert.ok(bounds.y + bounds.height <= work.y + work.height)
    assert.ok(centerX >= 0 && centerX <= bounds.width)
  }
})

test('دخول الروبوت يمر بمنتصف الشاشة ويعود إلى مكان المستخدم', () => {
  const work = { x: 0, y: 20, width: 1440, height: 900 }
  const home = { x: 170, y: 650 }
  assert.ok(entryPoint(work, home, 0).x > work.width)
  assert.equal(entryPoint(work, home, 0.6).x, work.width / 2)
  const end = entryPoint(work, home, 1)
  assert.ok(Math.hypot(end.x - home.x, end.y - home.y) < 0.01)
})

test('يبقى السؤال موجهاً للجلسة المالكة حتى الرد ويحفظ النص الكامل عند الانتهاء', () => {
  const chat = new HudConversation()
  const add = e => chat.apply({ sessionId: 'a', ...e }, 'a')
  add({ t: 'text_reset' })
  add({ t: 'text_delta', text: 'أفتح ' })
  add({ t: 'text_delta', text: 'الرسام' })
  assert.equal(chat.message, 'أفتح الرسام')
  add({ t: 'ask', askId: 'q1', question: 'أي لون؟' })
  add({ t: 'status', phase: 'waiting' })
  add({ t: 'ask', askId: 'q2', question: 'أي حجم؟' })
  assert.equal(add({ t: 'run_end', sessionId: 'b', reason: 'done' }), false)
  assert.deepEqual(chat.ask, ['q1', 'أي لون؟'])
  add({ t: 'ask_answered', askId: 'q1', value: 'أزرق' })
  assert.deepEqual(chat.ask, ['q2', 'أي حجم؟'])
  const final = 'أنجزت الرسم. '.repeat(90)
  add({ t: 'assistant_done', text: final })
  add({ t: 'run_end', reason: 'done' })
  assert.equal(chat.status, 'done')
  assert.equal(chat.message, final)
  assert.equal(chat.ask, undefined)
  const turn = chat.turn
  add({ t: 'text_reset' })
  assert.ok(chat.turn > turn)
  assert.equal(chat.message, '')
})

test('clear() يمسح النص والسؤال والحالة عند حذف الشات', () => {
  const chat = new HudConversation()
  const add = e => chat.apply({ sessionId: 'a', ...e }, 'a')
  add({ t: 'text_reset' })
  add({ t: 'text_delta', text: 'نص قديم باقٍ' })
  add({ t: 'ask', askId: 'q1', question: 'سؤال؟' })
  const turn = chat.turn
  chat.clear()
  assert.equal(chat.sessionId, '')
  assert.equal(chat.message, '')
  assert.equal(chat.activity, '')
  assert.equal(chat.tool, '')
  assert.equal(chat.ask, undefined)
  assert.equal(chat.status, 'idle')
  assert.equal(chat.isRunning, false)
  assert.ok(chat.turn > turn)
})
