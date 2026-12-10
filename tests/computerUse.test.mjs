import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { writeFileSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { win32Worker, uiWorker } from '../src/main/desktop/win32Worker.ts'

const parseRes = (v) => (typeof v === 'string' ? JSON.parse(v) : v)
const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms))

test('win32Worker يقلع ويقرأ أبعاد الشاشة وموقع الماوس ويستعرض النوافذ المفتوحة على ويندوز', async () => {
  const LIVE_TIMEOUT = 30000
  try {
    const cursor = await win32Worker.call('cursor', {}, LIVE_TIMEOUT)
    assert.equal(cursor.ok, true)
    assert.ok(typeof cursor.screenW === 'number' && cursor.screenW >= 640, `عرض الشاشة: ${cursor.screenW}`)
    assert.ok(typeof cursor.screenH === 'number' && cursor.screenH >= 480, `طول الشاشة: ${cursor.screenH}`)
    assert.ok(typeof cursor.x === 'number', `موقع الماوس X: ${cursor.x}`)
    assert.ok(typeof cursor.y === 'number', `موقع الماوس Y: ${cursor.y}`)

    const wins = await win32Worker.call('windows', {}, LIVE_TIMEOUT)
    assert.equal(wins.ok, true)
    assert.ok(Array.isArray(wins.windows), 'قائمة النوافذ مصفوفة')

    const hit = await win32Worker.call('hitTest', { x: 400, y: 300 }, LIVE_TIMEOUT)
    assert.equal(hit.ok, true)

    const ui = await win32Worker.call('inspectUi', { maxItems: 15 }, LIVE_TIMEOUT)
    assert.equal(ui.ok, true)
    assert.ok(Array.isArray(ui.elements), 'قائمة العناصر التفاعلية مصفوفة')
    for (const el of ui.elements) {
      assert.equal(typeof el.role, 'string')
      assert.equal(typeof el.enabled, 'boolean', `enabled لـ ${el.role}`)
      assert.equal(typeof el.invoke, 'boolean', `invoke لـ ${el.role}`)
      assert.equal(typeof el.setValue, 'boolean', `setValue لـ ${el.role}`)
    }

    const target = await win32Worker.call('findTarget', { query: 'nonexistent-ui-element-xyz' }, LIVE_TIMEOUT)
    assert.equal(target.ok, true)
  } finally {
    win32Worker.destroy()
  }
})

test('العمليات المباشرة على عنصر غائب تعيد حالة واضحة ولا تنفذ بديلاً', async () => {
  const LIVE_TIMEOUT = 30000
  try {
    const missing = 'nonexistent-ui-element-xyz-12345'
    const state = await uiWorker.call('elementState', { query: missing }, LIVE_TIMEOUT)
    assert.equal(state.ok, true)
    const st = typeof state.state === 'string' ? JSON.parse(state.state) : state.state
    assert.equal(st.found, false)

    const inv = await uiWorker.call('invokeTarget', { query: missing, expectedX: -1, expectedY: -1 }, LIVE_TIMEOUT)
    assert.equal(inv.ok, true)
    const invRes = typeof inv.result === 'string' ? JSON.parse(inv.result) : inv.result
    assert.equal(invRes.status, 'notfound')

    const set = await uiWorker.call('setValueTarget', { query: missing, text: 'قيمة اختبار', expectedX: -1, expectedY: -1 }, LIVE_TIMEOUT)
    assert.equal(set.ok, true)
    const setRes = typeof set.result === 'string' ? JSON.parse(set.result) : set.result
    assert.equal(setRes.status, 'notfound')

    const cur = await uiWorker.call('cursor', {}, LIVE_TIMEOUT)
    assert.equal(cur.ok, true)
  } finally {
    uiWorker.destroy()
  }
})

test('تفعيل وتعيين مباشران على نافذة اختبار حقيقية: أثر مرة واحدة وقيمة عربية موثقة', async () => {
  const LIVE_TIMEOUT = 60000
  const ps1 = join(tmpdir(), `nt-direct-harness-${process.pid}.ps1`)
  const harnessSrc = [
    'Add-Type -AssemblyName System.Windows.Forms',
    '$form = New-Object System.Windows.Forms.Form',
    "$form.Text = 'NT Direct Test'",
    '$form.Width = 520; $form.Height = 280',
    '$button = New-Object System.Windows.Forms.Button',
    "$button.Text = 'NextTest'; $button.AccessibleName = 'NextTest'",
    '$button.Location = New-Object System.Drawing.Point(30, 30); $button.Width = 160; $button.Height = 40',
    '$script:count = 0',
    '$button.Add_Click({ $script:count++; $form.Text = "NT Direct Test Count$($script:count)" })',
    '$textbox = New-Object System.Windows.Forms.TextBox',
    "$textbox.AccessibleName = 'MyField'",
    '$textbox.Location = New-Object System.Drawing.Point(30, 110); $textbox.Width = 300',
    '$form.Controls.Add($button); $form.Controls.Add($textbox)',
    '[void]$form.ShowDialog()',
    ''
  ].join('\n')
  writeFileSync(ps1, '\uFEFF' + harnessSrc, 'utf8')
  const harness = spawn('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', ps1], { stdio: 'ignore', windowsHide: false })
  try {
    let focused = false
    for (let i = 0; i < 16 && !focused; i++) {
      await sleepMs(500)
      const fw = await win32Worker.call('focusWindow', { query: 'NT Direct Test', maximize: false }, LIVE_TIMEOUT)
      focused = !!fw.focused
    }
    assert.ok(focused, 'نافذة الاختبار لم تظهر ولم تتركز')

    const refocus = async () => {
      await win32Worker.call('focusWindow', { query: 'NT Direct Test', maximize: false }, LIVE_TIMEOUT)
    }
    let inv = null
    for (let attempt = 0; attempt < 6 && !inv; attempt++) {
      await refocus()
      const r = parseRes((await uiWorker.call('invokeTarget', { query: 'NextTest', expectedX: -1, expectedY: -1 }, LIVE_TIMEOUT)).result)
      if (r.status === 'invoked') inv = r
      else await sleepMs(300)
    }
    assert.ok(inv, 'تعذّر تفعيل الزر رغم إعادة التركيز')
    const countOf = (t) => {
      const m = /Count(\d+)$/.exec(String(t ?? ''))
      return m ? Number(m[1]) : 0
    }
    assert.equal(countOf(inv.fgAfter), countOf(inv.fgBefore) + 1, `ازداد العدّاد مرة واحدة فقط: ${inv.fgBefore} -> ${inv.fgAfter}`)

    let set = null
    for (let attempt = 0; attempt < 6 && !set; attempt++) {
      await refocus()
      const r = parseRes((await uiWorker.call('setValueTarget', { query: 'MyField', text: 'عربي مباشر', expectedX: -1, expectedY: -1 }, LIVE_TIMEOUT)).result)
      if (r.status === 'set') set = r
      else await sleepMs(300)
    }
    assert.ok(set, 'تعذّر تعيين القيمة رغم إعادة التركيز')
    assert.equal(set.verified, true)
    assert.equal(set.readBack, 'عربي مباشر')

    await refocus()
    const stale = parseRes((await uiWorker.call('invokeTarget', { query: 'NextTest', expectedX: 5, expectedY: 5 }, LIVE_TIMEOUT)).result)
    assert.equal(stale.status, 'stale')
  } finally {
    try { harness.kill() } catch {}
    try { unlinkSync(ps1) } catch {}
    win32Worker.destroy()
    uiWorker.destroy()
  }
})
