import { AUTH_ENABLED, SUPABASE_URL, PUBLISHABLE_KEY } from './config.js'
import { siteLanguage } from './site-language.js'

const copy = {
  title: ['تسجيل الدخول — NT Studio', 'Sign in — NT Studio'],
  nav: ['التنقل الرئيسي', 'Main navigation'],
  home: ['الرئيسية', 'Home'],
  plans: ['الباقات', 'Plans'],
  titleMain: ['أهلًا بك في NT Studio', 'Welcome to NT Studio'],
  intro: ['أنشئ حسابًا أو سجّل الدخول لمتابعة رصيدك واشتراكاتك.', 'Create an account or sign in to manage your credits and subscriptions.'],
  google: ['المتابعة مع Google', 'Continue with Google'],
  github: ['المتابعة مع GitHub', 'Continue with GitHub'],
  email: ['البريد الإلكتروني', 'Email address'],
  emailButton: ['أرسل رابط الدخول', 'Send sign-in link'],
  welcome: ['100 كريدت ترحيبية للحسابات الجديدة المؤهلة عند إطلاق الخدمة.', '100 welcome credits for eligible new accounts at launch.'],
  loading: ['جارٍ التحقق من طرق الدخول…', 'Checking sign-in methods…'],
  unavailable: ['التسجيل قيد التجهيز. يمكنك تصفح الموقع والباقات.', 'Sign-in is being set up. You can browse the site and plans.'],
  providerUnavailable: ['بعض طرق الدخول قيد التجهيز.', 'Some sign-in methods are being set up.'],
  initial: ['سنرسل رابطًا لتأكيد البريد والدخول.', 'We will send you a link to verify your email and sign in.'],
  sending: ['جارٍ إرسال الرابط…', 'Sending your link…'],
  sent: ['أرسلنا رابط الدخول. افتحه على الجهاز والمتصفح نفسيهما.', 'We sent a sign-in link. Open it on this device in this browser.'],
  failed: ['تعذّر إكمال تسجيل الدخول. أعد المحاولة من هذه الصفحة.', 'Sign-in could not be completed. Start again on this page.'],
  exchange: ['جارٍ تأكيد تسجيل الدخول…', 'Confirming sign-in…'],
  desktopReady: ['تم التحقق. افتح NT Studio لإكمال الربط.', 'Verification complete. Open NT Studio to finish connecting.'],
  signedIn: ['أنت مسجّل الدخول.', 'You are signed in.'],
  open: ['فتح NT Studio', 'Open NT Studio'],
  continue: ['تابع مراجعة الباقة', 'Continue to plan review'],
  opening: ['جارٍ تجهيز الباقة…', 'Preparing your plan…'],
  planError: ['تعذّر فتح هذه الباقة الآن. يمكنك الرجوع للباقات.', 'We could not open this plan. You can go back to the plans page.']
}

const storeKey = 'nt.desktop-or-browser-pkce'
const flowAge = 20 * 60 * 1000
const address = new URL(location.href)
const fragment = new URLSearchParams(address.hash.slice(1))
const challenge = fragment.get('challenge')
const state = fragment.get('state')
const desktop = /^[A-Za-z0-9_-]{43}$/.test(challenge ?? '') && /^[A-Za-z0-9_-]{24,128}$/.test(state ?? '') ? { challenge, state } : null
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
const submitEmail = document.getElementById('email-submit')
const google = document.getElementById('google')
const github = document.getElementById('github')
const options = document.getElementById('auth-options')
const actions = document.getElementById('auth-actions')
const openStudio = document.getElementById('open-studio')
const continuePlan = document.getElementById('continue-plan')
let statusKey = 'loading'
let providers
let session
let pendingPlan

const label = siteLanguage(copy, (t) => { status.textContent = t(statusKey) })
function announce(key) {
  statusKey = key
  status.textContent = label(key)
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
  } else {
    pending.verifier = base64url(crypto.getRandomValues(new Uint8Array(32)))
    pending.challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pending.verifier))))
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

async function finishSignIn() {
  const pending = getFlow()
  if (!pending || !/^[A-Za-z0-9_-]{16,128}$/.test(code ?? '')) {
    announce('failed')
    return
  }
  options.hidden = true
  if (/^[A-Za-z0-9_-]{24,128}$/.test(pending.desktopState ?? '')) {
    openStudio.href = 'nt-studio://account/sign-in?' + new URLSearchParams({ code, state: pending.desktopState })
    localStorage.removeItem(storeKey)
    actions.hidden = false
    announce('desktopReady')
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
  pendingPlan = pending.plan
  actions.hidden = false
  continuePlan.hidden = !pendingPlan
  announce('signedIn')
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

async function init() {
  if (!AUTH_ENABLED) {
    announce('unavailable')
    return
  }
  if (incomingError) {
    localStorage.removeItem(storeKey)
    announce('failed')
    return
  }
  if (code) {
    try { await finishSignIn() } catch { announce('failed') }
    if (statusKey !== 'failed') return
    options.hidden = false
  }
  try {
    const response = await authFetch('settings')
    if (!response.ok) throw new Error('providers')
    providers = (await response.json()).external
    google.disabled = !providers?.google
    github.disabled = !providers?.github
    email.disabled = submitEmail.disabled = !providers?.email
    if (statusKey !== 'failed') announce(!providers?.google || !providers?.github ? 'providerUnavailable' : 'initial')
  } catch {
    announce('unavailable')
  }
}
void init()
