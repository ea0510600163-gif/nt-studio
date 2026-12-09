import { SUPABASE_URL, PUBLISHABLE_KEY } from './config.js?v=2'
import './effects.js?v=2'

const copy = {
  nav: ['التنقل الرئيسي', 'Main navigation'],
  navHome: ['الرئيسية', 'Home'],
  navAccount: ['تسجيل الدخول', 'Sign in'],
  navPlans: ['الباقات', 'Plans'],
  navHelp: ['الأسئلة الشائعة', 'FAQ'],
  navDownload: ['التحميل', 'Download'],
  headline: ['رصيد مدار… بقدر ما تبني', 'Madar credits — sized to what you build'],
  intro: ['اختر باقتك الشهرية وسيُضاف رصيدها إلى حسابك مع كل دفعة مؤكدة. تابع الرصيد والاستهلاك والحالة من داخل Pilot نفسه — بلا لوحات جانبية ولا مفاجآت.', 'Pick a monthly plan and its credits land in your account with every confirmed payment. Track balance, usage and status right inside Pilot — no side dashboards, no surprises.'],
  compare: ['قارن الباقات', 'Compare plans'],
  wallet: ['رصيد باقة Plus', 'Plus credit allotment'],
  creditUnit: ['كريدت', 'credits'],
  walletNote: ['يُضاف مع كل دفعة شهرية مؤكدة', 'Added with each confirmed monthly payment'],
  plansTitle: ['اختر رصيدك الشهري', 'Choose your monthly credits'],
  plansIntro: ['أسعار بالدولار الأمريكي، وإجمالي نهائي واضح في صفحة Gumroad قبل أي تأكيد.', 'Prices in USD, with the final total shown clearly in Gumroad before you confirm anything.'],
  loading: ['جارٍ تحميل الباقات…', 'Loading plans…'],
  unavailable: ['تعذّر تحميل الباقات الآن. يمكنك إعادة المحاولة.', 'We could not load the plans. Please try again.'],
  prelaunch: ['سنفتح الشراء فور اكتمال تجهيز الخدمة — الباقات ظاهرة للمعاينة الآن.', 'Purchases open as soon as the service is ready — plans are previewable now.'],
  coming: ['قريبًا', 'Coming soon'],
  subscribe: ['تابع إلى الدفع', 'Continue to checkout'],
  review: ['راجع الباقة', 'Review plan'],
  reviewLabel: ['مراجعة الاشتراك', 'Subscription review'],
  reviewBilling: ['الدفع الشهري', 'Monthly billing'],
  reviewCredits: ['الرصيد مع كل دفعة', 'Credits per payment'],
  reviewNote: ['الإجمالي النهائي والضرائب — إن وجدت — يظهران في صفحة Gumroad قبل تأكيد الدفع. الاشتراك يتجدد شهريًا، ويمكنك إيقاف التجديد في أي وقت من رابط إدارة الاشتراك في إيصالك.', 'The final total and any taxes appear in Gumroad before you pay. Renews monthly — cancel anytime from the manage-subscription link in your receipt.'],
  reviewBack: ['رجوع للباقات', 'Back to plans'],
  signInContinue: ['سجّل الدخول للمتابعة', 'Sign in to continue'],
  checkoutFailed: ['تعذّر فتح صفحة الدفع هذه المرة، ولم يصلنا تأكيد شراء. حاول لاحقًا — وإن أكملت الدفع في Gumroad فعلًا فتحقق من إيصالك قبل المحاولة مجددًا كي لا تدفع مرتين.', 'Checkout could not open this time and no purchase was confirmed. Try again later — and if you did complete payment in Gumroad, check your receipt before retrying so you do not pay twice.'],
  checkoutUnavailable: ['الباقة ظاهرة للمعاينة، لكن تجهيز صفحة دفع Gumroad تعذّر هذه المرة — لم تُفتح أي صفحة دفع. حاول مجددًا بعد قليل.', 'The plan shows as previewable, but preparing your Gumroad checkout failed this time — no checkout page was opened. Try again shortly.'],
  checkoutExpired: ['انتهت صلاحية جلسة الدفع هذه. سجّل الدخول مجدداً ثم تابع إلى الدفع.', 'This checkout session expired. Sign in again, then continue to payment.'],
  checkoutPending: ['جارٍ تجهيز صفحة دفع آمنة عبر Gumroad…', 'Preparing secure Gumroad checkout…'],
  retry: ['إعادة المحاولة', 'Try again'],
  month: ['/ شهريًا', '/ month'],
  perCycle: ['كريدت مع كل دفعة شهرية', 'credits with each monthly payment'],
  checkoutNote: ['الدفع بأمان عبر Gumroad. يُضاف رصيد الباقة تلقائيًا بعد تأكيد الدفعة، وتدير التجديد والإلغاء من رابط الاشتراك في إيصالك.', 'Secure checkout via Gumroad. Plan credits are added automatically once payment is confirmed — manage renewal or cancellation from your receipt link.'],
  trust1: ['دفع آمن عبر Gumroad', 'Secure checkout via Gumroad'],
  trust2: ['تجديد شهري — أوقفه متى شئت من إيصالك', 'Monthly renewal — cancel anytime from your receipt'],
  trust3: ['يُضاف الرصيد بعد تأكيد الدفعة', 'Credits added after payment confirmation'],
  trust4: ['الضرائب تظهر قبل تأكيد الدفع', 'Taxes shown before you pay'],
  q1: ['أين أرى رصيدي؟', 'Where can I see my balance?'],
  a1: ['من قسم الاشتراك داخل Pilot: الرصيد المتاح والمحجوز واستهلاكك الأخير في مكان واحد.', 'From the Subscription section in Pilot: available and reserved balance plus recent usage, in one place.'],
  q2: ['ما الذي يستهلك الكريدت بالضبط؟', 'What exactly uses credits?'],
  a2: ['طلبات نموذج مدار المدمج فقط، وتُحتسب بعد كل رد حسب رموز الإدخال والإخراج ومعدل باقتك. أما مفاتيح المزوّدين الخاصة بك فتبقى على حساباتهم ولا تمس رصيد مدار.', 'Only built-in Madar model requests, settled after each reply from input/output tokens at your plan rate. Your own provider keys stay on their accounts and never touch your Madar balance.'],
  q3: ['كيف أوقف التجديد؟', 'How do I stop renewal?'],
  a3: ['من رابط إدارة الاشتراك الموجود في إيصال Gumroad: السعر وموعد التجديد ظاهران دائمًا قبل الدفع، وبدون أي التزام بعد الإلغاء.', 'From the manage-subscription link in your Gumroad receipt: price and renewal date are always shown before payment, with no commitment after you cancel.'],
  q4: ['دفعت ولم يظهر الرصيد، ماذا أفعل؟', 'I paid but credits are missing — what now?'],
  a4: ['أولًا تأكد أنك سجّلت الدخول بنفس بريد الشراء. ثم احتفظ بإيصال Gumroad وتواصل مع دعم البائع من صفحة المتجر عند الحاجة.', 'First make sure you are signed in with the same email used at checkout. Keep your Gumroad receipt and contact seller support from the store page if you still need help.'],
  store: ['متجر Gumroad', 'Gumroad store'],
  bridgeReady: ['تم التعرف على حسابك من التطبيق ✓', 'Signed in from the app ✓'],
  bridgeFailed: ['انتهت صلاحية رابط الدخول من التطبيق. سجّل الدخول من جديد للمتابعة.', 'This app link expired. Sign in again to continue.']
}

const descriptions = {
  starter: ['مثالية للمهام الخفيفة والمحادثات المتفرقة — ابدأ صغيرًا ووسّع متى احتجت.', 'Perfect for light tasks and occasional chats — start small, scale when you need to.'],
  plus: ['الأكثر توازنًا للمشاريع اليومية والعمل المتكرر — قيمة كل كريدت أفضل من Starter.', 'The sweet spot for everyday projects and regular work — better value per credit than Starter.'],
  pro: ['للمشاريع الكثيفة والجلسات الطويلة — أعلى رصيد وأفضل سعر لكل كريدت.', 'For heavy projects and long sessions — the most credits at the best per-credit price.']
}

const hash = new URLSearchParams(location.hash.slice(1))
let ticket = hash.get('ticket')
const selectedPlan = hash.get('plan')
const bridgeTicket = hash.get('bridge')
let bridgeSession
let bridgeEmail = null
if (ticket || bridgeTicket) history.replaceState(null, '', '#plans')

const catalog = document.getElementById('catalog')
const status = document.getElementById('status')
const retry = document.getElementById('retry')
const language = document.getElementById('language')

let lang = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'ar'
let plans = []
let statusKey = 'loading'
let checkoutBusy = false
let reviewedPlan
const dialog = document.getElementById('review')
dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close() })
const pay = document.getElementById('go-pay')
const reviewStatus = document.getElementById('review-status')

const choose = (pair) => (pair ? pair[lang === 'ar' ? 0 : 1] : '')
const msg = (key) => choose(copy[key])
const localNumber = (value) => new Intl.NumberFormat(lang === 'ar' ? 'ar-SA' : 'en-US').format(value)
const price = (amount) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount / 100)

function element(tag, className, content) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (content) node.textContent = content
  return node
}

function announce(key = '') {
  statusKey = key
  status.textContent = key ? msg(key) : ''
  status.hidden = !key
  retry.hidden = key !== 'unavailable'
}

function makeCard(plan, baseline) {
  const card = element('article', 'plan')
  card.dataset.featured = String(plan.id === 'plus')
  card.dataset.selected = String(plan.id === selectedPlan)
  const header = element('div', 'plan-head')
  header.append(element('h3', '', plan.name))
  const difference = baseline ? Math.round(100 * (1 - (plan.price_usd_cents * baseline.credits) / (baseline.price_usd_cents * plan.credits))) : 0
  if (difference > 0) {
    const tag = lang === 'ar' ? 'أقل ' + localNumber(difference) + '٪ لكل كريدت' : localNumber(difference) + '% less per credit'
    const comparison = element('span', 'offer', tag)
    comparison.title = lang === 'ar' ? 'مقارنةً بباقة Starter' : 'Compared with Starter'
    header.append(comparison)
  }
  const cost = element('p', 'price')
  const value = element('b', '', price(plan.price_usd_cents))
  value.dir = 'ltr'
  cost.append(value, element('span', '', msg('month')))
  const credits = element('p', 'allotment')
  credits.append(element('strong', '', localNumber(plan.credits)), document.createTextNode(' ' + msg('perCycle')))
  const action = element('button', plan.id === 'plus' ? 'button primary' : 'button secondary', msg(plan.checkout_available ? 'review' : 'coming'))
  action.type = 'button'
  action.disabled = !plan.checkout_available || checkoutBusy
  action.addEventListener('click', () => openReview(plan))
  card.append(header, cost, element('p', 'plan-desc', descriptions[plan.id] ? choose(descriptions[plan.id]) : plan.name), credits, action)
  return card
}

function render() {
  const baseline = plans.find((plan) => plan.id === 'starter')
  const plus = plans.find((plan) => plan.id === 'plus')
  document.getElementById('preview-wallet').hidden = !plus
  document.getElementById('preview-credits').textContent = plus ? localNumber(plus.credits) : ''
  catalog.replaceChildren(...plans.map((plan) => makeCard(plan, baseline)))
  announce(statusKey)
}

function translate() {
  document.documentElement.lang = lang
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  document.title = lang === 'ar' ? 'باقات مدار — Pilot' : 'Madar plans — Pilot'
  language.textContent = lang === 'ar' ? 'EN' : 'عربي'
  language.lang = lang === 'ar' ? 'en' : 'ar'
  language.setAttribute('aria-label', lang === 'ar' ? 'English' : 'العربية')
  document.querySelectorAll('[data-copy]').forEach((node) => { node.textContent = msg(node.dataset.copy) })
  document.querySelectorAll('[data-copy-aria]').forEach((node) => { node.setAttribute('aria-label', msg(node.dataset.copyAria)) })
  document.querySelectorAll('[data-local-link]').forEach((node) => {
    const link = new URL(node.href)
    if (lang === 'en') link.searchParams.set('lang', 'en')
    else link.searchParams.delete('lang')
    node.href = link.href
  })
  const navAccount = document.querySelector('.nav-account')
  if (navAccount && bridgeEmail) {
    navAccount.textContent = bridgeEmail
    navAccount.dataset.bridge = 'true'
    navAccount.setAttribute('title', bridgeEmail)
  }
  render()
}

function openReview(plan) {
  reviewedPlan = plan
  document.getElementById('review-title').textContent = plan.name
  document.getElementById('review-price').textContent = price(plan.price_usd_cents)
  document.getElementById('review-credits').textContent = localNumber(plan.credits) + ' ' + msg('creditUnit')
  pay.textContent = selectedPlan === plan.id && ticket ? msg('subscribe') : msg('signInContinue')
  reviewStatus.hidden = true
  dialog.showModal()
}

pay.addEventListener('click', () => {
  if (!reviewedPlan || checkoutBusy) return
  if (selectedPlan === reviewedPlan.id && ticket) void checkout(reviewedPlan.id)
  else {
    const signIn = new URL('./sign-in.html', location.href)
    signIn.searchParams.set('plan', reviewedPlan.id)
    if (lang === 'en') signIn.searchParams.set('lang', 'en')
    location.assign(signIn.href)
  }
})

async function loadCatalog() {
  catalog.setAttribute('aria-busy', 'true')
  announce('loading')
  try {
    const response = await fetch(SUPABASE_URL + '/rest/v1/rpc/get_billing_catalog', {
      method: 'POST',
      headers: { apikey: PUBLISHABLE_KEY, 'content-type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(8000)
    })
    if (!response.ok) throw new Error('catalog')
    const data = await response.json()
    if (!Array.isArray(data)) throw new Error('catalog')
    plans = data.filter((plan) => plan && plan.interval === 'month' && typeof plan.id === 'string' &&
      typeof plan.name === 'string' && Number.isSafeInteger(plan.price_usd_cents) && plan.price_usd_cents > 0 &&
      Number.isSafeInteger(plan.credits) && plan.credits > 0)
    if (!plans.length) throw new Error('catalog')
    statusKey = plans.some((plan) => plan.checkout_available) ? '' : 'prelaunch'
  } catch {
    plans = []
    statusKey = 'unavailable'
  } finally {
    catalog.setAttribute('aria-busy', 'false')
    render()
  }
}

async function checkout(plan) {
  checkoutBusy = true
  pay.disabled = true
  reviewStatus.hidden = false
  reviewStatus.textContent = msg('checkoutPending')
  try {
    const response = await fetch(SUPABASE_URL + '/functions/v1/billing-checkout', {
      method: 'POST',
      headers: { apikey: PUBLISHABLE_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ plan, ticket }),
      signal: AbortSignal.timeout(8000)
    })
    if (response.status === 410) {
      ticket = null
      pay.textContent = msg('signInContinue')
      throw new Error('checkout_expired')
    }
    if (!response.ok) throw new Error(response.status === 503 ? 'checkout_unavailable' : 'checkout')
    const url = new URL((await response.json()).url)
    if (url.protocol !== 'https:' || !/^[a-z0-9-]+[.]gumroad[.]com$/.test(url.hostname) ||
        url.port || url.username || url.password || !/^\/l\/[a-zA-Z0-9_-]+$/.test(url.pathname)) throw new Error('checkout')
    location.assign(url.href)
  } catch (error) {
    reviewStatus.textContent = msg(
      error instanceof Error && error.message === 'checkout_unavailable'
        ? 'checkoutUnavailable'
        : error instanceof Error && error.message === 'checkout_expired'
          ? 'checkoutExpired'
          : 'checkoutFailed'
    )
  } finally {
    checkoutBusy = false
    pay.disabled = false
  }
}

language.addEventListener('click', () => {
  lang = lang === 'ar' ? 'en' : 'ar'
  const url = new URL(location.href)
  if (lang === 'en') url.searchParams.set('lang', 'en')
  else url.searchParams.delete('lang')
  history.replaceState(null, '', url)
  translate()
})
async function connectBridge(rawTicket) {
  const exchange = await fetch(SUPABASE_URL + '/functions/v1/account-bridge', {
    method: 'POST',
    headers: { apikey: PUBLISHABLE_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'exchange', ticket: rawTicket }),
    signal: AbortSignal.timeout(10000)
  })
  if (!exchange.ok) throw new Error('bridge_exchange')
  const exchanged = await exchange.json()
  if (typeof exchanged?.token_hash !== 'string' || typeof exchanged?.email !== 'string') throw new Error('bridge_exchange')
  const verify = await fetch(SUPABASE_URL + '/auth/v1/verify', {
    method: 'POST',
    headers: { apikey: PUBLISHABLE_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'magiclink', token_hash: exchanged.token_hash }),
    signal: AbortSignal.timeout(10000)
  })
  if (!verify.ok) throw new Error('bridge_verify')
  const sessionData = await verify.json()
  if (typeof sessionData.access_token !== 'string' || !sessionData.user?.email_confirmed_at) throw new Error('bridge_verify')
  bridgeSession = sessionData.access_token
  bridgeEmail = exchanged.email
  const navAccount = document.querySelector('.nav-account')
  if (navAccount) {
    navAccount.textContent = bridgeEmail
    navAccount.dataset.bridge = 'true'
    navAccount.setAttribute('title', bridgeEmail)
  }
  announce('bridgeReady')
}

async function resumeBridgeCheckout() {
  if (!bridgeSession || !selectedPlan || checkoutBusy) return
  try {
    const response = await fetch(SUPABASE_URL + '/rest/v1/rpc/create_billing_checkout', {
      method: 'POST',
      headers: { apikey: PUBLISHABLE_KEY, authorization: 'Bearer ' + bridgeSession, 'content-type': 'application/json' },
      body: JSON.stringify({ p_plan: selectedPlan }),
      signal: AbortSignal.timeout(10000)
    })
    const created = await response.json().catch(() => null)
    if (!response.ok || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(created ?? '')) throw new Error('bridge_ticket')
    ticket = created
    const plan = plans.find((item) => item.id === selectedPlan)
    if (plan) openReview(plan)
  } catch {
    announce('bridgeFailed')
  }
}

retry.addEventListener('click', () => { void loadCatalog() })
translate()
void loadCatalog().then(async () => {
  if (!bridgeTicket) return
  try {
    await connectBridge(bridgeTicket)
    await resumeBridgeCheckout()
  } catch {
    announce('bridgeFailed')
  }
})
