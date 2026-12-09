const listeners = new Map()
const emit = (channel, payload) => {
  for (const cb of listeners.get(channel) ?? []) {
    try { cb(payload) } catch {}
  }
}
const on = (channel, cb) => {
  const set = listeners.get(channel) ?? new Set()
  set.add(cb)
  listeners.set(channel, set)
  return () => set.delete(cb)
}

const DEMO_EMAIL = 'demo@example.com'
let authenticated = true
let sessionSeq = 0
let replyTimers = []

const accountState = () => ({ authenticated, email: authenticated ? DEMO_EMAIL : null, lastEmail: DEMO_EMAIL, pending: false, error: null })
const wallet = { plan_id: 'pro', subscription_status: 'active', credits: 5500, reserved: 0, available: 5500, current_period_end: null, lifetime_access: false }
const demoModel = { id: 'madar', tools: true, vision: true, contextWindow: 200000, maxOutput: 64000 }
const demoProvider = { id: 'demo', name: 'Madar (Demo)', baseUrl: 'https://odtsddwvillhlzrvsvqt.supabase.co', apiStyle: 'openai', models: [demoModel], hasKey: true }
let settings = {
  language: 'ar',
  workspaceRoot: 'C:\\demo',
  maxSteps: 100,
  commandTimeoutSec: 120,
  maxOutputTokens: 32000,
  compactAtPercent: 85,
  defaultModel: { providerId: 'demo', modelId: 'madar' },
  fallbackModel: null,
  permissionMode: 'ask',
  persona: '',
  studioPrompt: '',
  agentPrompt: '',
  maxRunMs: 1800000,
  maxTotalStepsAcrossResumes: 1000
}
const demoProject = { id: 'demo-proj', slug: 'demo-project', name: 'Demo Project', description: 'Web demo project', stack: 'web', dir: 'C:\\demo\\demo-project', createdAt: 1700000000000, updatedAt: 1700000000000 }
const sessionsById = new Map()

function makeLoaded(id, mode = 'studio', title = 'محادثة تجريبية') {
  sessionSeq++
  const sid = id ?? `ses_demo_${sessionSeq}`
  const loaded = {
    session: { id: sid, projectId: 'demo-proj', title, updatedAt: Date.now(), running: false, mode, integrations: null },
    project: demoProject,
    items: [],
    plan: [],
    needsResume: false
  }
  sessionsById.set(sid, loaded)
  return loaded
}

const computerState = {
  status: 'idle',
  thought: '',
  stats: { clicks: 0, chars: 0, screenshots: 0, steps: 0, elapsedMs: 0 },
  plan: [],
  lastAction: null,
  lastActions: [],
  cursor: { x: 960, y: 540, nx: 0.5, ny: 0.5 },
  screenWidth: 1920,
  screenHeight: 1080,
  logicalWidth: 1920,
  logicalHeight: 1080,
  activeWindowTitle: '',
  activeWindowProcess: '',
  stuck: null,
  ownerSessionId: null
}

function clearReply() {
  for (const t of replyTimers) clearTimeout(t)
  replyTimers = []
}

function simulateReply(sessionId) {
  clearReply()
  const reply = 'هذا رد تجريبي من نسخة المتصفح. الواجهة هي واجهة Pilot الحقيقية نفسها، لكن التنفيذ على جهازك (ملفات وأوامر وسطح مكتب) غير متاح في المتصفح — نزّل تطبيق Pilot لسطح المكتب للتجربة الكاملة.'
  const at = (ms, fn) => replyTimers.push(setTimeout(fn, ms))
  at(50, () => emit('agent:event', { t: 'status', sessionId, phase: 'thinking' }))
  at(250, () => emit('agent:event', { t: 'tool_start', sessionId, callId: 'demo_call_1', name: 'read_file', input: { path: 'README.md' } }))
  at(750, () => emit('agent:event', { t: 'tool_end', sessionId, callId: 'demo_call_1', ok: true, output: '# Demo Project\n(محتوى تجريبي)', ms: 480 }))
  at(850, () => emit('agent:event', { t: 'text_reset', sessionId }))
  const chunks = []
  for (let i = 0; i < reply.length; i += 14) chunks.push(reply.slice(i, i + 14))
  chunks.forEach((chunk, index) => {
    at(900 + index * 70, () => emit('agent:event', { t: 'text_delta', sessionId, text: chunk }))
  })
  const endAt = 950 + chunks.length * 70
  at(endAt, () => {
    emit('agent:event', { t: 'assistant_done', sessionId, text: reply })
    emit('agent:event', { t: 'usage', sessionId, contextTokens: 1420, contextWindow: 200000, step: 1, cost: 0 })
    emit('agent:event', { t: 'status', sessionId, phase: 'idle' })
    emit('agent:event', { t: 'run_end', sessionId, reason: 'done' })
  })
}

window.nt = {
  account: {
    state: async () => accountState(),
    wallet: async () => wallet,
    activateLicense: async () => ({ status: 'applied', delta: 1000 }),
    signIn: async () => {
      authenticated = true
      emit('account:changed', accountState())
    },
    signOut: async () => {
      authenticated = false
      emit('account:changed', accountState())
    },
    deleteAccount: async () => {
      authenticated = false
      emit('account:changed', accountState())
    },
    openCheckout: async () => {}
  },
  providers: {
    list: async () => [demoProvider],
    save: async (input) => ({ id: input.id ?? 'demo', name: input.name ?? 'Demo', baseUrl: input.baseUrl ?? '', apiStyle: input.apiStyle ?? 'openai', models: input.models ?? [demoModel], hasKey: !!input.apiKey, barePath: input.barePath }),
    remove: async () => {},
    test: async () => ({ ok: true, message: 'الاتصال سليم (نسخة تجريبية)' }),
    fetchModels: async () => [demoModel]
  },
  agents: {
    scan: async () => [],
    link: async () => demoProvider
  },
  settings: {
    get: async () => settings,
    set: async (patch) => {
      settings = { ...settings, ...patch }
      return settings
    },
    defaults: async () => ({ studioPrompt: '', agentPrompt: '', workspaceRoot: 'C:\\demo' })
  },
  skills: {
    list: async () => [{ id: 'skill-creator', label: 'Skill Creator', labelAr: 'صانع المهارات', description: 'Create professional skills', descriptionAr: 'إنشاء مهارات احترافية', content: '', isDefault: true }],
    save: async (input) => ({ id: input.id, label: input.label, labelAr: input.labelAr, description: input.description, descriptionAr: input.descriptionAr, content: input.content }),
    remove: async () => {},
    import: async () => ({ imported: [], failed: [] })
  },
  projects: {
    list: async () => [{ ...demoProject, sessionId: 'ses_demo_1' }],
    open: async (projectId) => makeLoaded(undefined, 'studio', demoProject.name),
    import: async () => null,
    undo: async () => 'لا توجد نقاط تراجع في النسخة التجريبية.',
    reveal: async () => {},
    delete: async () => ({ removed: true, sessions: 0 }),
    deleteAll: async () => ({ removed: 0, sessions: 0, failed: [] })
  },
  sessions: {
    create: async (mode) => makeLoaded(undefined, mode ?? 'studio'),
    createForProject: async () => makeLoaded(undefined, 'studio', demoProject.name),
    openLatest: async (mode) => makeLoaded('ses_demo_1', mode ?? 'studio'),
    load: async (id) => sessionsById.get(id) ?? makeLoaded(id),
    list: async () => [...sessionsById.values()].map((l) => l.session),
    deleteAll: async () => { sessionsById.clear(); return 0 },
    setIntegrations: async (id) => (sessionsById.get(id) ?? makeLoaded(id)).session
  },
  agent: {
    send: async (sessionId) => simulateReply(sessionId),
    regenerate: async (sessionId) => simulateReply(sessionId),
    stop: async (sessionId) => {
      clearReply()
      emit('agent:event', { t: 'run_end', sessionId, reason: 'stopped' })
    },
    resume: async (sessionId) => simulateReply(sessionId),
    answer: async () => {},
    emergencyStop: async () => clearReply()
  },
  permission: {
    answer: async () => {}
  },
  integrations: {
    list: async () => [],
    connect: async () => [],
    submitToken: async () => [],
    submitClient: async () => [],
    cancel: async () => [],
    disconnect: async () => [],
    refresh: async () => []
  },
  preview: {
    setBounds: async () => {},
    setSuppressed: async () => {},
    setDevice: async () => {},
    reload: async () => {},
    external: async () => null,
    close: async () => {},
    state: async () => ({ url: '', title: '', loading: false, device: 'desktop', open: false, errors: 0, boundsEpoch: 0 })
  },
  computer: {
    state: async () => computerState,
    control: async (action) => {
      computerState.status = action === 'pause' ? 'paused' : action === 'takeover' ? 'takeover' : 'idle'
      emit('computer:state', computerState)
      return computerState
    }
  },
  hud: {
    payload: async () => null,
    control: async () => {},
    setExpanded: async () => {},
    setPanelHeight: async () => {},
    quit: async () => {},
    setInteractive: async () => {},
    hide: async () => {},
    answer: async () => {},
    dragStart: async () => {},
    dragMove: async () => {},
    dragEnd: async () => {}
  },
  window: {
    minimize: async () => {},
    toggleMaximize: async () => {},
    close: async () => {},
    isMaximized: async () => false
  },
  app: {
    info: async () => ({ version: '1.0.1-web-demo', electron: '', chrome: '', node: '', platform: 'win32', arch: 'x64', userData: '', logsDir: '' }),
    openDataFolder: async () => null
  },
  fs: {
    tree: async () => [
      { name: 'src', path: 'src', dir: true, children: [{ name: 'App.tsx', path: 'src/App.tsx', dir: false }, { name: 'main.tsx', path: 'src/main.tsx', dir: false }] },
      { name: 'README.md', path: 'README.md', dir: false }
    ],
    read: async () => 'export const demo = true\n// نسخة تجريبية في المتصفح — البيانات محاكاة محلية فقط.\n',
    pickFiles: async () => [],
    pickFolder: async () => ({ path: 'C:\\demo\\demo-project', name: 'demo-project', entries: ['src/', 'README.md'] })
  },
  term: {
    procs: async () => [],
    replay: async () => '',
    input: async () => {},
    stop: async () => {}
  },
  on
}
