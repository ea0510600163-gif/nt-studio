import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

test('الدفعة تدعم التأخير والتكرار والوضع السريع مع تنبيه القص', () => {
  const controller = read('src/main/desktop/controller.ts')
  assert.match(controller, /sub\.delay_ms/)
  assert.match(controller, /sub\.repeat/)
  assert.match(controller, /repeat_gap_ms/)
  assert.match(controller, /sub\.fast \?\? input\.fast/)
  assert.match(controller, /truncatedNote/)
  assert.match(controller, /!input\.fast/)
})

test('repeat_click مسجل كفعل نقر حقيقي في كل الطبقات', () => {
  assert.match(read('src/shared/types.ts'), /'repeat_click'/)
  assert.match(read('src/main/desktop/hudRules.ts'), /'repeat_click'/)
  assert.match(read('src/main/tools/computer.ts'), /'repeat_click'/)
  assert.match(read('src/main/desktop/controller.ts'), /case 'repeat_click': \{/)
  assert.match(read('src/renderer/lib/toolMeta.tsx'), /repeat_click/)
})

test('السحب متعدد النقاط موصول من المخطط إلى المحرك', () => {
  assert.match(read('src/main/tools/computer.ts'), /path:\s*\{/)
  assert.match(read('src/main/desktop/controller.ts'), /dragPathPoints/)
  assert.match(read('src/main/desktop/controller.ts'), /input\.path/)
  const script = read('src/main/desktop/workerScript.ts')
  assert.match(script, /DragPathPoints/)
  assert.match(script, /"dragPathPoints"/)
  assert.match(script, /RestoreIfStillAt\(xs\[xs\.Length - 1\]/)
})

test('الدليل يوجّه النموذج للدفعات الاحترافية السريعة', () => {
  assert.match(read('src/main/agent/agentPrompt.ts'), /fast:true/)
  assert.match(read('src/main/tools/computer.ts'), /strongly preferred/)
})

test('zoom سريع بلا مسح UIA متزامن ومعه خريطة ألوان بمراكز دقيقة', () => {
  const controller = read('src/main/desktop/controller.ts')
  assert.doesNotMatch(controller, /await this\.inspectUiElements\(45, \[x1, y1, x2, y2\]\)/)
  assert.match(controller, /خريطة ألوان المنطقة/)
  assert.match(controller, /uiCacheEls/)
})

test('طلب واحد لعدة مناطق وعدة نقاط: zoom متعدد وتسلسلات تحريك ونقر', () => {
  const controller = read('src/main/desktop/controller.ts')
  assert.match(controller, /zoomRegionsShot/)
  assert.match(controller, /input\.regions/)
  assert.match(controller, /case 'move_sequence': \{/)
  assert.match(controller, /case 'click_sequence': \{/)
  assert.match(read('src/main/tools/computer.ts'), /move_sequence/)
  assert.match(read('src/main/tools/computer.ts'), /click_sequence/)
  assert.match(read('src/main/tools/computer.ts'), /regions:\s*\{/)
  assert.match(read('src/shared/types.ts'), /'click_sequence'/)
})

test('mouse_move الافتراضية تعيد استعمال اللقطة والسحب السريع أقصر', () => {
  const controller = read('src/main/desktop/controller.ts')
  assert.match(controller, /reuseLastShot = true/)
  assert.match(controller, /input\.fast \? 260/)
})
