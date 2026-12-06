import { test } from 'node:test'
import assert from 'node:assert/strict'

const { contextTokensOf } = await import(new URL('../src/main/agent/context.ts', import.meta.url).href)

test('استهلاك السياق يجمع الإدخال العادي + الكاش المقروء + الكاش المكتوب', () => {
  assert.equal(contextTokensOf({ input: 100, output: 20 }), 100)
  assert.equal(contextTokensOf({ input: 100, output: 20, cachedRead: 900 }), 1000)
  assert.equal(contextTokensOf({ input: 100, output: 20, cachedRead: 900, cacheWrite: 50 }), 1050)
})

test('قيم غائبة أو سالبة لا تُنقص الاستهلاك', () => {
  assert.equal(contextTokensOf({ input: 0, output: 0 }), 0)
  assert.equal(contextTokensOf({ input: -5, output: 0, cachedRead: -2 }), 0)
})
