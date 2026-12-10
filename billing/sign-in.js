import { AUTH_ENABLED, SUPABASE_URL, PUBLISHABLE_KEY } from './config.js?v=2'
import './effects.js?v=2'
import { siteLanguage } from './site-language.js?v=2'

const copy = {
  title: ['تسجيل الدخول — Pilot', 'Sign in — Pilot'],
  nav: ['التنقل الرئيسي', 'Main navigation'],
  home: ['الرئيسية', 'Home'],
  plans: ['الباقات', 'Plans'],
  download: ['التحميل', 'Download'],
  titleMain: ['أهلًا بعودتك إلى Pilot', 'Welcome back to Pilot'],
  intro: ['سجّل دخولك مرة واحدة لمتابعة رصيدك واشتراكاتك — في المتصفح وداخل التطبيق.', 'Sign in once to manage your credits and subscriptions — in the browser and inside the app.'],
  google: ['المتابعة مع Google', 'Continue with Google'],
  github: ['المتابعة مع GitHub', 'Continue with GitHub'],
  email: ['البريد الإلكتروني', 'Email address'],
  emailButton: ['أرسل رابط الدخول بريديًا', 'Email me a sign-in link'],
  remembered: ['سنرسل الرابط إلى بريدك المحفوظ على هذا الجهاز.', 'We will send the link to your remembered email on this device.'],
  welcome: ['رصيدك واشتراكاتك بانتظارك — سجّل الدخول وستجد كل شيء كما تركته.', 'Your credits and subscriptions are waiting — sign in and pick up right where you left off.'],
  loading: ['جارٍ التحقق من طرق الدخول…', 'Checking sign-in methods…'],
  unavailable: ['التسجيل قيد التجهيز مؤقتًا. يمكنك تصفح الموقع والباقات بحرية.', 'Sign-in is being set up right now. You can browse the site and plans freely.'],
  providerUnavailable: ['بعض طرق الدخول قيد التجهيز — جرّب البريد أو GitHub.', 'Some sign-in methods are being set up — try email or GitHub.'],
  initial: ['سنرسل لك رابطًا آمنًا لتأكيد بريدك والدخول — يصل عادة خلال دقيقة.', 'We will email you a secure link to confirm your address and sign in — usually within a minute.'],
  sending: ['جارٍ إرسال الرابط…', 'Sending your link…'],
  sent: ['أُرسل الرابط! افتحه على هذا الجهاز وفي هذا المتصفح نفسه لإتمام الدخول.', 'Link sent! Open it on this device in this same browser to finish signing in.'],
  failed: ['تعذّر إكمال تسجيل الدخول. ابدأ من جديد من هذه الصفحة — خيارات الدخول ما زالت متاحة.', 'Sign-in could not be completed. Start again from this page — your sign-in options are still here.'],
  exchange: ['جارٍ تأكيد تسجيل الدخول…', 'Confirming sign-in…'],
  desktopReady: ['تم التحقق من بريدك. افتح Pilot الآن لإكمال الربط.', 'Email verified. Open Pilot now to finish connecting.'],
  signedIn: ['تم تسجيل الدخول بنجاح. أهلًا بك في Pilot!', 'Signed in successfully. Welcome to Pilot!'],
  alreadySignedIn: ['أنت مسجل بالفعل. حمّل Pilot وسيسجل دخولك تلقائيًا بحسابك ورصيدك.', 'You are already signed in. Download Pilot and you will be signed in automatically with your account and credits.'],
  welcomeGranted: ['أهلاً بك في Pilot! حصلت على 100 كريديت مجاناً للبدء — موجودة الآن في حسابك داخل التطبيق.', 'Welcome to Pilot! You received 100 free credits to get started — they are in your account in the app now.'],
  openWeb: ['حمّل Pilot الآن', 'Download Pilot now'],
  open: ['فتح Pilot', 'Open Pilot'],
  continue: ['تابع مراجعة الباقة', 'Continue to plan review'],
  opening: ['جارٍ فتح صفحة الدفع بأمان…', 'Opening secure checkout…'],
  planError: ['تعذّر فتح هذه الباقة الآن. يمكنك الرجوع إلى الباقات والمحاولة بعد قليل.', 'We could not open this plan right now. Head back to plans and try again shortly.']
}

const storeKey = 'nt.desktop-or-browser-pkce'
const flowAge = 20 * 60 * 1000
const address = new URL(location.href)
const fragment = new URLSearchParams(address.hash.slice(1))
const challenge = fragment.get('challenge')
const state = fragment.get('state')
const desktop = /^[A-Za-z0-9_-]{43}$/.test(challenge ?? '') && /^[A-Za-z0-9_-]{24,128}$/.test(state ?? '') ? { challenge, state } : null
const loopback = desktop && /^\d{2,5}$/.test(fragment.get('port') ?? '') ? fragment.get('port') : null
const launch = !desktop && fragment.get('desktop') === '1' && /^[A-Za-z0-9_-]{24,128}$/.test(state ?? '') && /^\d{2,5}$/.test(fragment.get('port') ?? '') ? { state, port: fragment.get('port') } : null
const planQuery = address.searchParams.get('plan')
const wantedPlan = /^(starter|plus|pro)$/.test(planQuery ?? '') ? planQuery : null
const code = address.searchParams.get('code')
const incomingError = address.searchParams.has('error') || fragment.has('error')
for (const name of ['code', 'error', 'error_code', 'error_description']) address.searchParams.delete(name)
address.hash = ''
history.replaceState(null, '', address.href)

const status = document.getElementById('auth-status')
delete status.dataset.text
const emailForm = document.getElementById('email-form')
const email = document.getElementById('email')
const rememberedEmail = fragment.get('email') ?? ''
if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rememberedEmail) && rememberedEmail.length <= 254) email.value = rememberedEmail
const submitEmail = document.getElementById('email-submit')
const google = document.getElementById('google')
const github = document.getElementById('github')
const options = document.getElementById('auth-options')
const actions = document.getElementById('auth-actions')
const openStudio = document.getElementById('open-studio')
const openWeb = document.getElementById('open-web')
const continuePlan = document.getElementById('continue-plan')
const rememberedHint = document.getElementById('remembered-hint')
let statusKey = 'loading'
let providers
let session
let pendingPlan

const label = siteLanguage(copy, (t) => {
  status.textContent = t(statusKey)
  if (rememberedHint && !rememberedHint.hidden) rememberedHint.textContent = t('remembered')
})
function announce(key) {
  statusKey = key
  status.dataset.state = key
  status.textContent = label(key)
}
if (email.value && rememberedHint) {
  rememberedHint.hidden = false
  rememberedHint.textContent = label('remembered')
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

function getFlow() {
  try {
    const saved = JSON.parse(localStorage.getItem(storeKey))
    return saved && Number.isFinite(saved.expires) && saved.expires > Date.now() ? saved : null
  } catch {
    return null
  }
}

async function prepareFlow() {
  const lang = document.documentElement.lang
  const pending = { expires: Date.now() + flowAge, plan: wantedPlan, lang }
  if (desktop) {
    pending.desktopState = desktop.state
    pending.challenge = desktop.challenge
    if (loopback) pending.loopback = loopback
  } else {
    pending.verifier = base64url(crypto.getRandomValues(new Uint8Array(32)))
    pending.challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pending.verifier))))
  }
  if (launch) {
    pending.launchState = launch.state
    pending.launchPort = launch.port
  }
  localStorage.setItem(storeKey, JSON.stringify(pending))
  return pending.challenge
}

function returnURL() {
  return new URL('./sign-in.html', address.href).toString()
}

function authFetch(path, options = {}) {
  return fetch(SUPABASE_URL + '/auth/v1/' + path, {
    ...options,
    headers: { apikey: PUBLISHABLE_KEY, 'content-type': 'application/json' },
    signal: AbortSignal.timeout(10000)
  })
}

async function oauth(provider) {
  if (!providers?.[provider]) return
  try {
    const url = new URL(SUPABASE_URL + '/auth/v1/authorize')
    url.search = new URLSearchParams({
      provider,
      redirect_to: returnURL(),
      code_challenge: await prepareFlow(),
      code_challenge_method: 's256'
    })
    location.assign(url.href)
  } catch {
    announce('failed')
  }
}

google.addEventListener('click', () => { void oauth('google') })
github.addEventListener('click', () => { void oauth('github') })
emailForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  if (!providers?.email || submitEmail.disabled) return
  submitEmail.disabled = true
  announce('sending')
  try {
    const response = await authFetch('otp?' + new URLSearchParams({ redirect_to: returnURL() }), {
      method: 'POST',
      body: JSON.stringify({
        email: email.value.trim(),
        create_user: true,
        code_challenge: await prepareFlow(),
        code_challenge_method: 's256'
      })
    })
    announce(response.ok ? 'sent' : 'failed')
  } catch {
    announce('failed')
  } finally {
    submitEmail.disabled = false
  }
})

async function claimWelcome(token) {
  try {
    let device = localStorage.getItem('nt.browser-device')
    if (!/^[a-f0-9]{64}$/.test(device ?? '')) {
      device = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('')
      localStorage.setItem('nt.browser-device', device)
    }
    const response = await fetch(SUPABASE_URL + '/rest/v1/rpc/claim_welcome_credits', {
      method: 'POST',
      headers: { apikey: PUBLISHABLE_KEY, authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ p_device_key: device }),
      signal: AbortSignal.timeout(10000)
    })
    if (!response.ok) return false
    const grant = await response.json()
    return grant?.status === 'granted'
  } catch {
    return false
  }
}

async function finishSignIn() {
  const pending = getFlow()
  if (!pending || !/^[A-Za-z0-9_-]{16,128}$/.test(code ?? '')) {
    announce('failed')
    return
  }
  options.hidden = true
  if (/^[A-Za-z0-9_-]{24,128}$/.test(pending.desktopState ?? '')) {
    const params = new URLSearchParams({ code, state: pending.desktopState })
    const target = /^\d{2,5}$/.test(pending.loopback ?? '') ? 'http://127.0.0.1:' + pending.loopback + '/?' + params : 'nt-studio://account/sign-in?' + params
    openStudio.href = target
    localStorage.removeItem(storeKey)
    actions.hidden = false
    announce('desktopReady')
    if (target.startsWith('http://127.0.0.1:')) setTimeout(() => location.assign(target), 900)
    return
  }
  if (!/^[A-Za-z0-9_-]{43}$/.test(pending.verifier ?? '')) throw new Error('missing_verifier')
  announce('exchange')
  const response = await authFetch('token?grant_type=pkce', {
    method: 'POST',
    body: JSON.stringify({ auth_code: code, code_verifier: pending.verifier })
  })
  localStorage.removeItem(storeKey)
  if (!response.ok) throw new Error('session_exchange')
  const data = await response.json()
  if (typeof data.access_token !== 'string' || !data.user?.email_confirmed_at) throw new Error('unverified_session')
  session = data.access_token
  try {
    localStorage.setItem('nt.browser-session', JSON.stringify({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: data.expires_at,
      email: data.user.email
    }))
  } catch {}
  if (pending.launchState && pending.launchPort && await handToDesktop(session, pending.launchState, pending.launchPort)) return
  pendingPlan = pending.plan
  actions.hidden = false
  continuePlan.hidden = !pendingPlan
  if (openWeb) openWeb.hidden = false
  announce((await claimWelcome(session)) ? 'welcomeGranted' : 'signedIn')
}

continuePlan.addEventListener('click', async () => {
  if (!session || !pendingPlan) return
  continuePlan.disabled = true
  announce('opening')
  try {
    const response = await fetch(SUPABASE_URL + '/rest/v1/rpc/create_billing_checkout', {
      method: 'POST',
      headers: { apikey: PUBLISHABLE_KEY, authorization: 'Bearer ' + session, 'content-type': 'application/json' },
      body: JSON.stringify({ p_plan: pendingPlan }),
      signal: AbortSignal.timeout(8000)
    })
    const ticket = await response.json()
    if (!response.ok || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(ticket ?? '')) throw new Error('missing_ticket')
    const next = new URL('./plans.html', location.href)
    if (document.documentElement.lang === 'en') next.searchParams.set('lang', 'en')
    next.hash = new URLSearchParams({ plan: pendingPlan, ticket })
    session = undefined
    location.assign(next.href)
  } catch {
    announce('planError')
  } finally {
    continuePlan.disabled = false
  }
})

function readBrowserSession() {
  try {
    const saved = JSON.parse(localStorage.getItem('nt.browser-session'))
    return saved && typeof saved.access_token === 'string' && saved.access_token ? saved : null
  } catch {
    return null
  }
}

function clearSessionIfUnchanged(saved) {
  const current = readBrowserSession()
  if (current && current.refresh_token !== saved.refresh_token) return current
  try { localStorage.removeItem('nt.browser-session') } catch {}
  return null
}

async function restoreSession() {
  const saved = readBrowserSession()
  if (!saved) return null
  if (Number(saved.expires_at) * 1000 > Date.now() + 60000) return saved
  if (typeof saved.refresh_token !== 'string' || !saved.refresh_token) return null
  let response
  try {
    response = await authFetch('token?grant_type=refresh_token', {
      method: 'POST',
      body: JSON.stringify({ refresh_token: saved.refresh_token })
    })
  } catch {
    return saved
  }
  if (!response.ok) {
    if (response.status === 400 || response.status === 401) return clearSessionIfUnchanged(saved)
    return saved
  }
  const data = await response.json().catch(() => null)
  if (!data || typeof data.access_token !== 'string' || !data.access_token || !data.user?.email || typeof data.refresh_token !== 'string' || !data.refresh_token) return saved
  const next = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: data.expires_at,
    email: data.user.email
  }
  try { localStorage.setItem('nt.browser-session', JSON.stringify(next)) } catch {}
  return next
}

async function handToDesktop(token, launchState, launchPort) {
  try {
    const response = await fetch(SUPABASE_URL + '/rest/v1/rpc/create_account_bridge_ticket', {
      method: 'POST',
      headers: { apikey: PUBLISHABLE_KEY, authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(10000)
    })
    const ticket = await response.json().catch(() => null)
    if (!response.ok || !/^[a-f0-9]{64}$/.test(ticket ?? '')) return false
    const params = new URLSearchParams({ ticket, state: launchState })
    localStorage.removeItem(storeKey)
    actions.hidden = false
    announce('desktopReady')
    setTimeout(() => location.assign('http://127.0.0.1:' + launchPort + '/?' + params), 900)
    return true
  } catch {
    return false
  }
}

async function init() {
  if (!AUTH_ENABLED) {
    announce('unavailable')
    return
  }
  if (!desktop && !code && !incomingError) {
    const restored = await restoreSession()
    if (restored) {
      session = restored.access_token
      if (launch) {
        if (await handToDesktop(session, launch.state, launch.port)) return
      } else {
        options.hidden = true
        actions.hidden = false
        announce('alreadySignedIn')
        if (wantedPlan) {
          pendingPlan = wantedPlan
          continuePlan.hidden = false
          openWeb.hidden = false
          continuePlan.click()
        } else {
          location.replace(new URL('./download.html', location.href).href)
        }
        return
      }
    }
  }
  if (incomingError) {
    localStorage.removeItem(storeKey)
    announce('failed')
  } else if (code) {
    try { await finishSignIn() } catch { announce('failed') }
    if (statusKey !== 'failed') return
    options.hidden = false
  }
  let settingsData
  for (let attempt = 0; attempt < 3 && !settingsData; attempt++) {
    try {
      const response = await authFetch('settings')
      if (!response.ok) throw new Error('providers')
      settingsData = await response.json()
    } catch {
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 1200))
    }
  }
  if (!settingsData) {
    announce('unavailable')
    return
  }
  providers = settingsData.external
  google.disabled = !providers?.google
  github.disabled = !providers?.github
  email.disabled = submitEmail.disabled = !providers?.email
  if (statusKey !== 'failed') announce(!providers?.google || !providers?.github ? 'providerUnavailable' : 'initial')
}
void init()
