import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

test('لا توجد طبقة مؤشر افتراضي منفصلة — الروبوت هو مؤشر التحكم الوحيد', () => {
  assert.equal(existsSync(new URL('../src/main/desktop/agentCursor.ts', import.meta.url)), false)
  assert.equal(existsSync(new URL('../src/renderer/agentCursor.html', import.meta.url)), false)
  const controller = read('src/main/desktop/controller.ts')
  assert.doesNotMatch(controller, /agentCursor/)
  assert.match(controller, /floatingHud\.trackToPhysical/)
})

test('النقر والتمرير انتقال موثّق لحظي بلا نوم عند الهدف واستعادة مشروطة بعدم تدخل المستخدم', () => {
  const script = read('src/main/desktop/workerScript.ts')
  const clickBody = script.slice(script.indexOf('public static void Click'), script.indexOf('public static void MouseButton'))
  assert.match(clickBody, /TryMoveTo\(x, y\)/)
  assert.match(clickBody, /RestoreIfStillAt\(x, y, savedX, savedY\)/)
  assert.doesNotMatch(clickBody, /Thread\.Sleep\(18\)/)
  assert.doesNotMatch(clickBody, /SmoothMove/)
  const scrollBody = script.slice(script.indexOf('public static void Scroll'), script.indexOf('public static void DragPath'))
  assert.match(scrollBody, /RestoreIfStillAt\(x, y, savedX, savedY\)/)
  assert.doesNotMatch(scrollBody, /Thread\.Sleep\(18\)/)
  assert.match(script, /RestoreIfStillAt/)
  assert.match(script, /private static bool CursorAt/)
})

test('الحركة المنزلقة والسحب تتخليان فوراً إذا أمسك المستخدم الماوس', () => {
  const script = read('src/main/desktop/workerScript.ts')
  assert.match(script, /Math\.Abs\(now\.X - lastX\) > 12/)
  assert.match(script, /Math\.Abs\(now\.X - lastX\) > 14/)
  assert.match(script, /if \(!aborted\) RestoreIfStillAt/)
})

test('المتحكم يفحص السلطة والتركيز قبل الأثر الفيزيائي والكتابة', () => {
  const controller = read('src/main/desktop/controller.ts')
  assert.match(controller, /assertControl\(actionEpoch, signal\)/)
  assert.match(controller, /assertForegroundStable\(\)/)
  assert.match(controller, /epochAtEntry !== this\.inputEpoch/)
  assert.match(controller, /releasePromise/)
})

test('نافذة الروبوت تعود للنقر-المرور بعد اللمس ونبضها ثابت 16ms', () => {
  const hud = read('src/main/desktop/floatingHud.ts')
  assert.match(hud, /this\.hover = false/)
  assert.doesNotMatch(hud, /scaleFactor/)
  assert.match(hud, /render-process-gone/)
})
