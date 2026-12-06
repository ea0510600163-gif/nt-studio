import { test } from 'node:test'
import assert from 'node:assert/strict'

globalThis.window = {
  nt: {
    projects: { list: async () => [] },
    sessions: { list: async () => [] }
  }
}

const { useStore } = await import(new URL('../src/renderer/lib/store.ts', import.meta.url).href)

const fresh = () => {
  useStore.setState({ sessionId: 's1', items: [], running: true, plan: [], log: [], usage: null, needsResume: false })
  return useStore.getState()
}

test('دلتا النص تُجمَّع في عنصر واحد، وtool_start ينهي البث قبلها', () => {
  const s = fresh()
  s.handle({ t: 'text_delta', sessionId: 's1', text: 'مرح' })
  s.handle({ t: 'text_delta', sessionId: 's1', text: 'باً' })
  let items = useStore.getState().items
  assert.equal(items.length, 1)
  assert.equal(items[0].kind, 'assistant')
  assert.equal(items[0].text, 'مرحباً')

  s.handle({ t: 'tool_start', sessionId: 's1', callId: 'c1', name: 'read_file', input: { path: 'a.ts' } })
  items = useStore.getState().items
  assert.equal(items.length, 2)
  assert.equal(items[0].streaming, false)
  assert.equal(items[1].kind, 'tool')
  assert.equal(items[1].status, 'running')

  s.handle({ t: 'tool_end', sessionId: 's1', callId: 'c1', ok: true, output: 'ok', ms: 12 })
  const done = useStore.getState().items[1]
  assert.equal(done.status, 'ok')
  assert.equal(done.ms, 12)
  assert.equal(useStore.getState().log.at(-1).kind, 'tool')
})

test('أحداث جلسة أخرى لا تلمس الجلسة المعروضة', () => {
  const s = fresh()
  s.handle({ t: 'text_delta', sessionId: 'other', text: 'لا يظهر' })
  assert.deepEqual(useStore.getState().items, [])
})

test('الترتيب التسلسلي: حدث أقدم __seq يُتجاهل', () => {
  const s = fresh()
  s.handle({ t: 'notice', sessionId: 's1', level: 'info', text: 'أول', __seq: 5 })
  s.handle({ t: 'notice', sessionId: 's1', level: 'info', text: 'قديم', __seq: 4 })
  s.handle({ t: 'notice', sessionId: 's1', level: 'info', text: 'ثالث', __seq: 6 })
  const texts = useStore.getState().items.map((i) => i.text)
  assert.deepEqual(texts, ['أول', 'ثالث'])
})

test('run_end يوقف التشغيل ويطلب الاستئناف فقط عند الفشل', () => {
  const s = fresh()
  s.handle({ t: 'run_end', sessionId: 's1', reason: 'done' })
  assert.equal(useStore.getState().running, false)
  assert.equal(useStore.getState().needsResume, false)

  useStore.setState({ running: true })
  useStore.getState().handle({ t: 'run_end', sessionId: 's1', reason: 'error' })
  assert.equal(useStore.getState().needsResume, true)
})

test('text_reset يزيل الرد الجاري بلا نص وtool_pending المعلق', () => {
  const s = fresh()
  s.handle({ t: 'tool_pending', sessionId: 's1', callId: 'p1', name: 'write_file' })
  s.handle({ t: 'text_delta', sessionId: 's1', text: 'جزء' })
  s.handle({ t: 'text_reset', sessionId: 's1' })
  assert.deepEqual(useStore.getState().items, [])
})

test('applyLoaded يعيد ضبط الحالة ويحفظ مقعد الوضع الصحيح', () => {
  useStore.setState({ items: [{ kind: 'notice', id: 'x', level: 'info', text: 'قديم' }], running: true })
  useStore.getState().applyLoaded({
    session: { id: 'agent-1', projectId: null, title: 'مهمة', updatedAt: Date.now(), running: false, mode: 'agent' },
    project: null,
    items: [],
    plan: [{ id: '1', text: 'خطوة', status: 'doing' }],
    needsResume: true
  })
  const st = useStore.getState()
  assert.equal(st.sessionId, 'agent-1')
  assert.equal(st.agentSessionId, 'agent-1')
  assert.equal(st.running, false)
  assert.equal(st.needsResume, true)
  assert.deepEqual(st.items, [])
})
