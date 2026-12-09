import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const tables = new Map()
globalThis.__madarDb = {
  get: (table, key) => tables.get(table)?.get(key),
  put: (table, key, value) => {
    if (!tables.has(table)) tables.set(table, new Map())
    tables.get(table).set(key, value)
  },
  all: (table) => [...(tables.get(table)?.values() ?? [])],
  del: (table, key) => tables.get(table)?.delete(key)
}
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.endsWith('/src/main/store/providers.ts')) {
      const stubs = {
        electron: `export const safeStorage = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(String(s)), decryptString: (b) => Buffer.from(b).toString() }`,
        './db': `export function db() { return globalThis.__madarDb }`,
        '../providers/llm': `export async function fetchModelList() { return [] }`,
        '../logger': `export const log = { warn() {}, info() {}, error() {} }; export function registerSecret() {}`,
        '../util/index': `export const uid = (prefix = '') => prefix + 'test'`
      }
      if (specifier in stubs) return { url: 'data:text/javascript,' + encodeURIComponent(stubs[specifier]), shortCircuit: true }
    }
    return nextResolve(specifier, context)
  }
})

const providers = await import('../src/main/store/providers.ts')
const { PRESETS } = await import('../src/shared/models.ts')

test('المستخدم الجديد يحصل على نموذج مدار مضافا ومضبوطا افتراضيا عند أول تشغيل', () => {
  assert.equal(providers.ensureMadarProvider(), true)
  const list = providers.listProviders()
  assert.equal(list.length, 1)
  assert.equal(list[0].id, 'madar')
  assert.equal(list[0].name, 'Madar')
  assert.match(list[0].baseUrl, /functions\/v1\/nt-chat$/)
  assert.equal(list[0].models[0].id, 'nt-studio-madar')
  assert.equal(list[0].models[0].vision, true)
  assert.deepEqual(providers.getSettings().defaultModel, { providerId: 'madar', modelId: 'nt-studio-madar' })
  const resolved = providers.resolveModel(providers.getSettings().defaultModel)
  assert.equal(resolved.provider.baseUrl, list[0].baseUrl)
  assert.equal(resolved.model.id, 'nt-studio-madar')
})

test('الزرع مرة واحدة فقط: لا تكرار عند إعادة التشغيل ولا عودة بعد حذف المستخدم', () => {
  assert.equal(providers.ensureMadarProvider(), false)
  assert.equal(providers.listProviders().length, 1)
  providers.removeProvider('madar')
  assert.equal(providers.listProviders().length, 0)
  assert.equal(providers.ensureMadarProvider(), false)
  assert.equal(providers.listProviders().length, 0)
})

test('نموذج مدار في الإعدادات الجاهزة مطابق للزرع الافتراضي', () => {
  const preset = PRESETS.find((p) => p.name === 'Madar')
  assert.equal(preset.models[0].id, 'nt-studio-madar')
  assert.equal(preset.models[0].vision, true)
  assert.equal(preset.models[0].maxOutput, 20_000)
})
