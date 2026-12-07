import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hudShouldShow } from '../src/main/desktop/hudRules.ts'

test('hudShouldShow: يظهر مباشرة عند خروج الاستوديو من المقدمة', () => {
  assert.equal(hudShouldShow(false), true)
})

test('hudShouldShow: يختفي عند استعادة التركيز على الاستوديو', () => {
  assert.equal(hudShouldShow(true), false)
})
