import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hudShouldShow } from '../src/main/desktop/hudRules.ts'

test('hudShouldShow: يظهر مباشرة عند خروج الاستوديو من المقدمة', () => {
  assert.equal(hudShouldShow(false, false), true)
})

test('hudShouldShow: يبقى ظاهراً داخل الاستوديو طالما جلسة التحكم تعمل', () => {
  assert.equal(hudShouldShow(true, true), true)
  assert.equal(hudShouldShow(false, true), true)
})

test('hudShouldShow: يختفي عند استعادة التركيز على الاستوديو بلا جلسة نشطة', () => {
  assert.equal(hudShouldShow(true, false), false)
})
