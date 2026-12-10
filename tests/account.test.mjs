import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const store = new Map()
const events = []
const walletEvents = []
let opened
let exchangeCount = 0
let finishLogout
const logoutPending = new Promise((resolve) => { finishLogout = resolve })
globalThis.__accountTest = {
  readSecret: (key) => store.get(key) ?? null,
  saveSecret: (key, value) => store.set(key, value),
  deleteSecret: (key) => store.delete(key),
  send: (channel, value) => { events.push(value); if (channel === 'account:wallet-changed') walletEvents.push(value) },
  openExternalUrl: async (url) => { opened = url; return null }
}
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.endsWith('/src/main/account.ts')) {
      const exports = specifier === './bus' ? ['send'] : specifier === './store/secrets' ? ['readSecret', 'saveSecret', 'deleteSecret'] : specifier === './util/openExternal' ? ['openExternalUrl'] : []
      if (exports.length || specifier === './logger') return { url: 'data:text/javascript,' + encodeURIComponent(specifier === './logger' ? 'export const log={warn(){}};' : exports.map((name) => `export const ${name}=globalThis.__accountTest.${name};`).join('\n')), shortCircuit: true }
    }
    return nextResolve(specifier, context)
  }
})

const account = await import('../src/main/account.ts')
const originalFetch = globalThis.fetch

test('bridge ticket sign-in verifies state and retains the new account during an earlier logout', async () => {
  globalThis.fetch = async (url, options) => {
    if (String(url).includes('/logout')) { await logoutPending; return new Response(null, { status: 204 }) }
    if (String(url).includes('/functions/v1/account-bridge')) {
      const request = JSON.parse(options.body)
      assert.equal(request.action, 'exchange')
      assert.match(request.ticket, /^[a-f0-9]{64}$/)
      exchangeCount++
      return Response.json({ token_hash: `hash-${exchangeCount}`, email: 'user@example.test' })
    }
    assert.match(String(url), /\/auth\/v1\/verify/)
    assert.equal(JSON.parse(options.body).type, 'magiclink')
    return Response.json({ access_token: `access-${exchangeCount}`, refresh_token: `refresh-${exchangeCount}`, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { email: 'user@example.test', email_confirmed_at: '2026-01-01' } })
  }
  try {
    await account.startAccountSignIn()
    const launched = new URLSearchParams(new URL(opened).hash.slice(1))
    assert.equal(launched.get('desktop'), '1')
    assert.equal(launched.get('challenge'), null)
    const state = launched.get('state')
    const ticket = 'a'.repeat(64)
    await account.handleAccountLink(`nt-studio://account/sign-in?ticket=${ticket}&state=${'x'.repeat(43)}`)
    assert.equal(exchangeCount, 0)
    assert.equal((await account.accountState()).authenticated, false)
    await account.handleAccountLink(`nt-studio://account/sign-in?ticket=${ticket}&state=${state}`)
    assert.equal((await account.accountState()).email, 'user@example.test')
    assert.equal(await account.accountAccessToken(), 'access-1')
    await account.handleAccountLink('nt-studio://account/open')
    assert.equal(exchangeCount, 1)
    assert.equal((await account.accountState()).email, 'user@example.test')
    const oldLogout = account.signOutAccount()
    await new Promise((resolve) => setImmediate(resolve))
    await account.startAccountSignIn()
    const nextState = new URLSearchParams(new URL(opened).hash.slice(1)).get('state')
    await account.handleAccountLink(`nt-studio://account/sign-in?ticket=${ticket}&state=${nextState}`)
    finishLogout()
    await oldLogout
    assert.equal(await account.accountAccessToken(), 'access-2')
    assert.ok(events.some((event) => event.authenticated))
  } finally { globalThis.fetch = originalFetch }
})

test('wallet refresh emits a current balance and reports unavailable responses', async () => {
  let deviceKey
  globalThis.fetch = async (url, options) => {
    if (String(url).includes('/rpc/claim_welcome_credits')) {
      deviceKey = JSON.parse(options.body).p_device_key
      assert.match(deviceKey, /^[a-f0-9]{64}$/)
      return Response.json({ status: 'granted', credits: 1000 })
    }
    assert.match(String(url), /functions\/v1\/billing-wallet/)
    return Response.json({ plan_id: 'free', subscription_status: 'active', credits: 1000, reserved: 100, available: 900, current_period_end: null, lifetime_access: true })
  }
  try {
    const wallet = await account.accountWallet()
    assert.equal(wallet.available, 900)
    assert.deepEqual(walletEvents.at(-1), { wallet, error: null })
    assert.deepEqual(events.filter((e) => e && typeof e === 'object' && 'credits' in e && !('wallet' in e)), [{ credits: 1000 }])
    globalThis.fetch = async (url) => String(url).includes('/rpc/claim_welcome_credits')
      ? Response.json({ status: 'already_claimed' })
      : new Response('unavailable', { status: 503 })
    await assert.rejects(account.accountWallet(), /account_wallet_unavailable/)
    assert.deepEqual(walletEvents.at(-1), { wallet: null, error: 'account_wallet_unavailable' })
    assert.match(deviceKey ?? '', /^[a-f0-9]{64}$/)
  } finally { globalThis.fetch = originalFetch }
})

test('Madar headers use the verified account token and license activation is validated', async () => {
  const headers = await account.accountMadarHeaders()
  assert.equal(headers.authorization, 'Bearer access-2')
  assert.match(headers.apikey, /^sb_publishable_/)
  globalThis.fetch = async (url, options) => {
    assert.match(String(url), /functions\/v1\/license-activate/)
    assert.equal(options.headers.authorization, 'Bearer access-2')
    assert.equal(JSON.parse(options.body).license_key, 'ABCD-1234')
    return Response.json({ status: 'applied', delta: 1000 })
  }
  try {
    assert.deepEqual(await account.activateAccountLicense('ABCD-1234'), { status: 'applied', delta: 1000 })
    await assert.rejects(account.activateAccountLicense('bad'), /invalid_license/)
  } finally { globalThis.fetch = originalFetch }
})

test('loopback redirect completes sign-in without the custom scheme', async () => {
  globalThis.fetch = async (url) => {
    if (String(url).includes('/functions/v1/account-bridge')) return Response.json({ token_hash: 'hash-loop', email: 'loop@example.test' })
    assert.match(String(url), /\/auth\/v1\/verify/)
    return Response.json({ access_token: 'access-loop', refresh_token: 'refresh-loop', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { email: 'loop@example.test', email_confirmed_at: '2026-01-01' } })
  }
  try {
    await account.startAccountSignIn()
    const fragment = new URLSearchParams(new URL(opened).hash.slice(1))
    const port = fragment.get('port')
    assert.match(port ?? '', /^\d{2,5}$/)
    const ticket = 'b'.repeat(64)
    const response = await originalFetch(`http://127.0.0.1:${port}/?ticket=${ticket}&state=${fragment.get('state')}`)
    assert.equal(response.status, 200)
    assert.match(await response.text(), /تم تسجيل الدخول/)
    assert.equal((await account.accountState()).email, 'loop@example.test')
    assert.equal(await account.accountAccessToken(), 'access-loop')
  } finally { globalThis.fetch = originalFetch }
})

test('openAccountCheckout يصدر تذكرة جسر ويفتح الباقات بها دون خطة غير معروفة', async () => {
  const ticket = 'a'.repeat(64)
  globalThis.fetch = async (url, options) => {
    assert.match(String(url), /rpc\/create_account_bridge_ticket/)
    assert.equal(options.headers.authorization, 'Bearer access-loop')
    return Response.json(ticket)
  }
  try {
    await account.openAccountCheckout('starter')
    const first = new URL(opened)
    assert.equal(first.origin + first.pathname, 'https://ea0510600163-gif.github.io/pilot-billing/plans.html')
    assert.equal(new URLSearchParams(first.hash.slice(1)).get('bridge'), ticket)
    assert.equal(new URLSearchParams(first.hash.slice(1)).get('plan'), 'starter')
    await account.openAccountCheckout('evil-plan')
    const second = new URL(opened)
    assert.equal(new URLSearchParams(second.hash.slice(1)).get('bridge'), ticket)
    assert.equal(new URLSearchParams(second.hash.slice(1)).get('plan'), null)
  } finally { globalThis.fetch = originalFetch }
})

test('فشل تجديد الجلسة العابر يُبقي الهوية، والرفض النهائي يمسح الجلسة مع بقاء البريد المحفوظ', async () => {
  const rec = JSON.parse(store.get('account:session'))
  assert.equal(rec.user.email, 'loop@example.test')
  store.set('account:session', JSON.stringify({ ...rec, expires_at: Math.floor(Date.now() / 1000) - 10 }))
  globalThis.fetch = async () => { throw new TypeError('fetch failed') }
  try {
    const during = await account.accountState()
    assert.equal(during.authenticated, true)
    assert.equal(during.email, 'loop@example.test')
    globalThis.fetch = async () => new Response('bad refresh', { status: 400 })
    const after = await account.accountState()
    assert.equal(after.authenticated, false)
    assert.equal(after.lastEmail, 'loop@example.test')
    assert.equal(store.get('account:session'), undefined)
  } finally { globalThis.fetch = originalFetch }
})

test('البريد يُحفظ بعد الخروج ويُمرّر لصفحة الدخول، ومطالبة الترحيب مرة واحدة لكل جلسة', async () => {
  let claims = 0
  globalThis.fetch = async (url) => {
    const u = String(url)
    if (u.includes('/logout')) return new Response(null, { status: 204 })
    if (u.includes('/functions/v1/account-bridge')) return Response.json({ token_hash: 'hash-remembered', email: 'remembered@example.test' })
    if (u.includes('/auth/v1/verify')) return Response.json({ access_token: 'access-remembered', refresh_token: 'refresh-remembered', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { email: 'remembered@example.test', email_confirmed_at: '2026-01-01' } })
    if (u.includes('/rpc/claim_welcome_credits')) { claims++; return Response.json({ status: 'granted' }) }
    if (u.includes('billing-wallet')) return Response.json({ plan_id: 'free', subscription_status: 'active', credits: 100, reserved: 0, available: 100, current_period_end: null })
    throw new Error('unexpected fetch: ' + u)
  }
  try {
    await account.startAccountSignIn()
    const first = new URLSearchParams(new URL(opened).hash.slice(1))
    assert.equal(first.get('email'), 'loop@example.test')
    const ticket = 'c'.repeat(64)
    await account.handleAccountLink(`nt-studio://account/sign-in?ticket=${ticket}&state=${first.get('state')}`)
    assert.equal((await account.accountState()).email, 'remembered@example.test')
    await account.accountWallet()
    await account.accountWallet()
    assert.equal(claims, 1)
    await account.signOutAccount()
    const signedOut = await account.accountState()
    assert.equal(signedOut.authenticated, false)
    assert.equal(signedOut.lastEmail, 'remembered@example.test')
    await account.startAccountSignIn()
    assert.equal(new URLSearchParams(new URL(opened).hash.slice(1)).get('email'), 'remembered@example.test')
    await account.signOutAccount()
  } finally { globalThis.fetch = originalFetch }
})

test('deleteAccount يحذف الحساب خادمياً ثم يمسح الجلسة محلياً مع بقاء البريد المحفوظ', async () => {
  let deletedAuth = null
  globalThis.fetch = async (url, options = {}) => {
    const u = String(url)
    if (u.includes('/logout')) return new Response(null, { status: 204 })
    if (u.includes('/functions/v1/account-bridge')) return Response.json({ token_hash: 'hash-delete', email: 'delete@example.test' })
    if (u.includes('/auth/v1/verify')) return Response.json({ access_token: 'access-delete', refresh_token: 'refresh-delete', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'user-delete', email: 'delete@example.test', email_confirmed_at: '2026-01-01' } })
    if (u.includes('/functions/v1/account-delete')) {
      deletedAuth = options.headers?.authorization
      return Response.json({ status: 'deleted' })
    }
    throw new Error('unexpected fetch: ' + u)
  }
  try {
    await account.startAccountSignIn()
    const frag = new URLSearchParams(new URL(opened).hash.slice(1))
    await account.handleAccountLink(`nt-studio://account/sign-in?ticket=${'d'.repeat(64)}&state=${frag.get('state')}`)
    assert.equal((await account.accountState()).email, 'delete@example.test')
    await account.deleteAccount()
    assert.equal(deletedAuth, 'Bearer access-delete')
    const after = await account.accountState()
    assert.equal(after.authenticated, false)
    assert.equal(after.lastEmail, 'delete@example.test')
  } finally { globalThis.fetch = originalFetch }
})
