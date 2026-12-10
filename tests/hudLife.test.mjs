import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ROBOT_POSES } from '../src/shared/types.ts'
import { HudConversation } from '../src/main/desktop/hudConversation.ts'
import { entryPoint, hudLayout, hudTipOffset, hudTrackingPose, actionUsesSystemCursor, virtualGlideMs, resolveContact, PET_HEIGHT } from '../src/main/desktop/hudRules.ts'

test('كل وضعية يختارها النموذج لها صورة PNG شفافة', () => {
  for (const name of ROBOT_POSES) {
    const data = readFileSync(new URL('../src/renderer/assets/robot/' + name + '.png', import.meta.url))
    assert.equal(data.toString('ascii', 1, 4), 'PNG')
    assert.equal(data[25], 6)
    assert.equal(data.readUInt32BE(16), 320)
    assert.equal(data.readUInt32BE(20), 320)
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
  assert.deepEqual(hudTipOffset('pen', false), { x: 41, y: 48 })
  assert.deepEqual(hudTipOffset('pen', true), { x: -41, y: 48 })
  assert.deepEqual(hudTipOffset('pointer', false), { x: 42, y: -2 })
  assert.deepEqual(hudTipOffset('pointer', true), { x: -42, y: -2 })
  assert.deepEqual(hudTipOffset('hero', false), { x: 24, y: 22 })
  assert.equal(hudTrackingPose('left_click_drag', ''), 'pen')
  assert.equal(hudTrackingPose('left_click', 'pen'), 'pen')
  assert.equal(hudTrackingPose('left_click', ''), 'pointer')
  assert.equal(hudTrackingPose('invoke_element', ''), 'pointer')
  assert.equal(hudTrackingPose('set_value', ''), 'pointer')
  assert.equal(hudTrackingPose('set_value', 'keyboard'), 'keyboard')
  assert.equal(hudTrackingPose('left_click', 'keyboard'), 'keyboard')
  assert.equal(hudTrackingPose('type', ''), '')
})

test('تصنيف مؤشر النظام يشمل الفعل الفيزيائي بلا إحداثيات ويستثني المباشر وmouse_move الافتراضي', () => {
  for (const kind of ['left_click', 'click', 'double_click', 'triple_click', 'right_click', 'middle_click', 'repeat_click', 'click_sequence', 'left_click_drag', 'drag', 'left_mouse_down', 'left_mouse_up', 'scroll']) {
    assert.equal(actionUsesSystemCursor(kind, false), true, kind)
    assert.equal(actionUsesSystemCursor(kind, true), true, kind)
  }
  assert.equal(actionUsesSystemCursor('type', true), true)
  assert.equal(actionUsesSystemCursor('type', false), false)
  assert.equal(actionUsesSystemCursor('mouse_move', true), false)
  assert.equal(actionUsesSystemCursor('mouse_move', false), false)
  assert.equal(actionUsesSystemCursor('move_sequence', true), false)
  for (const kind of ['invoke_element', 'set_value', 'wait_for', 'key', 'hold_key', 'screenshot', 'cursor_position']) {
    assert.equal(actionUsesSystemCursor(kind, true), false, kind)
  }
})

test('جهة التلامس تُحفظ للمقطع وتتجه للداخل عند الحواف', () => {
  const work = { x: 0, y: 0, width: 1366, height: 738 }
  const rightward = resolveContact({ x: 900, y: 300 }, { x: 400, y: 300 }, 'pointer', work)
  assert.equal(rightward.flipped, false)
  assert.deepEqual(rightward.center, { x: 858, y: 302 })
  const leftward = resolveContact({ x: 500, y: 300 }, { x: 900, y: 300 }, 'pointer', work)
  assert.equal(leftward.flipped, true)
  assert.deepEqual(leftward.center, { x: 542, y: 302 })
  const nearLeft = resolveContact({ x: 20, y: 300 }, { x: 10, y: 320 }, 'pointer', work)
  assert.equal(nearLeft.flipped, true)
  assert.equal(nearLeft.center.x, 62)
  const nearRight = resolveContact({ x: 1346, y: 300 }, { x: 1360, y: 320 }, 'pointer', work)
  assert.equal(nearRight.flipped, false)
  assert.equal(nearRight.center.x, 1304)
  for (const pose of ['pointer', 'pen']) {
    const tip = { x: 640, y: 360 }
    for (const from of [{ x: 100, y: 360 }, { x: 1200, y: 360 }, { x: 640, y: 100 }]) {
      const r = resolveContact(tip, from, pose, work)
      assert.deepEqual({ x: r.center.x + r.offset.x, y: r.center.y + r.offset.y }, tip)
    }
  }
})

test('مدة الانزلاق الافتراضي تتناسب مع المسافة وتقف عند حد أعلى', () => {
  assert.ok(virtualGlideMs(0, 0, 0, 0) >= 90)
  const near = virtualGlideMs(0, 0, 10, 10)
  const far = virtualGlideMs(0, 0, 900, 600)
  assert.ok(near < far)
  assert.ok(far <= 480)
  assert.ok(virtualGlideMs(0, 0, 5000, 5000) <= 480)
})

test('نقطة اللمس تبقى مرجع التموضع في الاتجاهين: العكس ينفي الإزاحة الأفقية فقط', () => {
  for (const pose of ['pen', 'pointer']) {
    const normal = hudTipOffset(pose, false)
    const flipped = hudTipOffset(pose, true)
    assert.equal(flipped.x, -normal.x)
    assert.equal(flipped.y, normal.y)
  }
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

test('جهة اليد المنعكسة تصل للعرض وCleanup التلامس لا يعتمد على CSS وحده', () => {
  const hud = readFileSync(new URL('../src/main/desktop/floatingHud.ts', import.meta.url), 'utf8')
  assert.match(hud, /contactFlipped/)
  assert.match(hud, /face: reach/)
  assert.match(hud, /pendingTouch/)
  assert.match(hud, /chat\.status === 'acting'/)
  const overlay = readFileSync(new URL('../src/renderer/components/computer/HudOverlay.tsx', import.meta.url), 'utf8')
  assert.match(overlay, /motion\.face/)
  assert.match(overlay, /setTimeout\(\(\) => setTouch\(null\), 550\)/)
  const controller = readFileSync(new URL('../src/main/desktop/controller.ts', import.meta.url), 'utf8')
  assert.match(controller, /inputEpoch/)
  assert.match(controller, /'dragPath'/)
  assert.doesNotMatch(controller, /dragSegments/)
  assert.match(controller, /actionUsesSystemCursor\(kind, !!target\)/)
  assert.doesNotMatch(controller, /win32Worker\.call<any>\('drag'/)
  assert.doesNotMatch(controller, /'keyboard'\), \{\n        method,\n        usesSystemCursor: false,\n        verified: directVerified/)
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
