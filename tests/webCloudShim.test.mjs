import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const store = new Map()
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k)
}
globalThis.window = globalThis
globalThis.open = () => null
globalThis.addEventListener = () => {}
if (!globalThis.location) globalThis.location = { href: 'https://example.test/nt-studio-billing/demo/' }
store.set('nt.browser-session', JSON.stringify({
  access_token: 'test-token',
  refresh_token: 'test-refresh',
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  email: 'webuser@example.test'
}))

const sse = (parts) => new ReadableStream({
  start(controller) {
    const enc = new TextEncoder()
    for (const part of parts) controller.enqueue(enc.encode('data: ' + JSON.stringify({ choices: [{ delta: { content: part } }] }) + '\n'))
    controller.enqueue(enc.encode('data: [DONE]\n'))
    controller.close()
  }
})

let chatBodies = 0
let claimCalls = 0
globalThis.fetch = async (url, options = {}) => {
  const u = String(url)
  if (u.includes('/rpc/claim_welcome_credits')) {
    claimCalls++
    return Response.json({ status: 'granted', credits: 100 })
  }
  if (u.includes('/functions/v1/billing-wallet')) {
    return Response.json({ plan_id: 'free', subscription_status: 'none', credits: 100, reserved: 0, available: 100, current_period_end: null, lifetime_access: false })
  }
  if (u.includes('/functions/v1/nt-chat')) {
    chatBodies++
    const body = JSON.parse(options.body)
    assert.equal(body.model, 'nt-studio-madar')
    assert.equal(body.stream, true)
    assert.match(body.messages[0].content, /no access to the user device/)
    assert.match(body.messages[1].content, /اصنع لي صفحة هبوط/)
    return new Response(sse([
      'سأنشئ لك صفحة هبوط كاملة.\n',
      '```html\n<!doctype html><html lang="ar" dir="rtl"><title>Pilot</title><h1>أهلاً</h1></html>\n',
      '```\nتمت الصفحة.'
    ]), { status: 200, headers: { 'content-type': 'text/event-stream' } })
  }
  throw new Error('unexpected fetch ' + u)
}

const code = await readFile(new URL('../src/web-demo/nt-shim.js', import.meta.url), 'utf8')
await import('data:text/javascript,' + encodeURIComponent(code))
const nt = globalThis.nt
assert.ok(nt, 'window.nt installed')

test('نسخة الويب: الحساب الحقيقي والمحفظة ومنحة الترحيب مرة واحدة', async () => {
  const state = await nt.account.state()
  assert.equal(state.authenticated, true)
  assert.equal(state.email, 'webuser@example.test')
  const wallet = await nt.account.wallet()
  assert.equal(wallet.available, 100)
  assert.equal(wallet.plan_id, 'free')
  await nt.account.wallet()
  assert.equal(claimCalls, 1)
})

test('نسخة الويب: شات سحابي يستخرج موقعاً ويحفظه كملف ويعرض نصاً نظيفاً', async () => {
  const events = []
  const off = nt.on('agent:event', (e) => events.push(e))
  await nt.agent.send('ses_web_1', 'اصنع لي صفحة هبوط')
  off()
  assert.equal(chatBodies, 1)
  const files = JSON.parse(store.get('nt.webfiles.v1'))
  assert.match(files['index.html'], /<title>Pilot<\/title>/)
  const done = events.filter((e) => e.t === 'assistant_done').at(-1)
  assert.ok(done)
  assert.match(done.text, /ملف تم إنشاؤه: index\.html/)
  assert.doesNotMatch(done.text, /<html/)
  assert.ok(events.some((e) => e.t === 'run_end' && e.reason === 'done'))
  const read = await nt.fs.read('index.html')
  assert.match(read, /أهلاً/)
})
