import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const docs = new Map()
const msgs = new Map()
const cloud = new Map()
const calls = []

const fakeDb = {
  get: (c, id) => docs.get(`${c}:${id}`) ?? undefined,
  put: (c, id, v) => { docs.set(`${c}:${id}`, v) },
  all: (c) => [...docs.entries()].filter(([k]) => k.startsWith(`${c}:`)).map(([, v]) => v),
  msgs: (id) => msgs.get(id) ?? [],
  msgReplace: (id, items) => { msgs.set(id, items) }
}

globalThis.__syncTest = {
  db: fakeDb,
  accountAccessToken: async () => 'test-token',
  accountUserId: async () => 'user-1'
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.endsWith('/src/main/accountSync.ts')) {
      if (specifier === './account')
        return { url: 'data:text/javascript,' + encodeURIComponent('export const accountAccessToken = globalThis.__syncTest.accountAccessToken; export const accountUserId = globalThis.__syncTest.accountUserId;'), shortCircuit: true }
      if (specifier === './logger')
        return { url: 'data:text/javascript,' + encodeURIComponent('export const log = { warn() {}, info() {}, error() {} };'), shortCircuit: true }
      if (specifier === './store/db')
        return { url: 'data:text/javascript,' + encodeURIComponent('export const db = () => globalThis.__syncTest.db;'), shortCircuit: true }
    }
    return nextResolve(specifier, context)
  }
})

const sync = await import('../src/main/accountSync.ts')
const originalFetch = globalThis.fetch

function installFetch() {
  globalThis.fetch = async (url, options = {}) => {
    const u = String(url)
    calls.push({ url: u, method: options.method ?? 'GET', body: options.body ?? null, headers: options.headers ?? {} })
    if (u.includes('/rest/v1/user_chats') && (options.method ?? 'GET') === 'POST') {
      const row = JSON.parse(options.body)
      cloud.set(`${row.user_id}|${row.chat_id}`, row)
      return new Response(null, { status: 201 })
    }
    if (u.includes('/rest/v1/user_chats') && (options.method ?? 'GET') === 'DELETE') {
      const ids = /in\.\(([^)]*)\)/.exec(u)?.[1]?.split(',') ?? []
      for (const id of ids) cloud.delete(`user-1|${id}`)
      return new Response(null, { status: 204 })
    }
    if (u.includes('/rest/v1/user_chats')) return Response.json([...cloud.values()])
    throw new Error('unexpected fetch: ' + u)
  }
}

function seedLocal(id, title, updatedAt, messages) {
  fakeDb.put('sessions', id, { id, title, updatedAt, projectId: null })
  msgs.set(id, messages)
}

test('pushChat يرفع المحادثة المحلية كصف سحابي كامل', async () => {
  installFetch()
  try {
    seedLocal('ses_a', 'أولى', 1700000000000, [{ role: 'user', content: [{ type: 'text', text: 'مرحبا' }] }])
    assert.equal(await sync.pushChat('ses_a'), true)
    const row = cloud.get('user-1|ses_a')
    assert.ok(row)
    assert.equal(row.title, 'أولى')
    assert.equal(row.updated_at, new Date(1700000000000).toISOString())
    assert.equal(row.data.meta.id, 'ses_a')
    assert.equal(row.data.messages[0].content[0].text, 'مرحبا')
    const post = calls.find((c) => c.method === 'POST')
    assert.match(post.url, /on_conflict=user_id,chat_id/)
    assert.equal(post.headers.prefer, 'resolution=merge-duplicates,return=minimal')
  } finally { globalThis.fetch = originalFetch }
})

test('pull يطبّق الأحدث سحابياً ويرفع المحلي الغائب فقط (Pull-first ثم Push)', async () => {
  installFetch()
  try {
    cloud.set('user-1|ses_cloud', {
      user_id: 'user-1', chat_id: 'ses_cloud', title: 'من جهاز آخر',
      updated_at: new Date(1800000000000).toISOString(),
      data: { meta: { id: 'ses_cloud', title: 'من جهاز آخر', updatedAt: 1800000000000 }, messages: [{ role: 'user', content: [{ type: 'text', text: 'سحابية' }] }] }
    })
    seedLocal('ses_local', 'محلية', 1700000001000, [{ role: 'user', content: [] }])
    const result = await sync.pullAccountChats()
    assert.equal(result.applied, 1)
    assert.equal(result.uploaded, 1)
    assert.equal(fakeDb.get('sessions', 'ses_cloud').title, 'من جهاز آخر')
    assert.equal(msgs.get('ses_cloud')[0].content[0].text, 'سحابية')
    assert.ok(cloud.has('user-1|ses_local'))
  } finally { globalThis.fetch = originalFetch }
})

test('pull لا يطغى على محلي أحدث من السحابة', async () => {
  installFetch()
  try {
    seedLocal('ses_newer', 'الأحدث محلياً', 1900000000000, [{ role: 'user', content: [{ type: 'text', text: 'جديد' }] }])
    cloud.set('user-1|ses_newer', {
      user_id: 'user-1', chat_id: 'ses_newer', title: 'قديمة سحابية',
      updated_at: new Date(1800000000000).toISOString(),
      data: { meta: { id: 'ses_newer', title: 'قديمة سحابية', updatedAt: 1800000000000 }, messages: [] }
    })
    const result = await sync.pullAccountChats()
    assert.equal(result.applied, 0)
    assert.equal(fakeDb.get('sessions', 'ses_newer').title, 'الأحدث محلياً')
  } finally { globalThis.fetch = originalFetch }
})

test('parseCloudRow يرفض الصفوف الفاسدة وshouldApplyCloud يقارن بالوقت', () => {
  assert.equal(sync.parseCloudRow(null), null)
  assert.equal(sync.parseCloudRow({ chat_id: 'bad id!', updated_at: new Date().toISOString(), data: { meta: { id: 'bad id!' }, messages: [] } }), null)
  assert.equal(sync.parseCloudRow({ chat_id: 'ses_x', updated_at: 'ليس تاريخاً', data: { meta: { id: 'ses_x', updatedAt: 1 }, messages: [] } }), null)
  assert.equal(sync.parseCloudRow({ chat_id: 'ses_x', updated_at: new Date().toISOString(), data: { meta: { id: 'ses_other', updatedAt: 1 }, messages: [] } }), null)
  assert.equal(sync.parseCloudRow({ chat_id: 'ses_x', updated_at: new Date().toISOString(), data: { meta: { id: 'ses_x', updatedAt: 1 }, messages: 'no' } }), null)
  assert.ok(sync.parseCloudRow({ chat_id: 'ses_x', updated_at: new Date().toISOString(), data: { meta: { id: 'ses_x', updatedAt: 1 }, messages: [] } }))
  assert.equal(sync.shouldApplyCloud(null, 5), true)
  assert.equal(sync.shouldApplyCloud(10, 5), false)
  assert.equal(sync.shouldApplyCloud(5, 5), false)
})
