import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { registerHooks } from 'node:module'

const ROOT = new URL('..', import.meta.url).href
const dir = mkdtempSync(join(tmpdir(), 'nt-db-'))
process.env.NT_DB_TEST_DIR = dir
globalThis.require = createRequire(import.meta.url)

const stub = (code) => ({ url: 'data:text/javascript,' + encodeURIComponent(code), format: 'module', shortCircuit: true })

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'electron') return stub(`export const app = { getPath: () => process.env.NT_DB_TEST_DIR }`)
    let s = specifier
    if (s.startsWith('@shared/')) s = ROOT + '/src/shared/' + s.slice('@shared/'.length) + '.ts'
    else if (s.startsWith('.') && !/\.(ts|mjs|js|json|cjs)$/.test(s)) s = new URL(s + '.ts', context.parentURL).href
    return nextResolve(s, context)
  }
})

const { db, flushOnQuit } = await import(ROOT + '/src/main/store/db.ts')
const store = db()

test('قاعدة البيانات: تخزين واسترجاع وحذف المستندات', () => {
  store.put('kv', 'a', { x: 1, nested: { ok: true } })
  assert.deepEqual(store.get('kv', 'a'), { x: 1, nested: { ok: true } })
  store.put('kv', 'a', { x: 2 })
  assert.deepEqual(store.get('kv', 'a'), { x: 2 })
  store.put('kv', 'b', 'text')
  assert.equal(store.all('kv').length >= 2, true)
  store.del('kv', 'b')
  assert.equal(store.get('kv', 'b'), undefined)
})

test('قاعدة البيانات: إلحاق الرسائل واستبدالها وحذفها بالترتيب', () => {
  store.msgAppend('s1', [{ n: 1 }, { n: 2 }])
  store.msgAppend('s1', [{ n: 3 }])
  assert.deepEqual(store.msgs('s1').map((m) => m.n), [1, 2, 3])
  store.msgReplace('s1', [{ n: 9 }])
  assert.deepEqual(store.msgs('s1').map((m) => m.n), [9])
  store.msgAppend('s1', [{ n: 10 }])
  assert.deepEqual(store.msgs('s1').map((m) => m.n), [9, 10])
  store.msgDelete('s1')
  assert.deepEqual(store.msgs('s1'), [])
})

test('قاعدة البيانات: عزل جلسات الرسائل عن بعضها', () => {
  store.msgAppend('x', [{ v: 'x' }])
  store.msgAppend('y', [{ v: 'y' }])
  assert.deepEqual(store.msgs('x').map((m) => m.v), ['x'])
  assert.deepEqual(store.msgs('y').map((m) => m.v), ['y'])
  store.msgDelete('x')
  store.msgDelete('y')
})

test('عزل نسخ القراءة: تعديل المرجع لا يغيّر المخزن (منع مضاعفة رسائل JSON)', () => {
  const arr = store.msgs('iso2')
  arr.push({ n: 'injected' })
  assert.deepEqual(store.msgs('iso2'), [])
  store.put('kv', 'iso', { a: [1] })
  const rec = store.get('kv', 'iso')
  rec.a.push(2)
  assert.deepEqual(store.get('kv', 'iso'), { a: [1] })
  store.del('kv', 'iso')
})

test.after(() => {
  flushOnQuit()
  rmSync(dir, { recursive: true, force: true })
})
