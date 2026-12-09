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

const SUPABASE_URL = 'https://odtsddwvillhlzrvsvqt.supabase.co'
const PUBLISHABLE_KEY = 'sb_publishable_MudBQ31QW9erm2dR2J_zcw_Vog_cC_n'
const SESSION_KEY = 'nt.browser-session'
const DEVICE_KEY = 'nt.browser-device'
const LAST_EMAIL_KEY = 'nt.browser-last-email'
const HISTORY_KEY = 'nt.webchat.v1'
const FILES_KEY = 'nt.webfiles.v1'

const readJSON = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}
const writeJSON = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch {}
}
const readSession = () => readJSON(SESSION_KEY, null)
const deviceKey = () => {
  let key = null
  try { key = localStorage.getItem(DEVICE_KEY) } catch {}
  if (!key || !/^[a-f0-9]{64}$/.test(key)) {
    key = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('')
    try { localStorage.setItem(DEVICE_KEY, key) } catch {}
  }
  return key
}
const lastEmail = () => {
  try { return localStorage.getItem(LAST_EMAIL_KEY) } catch { return null }
}

async function ensureToken() {
  const saved = readSession()
  if (!saved?.access_token) return null
  if (Number(saved.expires_at) * 1000 > Date.now() + 60000) return saved.access_token
  if (!saved.refresh_token) return null
  try {
    const response = await fetch(SUPABASE_URL + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      headers: { apikey: PUBLISHABLE_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ refresh_token: saved.refresh_token }),
      signal: AbortSignal.timeout(15000)
    })
    if (!response.ok) throw new Error('refresh_failed')
    const next = await response.json()
    if (!next.access_token) throw new Error('refresh_failed')
    writeJSON(SESSION_KEY, { access_token: next.access_token, refresh_token: next.refresh_token, expires_at: next.expires_at, email: next.user?.email ?? saved.email })
    return next.access_token
  } catch {
    try { localStorage.removeItem(SESSION_KEY) } catch {}
    return null
  }
}

async function authedFetch(path, token, body) {
  return fetch(SUPABASE_URL + path, {
    method: 'POST',
    headers: { apikey: PUBLISHABLE_KEY, authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(30000)
  })
}

const accountState = () => {
  const saved = readSession()
  return {
    authenticated: !!saved?.access_token,
    email: saved?.email ?? null,
    lastEmail: saved?.email ?? lastEmail(),
    pending: false,
    error: null
  }
}

let walletCache = null
async function fetchWallet() {
  const token = await ensureToken()
  if (!token) throw new Error('account_required')
  const saved = readSession()
  const email = saved?.email ?? ''
  const welcomeKey = 'nt.browser-welcome.' + email
  if (email && !localStorage.getItem(welcomeKey)) {
    try {
      const claim = await authedFetch('/rest/v1/rpc/claim_welcome_credits', token, { p_device_key: deviceKey() })
      if (claim.ok) {
        const grant = await claim.json()
        localStorage.setItem(welcomeKey, '1')
        if (grant?.status === 'granted') emit('account:welcome-granted', { credits: Number(grant.credits) || 100 })
      }
    } catch {}
  }
  const response = await authedFetch('/functions/v1/billing-wallet', token, {})
  if (!response.ok) throw new Error('account_wallet_unavailable')
  const wallet = await response.json()
  walletCache = {
    plan_id: String(wallet.plan_id ?? 'free'),
    subscription_status: String(wallet.subscription_status ?? 'none'),
    credits: Number(wallet.credits) || 0,
    reserved: Number(wallet.reserved) || 0,
    available: Number(wallet.available) || 0,
    current_period_end: wallet.current_period_end ?? null,
    lifetime_access: wallet.lifetime_access === true
  }
  emit('account:wallet-changed', { wallet: walletCache, error: null })
  return walletCache
}

const demoModel = { id: 'madar', tools: true, vision: true, contextWindow: 200000, maxOutput: 64000 }
const demoProvider = { id: 'demo', name: 'Madar (Demo)', baseUrl: SUPABASE_URL, apiStyle: 'openai', models: [demoModel], hasKey: true }
const cloudProvider = {
  id: 'cloud',
  name: 'Madar',
  baseUrl: SUPABASE_URL + '/functions/v1/nt-chat',
  apiStyle: 'openai',
  models: [{ id: 'nt-studio-madar', tools: false, vision: false, contextWindow: 128000, maxOutput: 20000 }],
  hasKey: true
}
let settings = {
  language: 'ar',
  workspaceRoot: 'Pilot Cloud',
  maxSteps: 100,
  commandTimeoutSec: 120,
  maxOutputTokens: 32000,
  compactAtPercent: 85,
  defaultModel: { providerId: 'cloud', modelId: 'nt-studio-madar' },
  fallbackModel: null,
  permissionMode: 'ask',
  persona: '',
  studioPrompt: '',
  agentPrompt: '',
  maxRunMs: 1800000,
  maxTotalStepsAcrossResumes: 1000
}
const demoProject = { id: 'demo-proj', slug: 'demo-project', name: 'Demo Project', description: 'Web demo project', stack: 'web', dir: 'Pilot Cloud/demo-project', createdAt: 1700000000000, updatedAt: 1700000000000 }
const sessionsById = new Map()
let sessionSeq = 0

function makeLoaded(id, mode = 'studio', title = 'محادثة جديدة') {
  sessionSeq++
  const sid = id ?? `ses_web_${sessionSeq}`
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
  status2: '',
  stuck: null,
  ownerSessionId: null
}

const histories = readJSON(HISTORY_KEY, {})
const saveHistories = () => writeJSON(HISTORY_KEY, histories)
const defaultFiles = {
  'README.md': '# Pilot Cloud\nمساحة عملك السحابية — اسأل مساعدك أن يبني لك موقعاً وسيظهر هنا كملفات.\n',
  'src/App.tsx': 'export const demo = true\n'
}
const webFiles = () => ({ ...defaultFiles, ...readJSON(FILES_KEY, {}) })
const saveWebFiles = (files) => writeJSON(FILES_KEY, files)

const CLOUD_SYSTEM = [
  'You are Madar, the cloud assistant inside Pilot web app.',
  'You run entirely in the cloud: you have no access to the user device, files, commands, browser or screen. Never claim you opened files or ran commands on their device.',
  'Answer in the user language (Arabic by default, RTL friendly).',
  'When the user asks to create a website, page, app or tool: reply briefly in Arabic, then provide the complete deliverable as fenced code blocks.',
  'For a website: output ONE complete standalone HTML document in a single ```html block with inline CSS and JS only (no external assets), rich and polished.',
  'For multiple files: output each file in its own fenced block whose info string is the file path, for example ```html:index.html then the content, or ```src/main.js.',
  'For plain questions: answer directly without code blocks unless code is genuinely helpful.'
].join('\n')

const controllers = new Map()
const LANG_FILE = { html: 'index.html', css: 'styles.css', js: 'script.js', javascript: 'script.js', ts: 'script.ts', typescript: 'script.ts', json: 'data.json', md: 'README.md', markdown: 'README.md' }

function extractFiles(text) {
  const files = []
  const clean = text.replace(/```([^\n`]*)\n([\s\S]*?)```/g, (whole, info, body) => {
    const raw = (info || '').trim()
    const lower = raw.toLowerCase()
    let path = null
    const colon = raw.indexOf(':')
    if (colon > 0 && /\.[a-z0-9]+$/i.test(raw.slice(colon + 1))) path = raw.slice(colon + 1).trim()
    else if (/^[a-z0-9_./-]+\.[a-z0-9]+$/i.test(raw) && !LANG_FILE[lower]) path = raw
    else if (LANG_FILE[lower]) path = LANG_FILE[lower]
    if (!path || !body.trim()) return whole
    files.push({ path, content: body.replace(/\n$/, '') + '\n' })
    return `[ملف تم إنشاؤه: ${path}]`
  })
  return { files, clean: clean.trim() }
}

async function cloudReply(sessionId, text) {
  emit('agent:event', { t: 'status', sessionId, phase: 'thinking' })
  const done = (message) => {
    emit('agent:event', { t: 'assistant_done', sessionId, text: message })
    emit('agent:event', { t: 'status', sessionId, phase: 'idle' })
    emit('agent:event', { t: 'run_end', sessionId, reason: 'done' })
  }
  const token = await ensureToken()
  if (!token) {
    done('سجّل الدخول أولاً لاستخدام مساعد Pilot السحابي — رصيدك المجاني بانتظارك بعد الدخول.')
    return
  }
  const history = histories[sessionId] ?? []
  if (typeof text === 'string' && text.trim()) history.push({ role: 'user', content: text })
  histories[sessionId] = history.slice(-30)
  saveHistories()
  const controller = new AbortController()
  controllers.set(sessionId, controller)
  let full = ''
  try {
    const response = await fetch(SUPABASE_URL + '/functions/v1/nt-chat', {
      method: 'POST',
      headers: { apikey: PUBLISHABLE_KEY, authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: 'nt-studio-madar',
        messages: [{ role: 'system', content: CLOUD_SYSTEM }, ...histories[sessionId]],
        stream: true,
        max_tokens: 16000
      }),
      signal: controller.signal
    })
    if (!response.ok || !response.body) {
      const body = await response.json().catch(() => null)
      if (response.status === 402) done('نفد رصيدك. اشترك في إحدى الباقات من زر الاشتراك لمتابعة استخدام نموذج مدار.')
      else if (response.status === 401) done('انتهت جلستك. سجّل الدخول مجدداً من زر الحساب ثم أعد المحاولة.')
      else done('تعذّر الوصول إلى نموذج مدار الآن (' + (body?.error ?? response.status) + '). حاول بعد قليل.')
      return
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    for (;;) {
      const { done: streamDone, value } = await reader.read()
      if (streamDone) break
      buffer += decoder.decode(value, { stream: true })
      let idx = buffer.indexOf('\n')
      while (idx >= 0) {
        const line = buffer.slice(0, idx).trim()
        buffer = buffer.slice(idx + 1)
        if (line.startsWith('data:')) {
          const raw = line.slice(5).trim()
          if (raw && raw !== '[DONE]') {
            try {
              const parsed = JSON.parse(raw)
              const delta = parsed.choices?.[0]?.delta
              if (typeof delta?.content === 'string') full += delta.content
            } catch {}
          }
        }
        idx = buffer.indexOf('\n')
      }
    }
    if (!full.trim()) throw new Error('empty_reply')
  } catch (e) {
    controllers.delete(sessionId)
    done(e?.name === 'AbortError' ? 'تم إيقاف الرد.' : 'حدث خطأ أثناء الاتصال بنموذج مدار. تحقق من الاتصال وحاول مجدداً.')
    return
  }
  controllers.delete(sessionId)
  const { files, clean } = extractFiles(full)
  if (files.length) {
    const stored = readJSON(FILES_KEY, {})
    for (const file of files) {
      stored[file.path] = file.content
      emit('agent:event', { t: 'tool_start', sessionId, callId: 'web_' + file.path, name: 'write_file', input: { path: file.path } })
      emit('agent:event', { t: 'tool_end', sessionId, callId: 'web_' + file.path, ok: true, output: file.path + ' (' + file.content.length + ' حرفاً)', ms: 1 })
    }
    saveWebFiles(stored)
    emit('fs:changed', null)
    const page = files.find((f) => f.path.endsWith('.html'))
    if (page) {
      try {
        const url = URL.createObjectURL(new Blob([page.content], { type: 'text/html' }))
        window.open(url, '_blank')
      } catch {}
    }
  }
  histories[sessionId] = [...histories[sessionId], { role: 'assistant', content: full }].slice(-30)
  saveHistories()
  emit('agent:event', { t: 'text_reset', sessionId })
  const chunks = []
  for (let i = 0; i < clean.length; i += 24) chunks.push(clean.slice(i, i + 24))
  if (!chunks.length) chunks.push(clean || full)
  for (const chunk of chunks) emit('agent:event', { t: 'text_delta', sessionId, text: chunk })
  emit('agent:event', {
    t: 'usage',
    sessionId,
    contextTokens: Math.ceil(JSON.stringify(histories[sessionId]).length / 4),
    contextWindow: 128000,
    step: 1,
    cost: 0
  })
  emit('agent:event', { t: 'assistant_done', sessionId, text: clean || full })
  emit('agent:event', { t: 'status', sessionId, phase: 'idle' })
  emit('agent:event', { t: 'run_end', sessionId, reason: 'done' })
  void fetchWallet().catch(() => {})
}

window.addEventListener('storage', (event) => {
  if (event.key === SESSION_KEY) {
    const saved = readSession()
    if (saved?.email) {
      try { localStorage.setItem(LAST_EMAIL_KEY, saved.email) } catch {}
    }
    emit('account:changed', accountState())
    if (saved?.access_token) void fetchWallet().catch(() => {})
  }
})

window.nt = {
  account: {
    state: async () => accountState(),
    wallet: async () => fetchWallet(),
    activateLicense: async (licenseKey) => {
      const token = await ensureToken()
      if (!token) throw new Error('account_required')
      const response = await authedFetch('/functions/v1/license-activate', token, { license_key: String(licenseKey ?? '').trim() })
      const data = await response.json().catch(() => null)
      if (!response.ok) throw new Error('account_license_' + (data?.error ?? 'unavailable'))
      return { status: data?.status === 'stale' ? 'stale' : 'applied', delta: Number.isSafeInteger(data?.delta) ? data.delta : undefined }
    },
    signIn: async () => {
      window.open(new URL('../sign-in.html', location.href).href, '_blank')
    },
    signOut: async () => {
      try { localStorage.removeItem(SESSION_KEY) } catch {}
      walletCache = null
      emit('account:changed', accountState())
    },
    deleteAccount: async () => {
      const token = await ensureToken()
      if (!token) throw new Error('account_required')
      const response = await authedFetch('/functions/v1/account-delete', token, {})
      if (!response.ok) throw new Error('account_delete_unavailable')
      try { localStorage.removeItem(SESSION_KEY) } catch {}
      emit('account:changed', accountState())
    },
    openCheckout: async () => {
      window.open(new URL('../plans.html', location.href).href, '_blank')
    }
  },
  providers: {
    list: async () => (readSession()?.access_token ? [cloudProvider] : [demoProvider]),
    save: async (input) => ({ id: input.id ?? 'cloud', name: input.name ?? 'Madar', baseUrl: input.baseUrl ?? cloudProvider.baseUrl, apiStyle: input.apiStyle ?? 'openai', models: input.models ?? cloudProvider.models, hasKey: true, barePath: input.barePath }),
    remove: async () => {},
    test: async () => ({ ok: true, message: 'الاتصال سليم' }),
    fetchModels: async () => cloudProvider.models
  },
  agents: {
    scan: async () => [],
    link: async () => cloudProvider
  },
  settings: {
    get: async () => settings,
    set: async (patch) => {
      settings = { ...settings, ...patch }
      return settings
    },
    defaults: async () => ({ studioPrompt: '', agentPrompt: '', workspaceRoot: 'Pilot Cloud' })
  },
  skills: {
    list: async () => [{ id: 'skill-creator', label: 'Skill Creator', labelAr: 'صانع المهارات', description: 'Create professional skills', descriptionAr: 'إنشاء مهارات احترافية', content: '', isDefault: true }],
    save: async (input) => ({ id: input.id, label: input.label, labelAr: input.labelAr, description: input.description, descriptionAr: input.descriptionAr, content: input.content }),
    remove: async () => {},
    import: async () => ({ imported: [], failed: [] })
  },
  projects: {
    list: async () => [{ ...demoProject, sessionId: 'ses_web_1' }],
    open: async () => makeLoaded(undefined, 'studio', demoProject.name),
    import: async () => null,
    undo: async () => 'لا توجد نقاط تراجع في نسخة الويب.',
    reveal: async () => {},
    delete: async () => ({ removed: true, sessions: 0 }),
    deleteAll: async () => ({ removed: 0, sessions: 0, failed: [] })
  },
  sessions: {
    create: async (mode) => makeLoaded(undefined, mode ?? 'studio'),
    createForProject: async () => makeLoaded(undefined, 'studio', demoProject.name),
    openLatest: async () => makeLoaded('ses_web_1', 'studio'),
    load: async (id) => sessionsById.get(id) ?? makeLoaded(id),
    list: async () => [...sessionsById.values()].map((l) => l.session),
    deleteAll: async () => { sessionsById.clear(); return 0 },
    setIntegrations: async (id) => (sessionsById.get(id) ?? makeLoaded(id)).session
  },
  agent: {
    send: async (sessionId, text) => cloudReply(sessionId, text),
    regenerate: async (sessionId, text) => cloudReply(sessionId, text),
    stop: async (sessionId) => {
      controllers.get(sessionId)?.abort()
      emit('agent:event', { t: 'run_end', sessionId, reason: 'stopped' })
    },
    resume: async (sessionId) => cloudReply(sessionId, undefined),
    answer: async () => {},
    emergencyStop: async () => {
      for (const controller of controllers.values()) controller.abort()
    }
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
    dragMove: async () => {}
  },
  window: {
    minimize: async () => {},
    toggleMaximize: async () => {},
    close: async () => {},
    isMaximized: async () => false
  },
  app: {
    info: async () => ({ version: '1.0.1-web', electron: '', chrome: '', node: '', platform: 'web', arch: 'cloud', userData: '', logsDir: '' }),
    openDataFolder: async () => null
  },
  fs: {
    tree: async () => {
      const files = webFiles()
      const seen = new Set()
      const nodes = []
      for (const path of Object.keys(files).sort()) {
        const parts = path.split('/')
        if (parts.length > 1 && !seen.has(parts[0])) {
          seen.add(parts[0])
          nodes.push({ name: parts[0], path: parts[0], dir: true })
        }
        if (parts.length === 1) nodes.push({ name: path, path, dir: false })
      }
      return nodes
    },
    read: async (path) => webFiles()[path] ?? '',
    pickFiles: async () => [],
    pickFolder: async () => ({ path: 'Pilot Cloud/demo-project', name: 'demo-project', entries: ['src/', 'README.md'] })
  },
  term: {
    procs: async () => [],
    replay: async () => '',
    input: async () => {},
    stop: async () => {}
  },
  on
}

if (readSession()?.access_token) {
  void fetchWallet().catch(() => {})
  emit('account:changed', accountState())
}
