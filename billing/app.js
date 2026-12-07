import { SUPABASE_URL, PUBLISHABLE_KEY } from './config.js'

const copy = {
  nav: ['التنقل الرئيسي', 'Main navigation'],
  navHome: ['الرئيسية', 'Home'],
  navAccount: ['تسجيل الدخول', 'Sign in'],
  navPlans: ['الباقات', 'Plans'],
  navHelp: ['الأسئلة الشائعة', 'FAQ'],
  headline: ['نموذج مدار، برصيد يناسب عملك.', 'The built-in model, with credits that fit your work.'],
  intro: ['شغّل محادثاتك ومشاريعك باستخدام نموذج مدار. اختر رصيدك الشهري، وتابع استخدامه من داخل التطبيق.', 'Power your chats and projects with Madar. Choose your monthly credits and track usage in the app.'],
  compare: ['قارن الباقات', 'Compare plans'],
  wallet: ['رصيد باقة Plus', 'Plus credit allotment'],
  creditUnit: ['كريدت', 'credits'],
  walletNote: ['يُضاف مع كل دفعة شهرية مؤكدة', 'Added with each confirmed monthly payment'],
  plansTitle: ['اختر رصيدك الشهري', 'Choose your monthly credits'],
  plansIntro: ['تظهر العملة والإجمالي النهائي في Gumroad قبل تأكيد الاشتراك.', 'Gumroad shows the currency and final total before you subscribe.'],
  loading: ['جارٍ تحميل الباقات…', 'Loading plans…'],
  unavailable: ['تعذّر تحميل الباقات الآن. يمكنك إعادة المحاولة.', 'We could not load the plans. Please try again.'],
  prelaunch: ['سيتاح الشراء عند اكتمال تجهيز الخدمة.', 'Purchases will open when the service is ready.'],
  coming: ['قريبًا', 'Coming soon'],
  subscribe: ['تابع إلى الدفع', 'Continue to checkout'],
  review: ['راجع الباقة', 'Review plan'],
  reviewLabel: ['مراجعة الاشتراك', 'Subscription review'],
  reviewBilling: ['الدفع الشهري', 'Monthly billing'],
  reviewCredits: ['الرصيد مع كل دفعة', 'Credits per payment'],
  reviewNote: ['يظهر الإجمالي النهائي والضرائب، إن وجدت، في Gumroad قبل تأكيد الدفع. يتجدد الاشتراك شهريًا ويمكن إيقاف التجديد من إيصال Gumroad.', 'Gumroad shows the final total and any taxes before payment. The plan renews monthly. Manage your renewal from your receipt.'],
  reviewBack: ['رجوع للباقات', 'Back to plans'],
  signInContinue: ['سجّل الدخول للمتابعة', 'Sign in to continue'],
  checkoutFailed: ['تعذّر فتح الدفع. ابدأ مجددًا من تطبيق NT Studio.', 'Checkout could not open. Start again from NT Studio.'],
  checkoutPending: ['جارٍ تجهيز صفحة الدفع…', 'Preparing checkout…'],
  retry: ['إعادة المحاولة', 'Try again'],
  month: ['/ شهريًا', '/ month'],
  perCycle: ['كريدت مع كل دفعة شهرية', 'credits with each monthly payment'],
  checkoutNote: ['الدفع عبر Gumroad. يُضاف رصيد الباقة إلى حسابك بعد تأكيد الدفعة، وتدير التجديد من رابط الاشتراك في الإيصال.', 'Checkout is handled by Gumroad. Credits reach your account after payment is confirmed. Manage renewal from your receipt.'],
  q1: ['أين أرى الرصيد؟', 'Where can I see my balance?'],
  a1: ['افتح قسم الاشتراك في NT Studio لعرض الرصيد المتاح على حسابك.', 'Open Subscription in NT Studio to see your available credits.'],
  q2: ['ما الذي يستهلك الكريدت؟', 'What uses my credits?'],
  a2: ['طلبات مدار وحدها تُخصم من رصيدك في NT Studio. المزوّدون الذين تضيفهم بمفاتيحك يحاسبونك عبر حساباتك لديهم.', 'Madar uses your NT Studio balance. Providers connected with your own keys bill through your accounts with them.'],
  q3: ['كيف ألغي التجديد؟', 'How do I cancel renewal?'],
  a3: ['افتح رابط إدارة الاشتراك في إيصال Gumroad لإيقاف التجديد. يظهر السعر والموعد قبل الدفع وتجد تفاصيله في إيصالك.', 'Open the manage subscription link in your Gumroad receipt to stop renewal. Billing details are shown at checkout and on your receipt.'],
  q4: ['ماذا لو لم يظهر الرصيد بعد الدفع؟', 'What if my credits are missing after checkout?'],
  a4: ['تحقّق من أنك تستخدم الحساب الذي بدأت الشراء منه. احتفظ بإيصال Gumroad للرجوع إلى دعم البائع عند الحاجة.', 'Check that you are signed in to the account that started the purchase. Keep your Gumroad receipt if you need seller support.'],
  store: ['متجر Gumroad', 'Gumroad store']
}

const descriptions = {
  starter: ['للمهام الخفيفة والمحادثات بين وقت وآخر.', 'For lighter tasks and occasional conversations.'],
  plus: ['للمشاريع اليومية وجلسات العمل المتكررة.', 'For everyday projects and regular work sessions.'],
  pro: ['للمشاريع الكثيفة والاستخدام المتواصل.', 'For larger projects and frequent use.']
}

const hash = new URLSearchParams(location.hash.slice(1))
const ticket = hash.get('ticket')
const selectedPlan = hash.get('plan')
if (ticket) history.replaceState(null, '', '#plans')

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
const pay = document.getElementById('go-pay')
const reviewStatus = document.getElementById('review-status')

const choose = (pair) => pair[lang === 'ar' ? 0 : 1]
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
  document.title = lang === 'ar' ? 'باقات مدار — NT Studio' : 'Madar plans — NT Studio'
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
    if (!response.ok) throw new Error('checkout')
    const url = new URL((await response.json()).url)
    if (url.protocol !== 'https:' || !/^[a-z0-9-]+[.]gumroad[.]com$/.test(url.hostname) ||
        url.port || url.username || url.password || !/^\/l\/[a-zA-Z0-9_-]+$/.test(url.pathname)) throw new Error('checkout')
    location.assign(url.href)
  } catch {
    reviewStatus.textContent = msg('checkoutFailed')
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
retry.addEventListener('click', () => { void loadCatalog() })
translate()
void loadCatalog()
