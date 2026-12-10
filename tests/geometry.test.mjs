import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from '../src/main/desktop/geometry.ts'

test('الهندسة: نسبة الشاشة محفوظة ولا يتجاوز البعد الأطول الحد', () => {
  assert.deepEqual(G.fitLogical(1366, 768), { w: 1280, h: 720 })
  assert.deepEqual(G.fitLogical(1920, 1080), { w: 1280, h: 720 })
  assert.deepEqual(G.fitLogical(2560, 1440), { w: 1280, h: 720 })
  assert.deepEqual(G.fitLogical(1024, 768), { w: 1024, h: 768 })
  assert.deepEqual(G.fitLogical(3840, 1600), { w: 1280, h: 533 })
})

test('الهندسة: تحويل النقطة يستهدف المنتصف وبلا تجاوز ويدعم 1:1 والإحداثيات النسبية', () => {
  const L = { w: 1280, h: 720 }, S = { w: 1920, h: 1080 }
  const p = G.toPhysicalPoint(640, 360, L, S)
  assert.equal(p.physX, 960)
  assert.equal(p.physY, 540)
  const e = G.toPhysicalPoint(99999, -5, L, S)
  assert.equal(e.physX, 1919)
  assert.equal(e.physY, 0)
  const nativeScreen = { w: 1024, h: 768 }
  const nativePt = G.toPhysicalPoint(512, 384, nativeScreen, nativeScreen)
  assert.deepEqual([nativePt.physX, nativePt.physY], [512, 384])
  const normPt = G.toPhysicalPoint(0.5, 0.5, nativeScreen, nativeScreen)
  assert.deepEqual([normPt.physX, normPt.physY], [512, 384])
  const one = G.toPhysicalPoint(300, 200, { w: 1024, h: 768 }, { w: 1024, h: 768 })
  assert.deepEqual([one.physX, one.physY], [300, 200])
  const back = G.toLogicalPoint(960, 540, L, S)
  assert.deepEqual([back.x, back.y], [640, 360])
})

test('الهندسة: رسم مؤشر الماوس ومسطرة الحواف على BGRA وتحويل نقاط التكبير', () => {
  const w = 300, h = 200
  const buf = Buffer.alloc(w * h * 4, 0)
  G.drawCursorAndRulerOnBgra(buf, w, h, 150, 100)
  const centerIdx = (100 * w + 150) * 4
  assert.equal(buf[centerIdx], 255)
  assert.equal(buf[centerIdx + 1], 255)
  assert.equal(buf[centerIdx + 2], 255)
  const z = G.planZoom([100, 100, 300, 300], { w: 1280, h: 720 }, { w: 1280, h: 720 })
  const mapped = G.mapZoomPointToLogical(z.out.w / 2, z.out.h / 2, z)
  assert.deepEqual(mapped, { x: 200, y: 200 })
})

test('الهندسة: اختيار الشاشة الأساسية وحده بلا بديل عند الغياب', () => {
  const sources = [{ display_id: '2' }, { display_id: '1' }, { display_id: '3' }]
  assert.equal(G.pickPrimarySource(sources, '1'), sources[1])
  assert.equal(G.pickPrimarySource(sources, '9'), null)
  assert.equal(G.pickPrimarySource(sources, ''), null)
  assert.equal(G.pickPrimarySource([], '1'), null)
})

test('الهندسة: تحويل المنطقي والفيزيائي ذهاباً وعودة يبقى ضمن بكسلين عند القياسات الشائعة', () => {
  const logical = { w: 1280, h: 720 }
  const phys = { w: 1920, h: 1080 }
  for (const [x, y] of [[0, 0], [640, 360], [1279, 719], [1280, 720], [100, 700]]) {
    const p = G.toPhysicalPoint(x, y, logical, phys)
    const rt = G.toLogicalPoint(p.physX, p.physY, logical, phys)
    assert.ok(Math.abs(rt.x - x) <= 2, `x ${x} -> ${rt.x}`)
    assert.ok(Math.abs(rt.y - y) <= 2, `y ${y} -> ${rt.y}`)
  }
})

test('الهندسة: علامة اليد الوردية مستقلة عن صليب مؤشر النظام', () => {
  const w = 300, h = 200
  const buf = Buffer.alloc(w * h * 4, 0)
  G.drawCursorAndRulerOnBgra(buf, w, h, 60, 50, 220, 150)
  const cursorIdx = (50 * w + 60) * 4
  assert.deepEqual([buf[cursorIdx], buf[cursorIdx + 1], buf[cursorIdx + 2]], [255, 255, 255])
  const handCenter = (150 * w + 220) * 4
  assert.deepEqual([buf[handCenter], buf[handCenter + 1], buf[handCenter + 2]], [150, 45, 255])
  const corner = (141 * w + 211) * 4
  assert.deepEqual([buf[corner], buf[corner + 1], buf[corner + 2]], [150, 45, 255])
})

test('الهندسة: خطة التكبير', () => {
  const L = { w: 1280, h: 720 }, S = { w: 1920, h: 1080 }
  const z = G.planZoom([400, 300, 200, 100], L, S)
  assert.deepEqual(z.region, [200, 100, 400, 300])
  assert.deepEqual(z.crop, { x: 300, y: 150, width: 300, height: 300 })
  assert.deepEqual(z.out, { w: 600, h: 600 })
  const tiny = G.planZoom([100, 100, 101, 101], L, S)
  assert.ok(tiny.region[2] - tiny.region[0] >= 24)
  const full = G.planZoom([0, 0, 1280, 720], L, S)
  assert.deepEqual(full.out, { w: 1280, h: 720 })
  assert.ok(full.crop.x + full.crop.width <= S.w)
})
