import { test } from 'node:test'
import assert from 'node:assert/strict'
import { externalUrlVerdict } from '../src/main/util/externalUrl.ts'

test('https مسموح دائماً', () => {
  assert.deepEqual(externalUrlVerdict('https://example.com/a?b=1'), { ok: true, url: 'https://example.com/a?b=1' })
})

test('http مسموح لأي مضيف (يُفتح في المتصفح الافتراضي)', () => {
  assert.equal(externalUrlVerdict('http://localhost:3000/x').ok, true)
  assert.equal(externalUrlVerdict('http://127.0.0.1:8080/').ok, true)
  assert.equal(externalUrlVerdict('http://example.com/').ok, true)
})

test('بروتوكولات ms-* مسموحة (تفتح معالج ويندوز المرئي)', () => {
  assert.deepEqual(externalUrlVerdict('ms-settings:display'), { ok: true, url: 'ms-settings:display' })
  assert.equal(externalUrlVerdict('ms-clock:').ok, true)
})

test('البروتوكولات الأخرى والروابط المشوّهة مرفوضة', () => {
  for (const raw of ['file:///C:/Windows/system.ini', 'javascript:alert(1)', 'vscode://file/x', 'data:text/plain,hi', 'not a url', '']) {
    assert.equal(externalUrlVerdict(raw).ok, false, raw)
  }
})
