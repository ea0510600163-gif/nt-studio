import { siteLanguage } from './site-language.js?v=2'
import './effects.js?v=2'

const query = new URLSearchParams(location.search)
if (query.has('code') || query.has('error') || query.has('error_code')) {
  const signIn = new URL('./sign-in.html', location.href)
  signIn.search = location.search
  signIn.hash = location.hash
  location.replace(signIn.href)
}

const fragment = new URLSearchParams(location.hash.slice(1))
if (location.hash === '#plans' || fragment.has('ticket')) {
  const plans = new URL('./plans.html', location.href)
  plans.search = location.search
  plans.hash = location.hash
  location.replace(plans.href)
}

siteLanguage({
  title: ['Pilot — مساحة عمل الذكاء الاصطناعي على Windows', 'Pilot — AI Workspace for Windows'],
  nav: ['التنقل الرئيسي', 'Main navigation'],
  features: ['الإمكانات', 'Features'],
  plans: ['الباقات', 'Plans'],
  subscribeNow: ['اشترك الآن — من $2.99 شهريًا', 'Subscribe now — from $2.99/mo'],
  signIn: ['تسجيل الدخول', 'Sign in'],
  platform: ['مساحة عمل ذكاء اصطناعي لسطح مكتب Windows', 'An AI workspace for your Windows desktop'],
  headline: ['ذكاء اصطناعي لا يكتفي بالاقتراح — ينفّذ على جهازك', 'AI that does more than suggest — it gets things done on your PC'],
  intro: ['قل ما تريد بناؤه، ودع Pilot يقرؤه وينفّذه: يكتب الملفات ويعدّلها، يشغّل الأوامر والاختبارات، ويفتح المعاينة حيًّا أمامك. نموذج مدار المدمج جاهز للعمل فورًا، أو صل مزوّدي النماذج الذين تفضّلهم بمفاتيحك الخاصة.', 'Describe what you want to build — and let Pilot read, write, run and preview it live in one Windows workspace. Madar works out of the box, or bring your own model providers with your own keys.'],
  downloadPage: ['التحميل', 'Download'],
  download: ['حمّل Pilot مجانًا', 'Download Pilot free'],
  freeLine: ['تنزيل مجاني · Windows 10/11 · 100 كريديت ترحيبي عند أول دخول', 'Free download · Windows 10/11 · 100 welcome credits on first sign-in'],
  featureTitle: ['كل ما تحتاجه… في نافذة واحدة', 'Everything you need — in one window'],
  coding: ['مشروعك كاملًا تحت السيطرة', 'Your full project, under control'],
  codingBody: ['تصفّح الملفات، راجع الفروقات قبل تطبيقها، وشغّل البناء والاختبارات من طرفية مدمجة — بلا تنقّل بين النوافذ.', 'Browse files, review diffs before they apply, and run builds and tests from the built-in terminal — no window-hopping.'],
  control: ['معاينة حيّة وتحكم بسطح المكتب', 'Live preview & desktop control'],
  controlBody: ['شاهد نتيجة عمل المساعد لحظة بلحظة في معاينة مدمجة، واتركه يتحكم بالتطبيقات والنوافذ تحت نظارتك وموافقتك في كل خطوة حساسة.', 'Watch results unfold in the built-in preview, and let the agent drive apps and windows with your oversight — and approval on anything sensitive.'],
  providers: ['مدار… أو نماذجك أنت', 'Madar — or your own models'],
  providersBody: ['ابدأ بنموذج مدار المدمج، أو صل أي مزوّد تفضّله بمفتاحك الخاص؛ رصيد مدار لمحادثات النموذج المدمج فقط، وبقية المزوّدين يحاسبونك عبر حساباتهم.', 'Start with the built-in Madar model, or connect any provider with your own key. Madar credits cover the built-in model only — other providers bill through your own accounts.'],
  f4Title: ['ذاكرة تفهم مشروعك', 'Memory that knows your project'],
  f4Body: ['يحتفظ Pilot بملاحظات مشروعك وخطة عمله بين الجلسات، فيكمل من حيث توقفت — لا من الصفر في كل مرة.', 'Pilot keeps your project notes and plan between sessions, so it picks up exactly where you left off — never from scratch.'],
  f5Title: ['مهارات جاهزة… وقابلة للتوسيع', 'Skills ready to extend'],
  f5Body: ['قوالب مهارات تعلّم المساعد أسلوب عملك المفضل، ويمكنك تعديلها أو كتابة مهاراتك الخاصة وتفعيلها بنقرة.', 'Skill templates teach the agent your preferred way of working — tweak them or write your own and switch them on in one click.'],
  f6Title: ['الخطر… بقرار منك', 'Risk stays your call'],
  f6Body: ['درجتا صلاحيات واضحتان: وضع آمن يسألك قبل الحذف واستبدال الملفات والإجراءات الحساسة، ووضع كامل يمنح المساعد حرية التنفيذ عندما تختار ذلك أنت.', 'Two clear permission modes: a safe mode that asks before deletions and sensitive actions, and a full mode that lets the agent execute freely — your choice, always.'],
  builtIn: ['مدار · النموذج المدمج', 'Madar · the built-in model'],
  welcomeTitle: ['رصيد واحد… لكل جلساتك مع مدار', 'One balance for every Madar session'],
  welcomeBody: ['اشترك في باقة شهرية ويُضاف رصيدها إلى حسابك مع كل دفعة مؤكدة. تابع الرصيد والاستهلاك من داخل Pilot، وأدر التجديد أو أوقفه من رابط الاشتراك في إيصالك متى شئت.', 'Subscribe monthly and credits land in your account with each confirmed payment. Track balance and usage inside Pilot, and manage or cancel renewal from your receipt link anytime.'],
  ctaTitle: ['جاهز تبني أسرع؟', 'Ready to build faster?'],
  ctaBody: ['ثبّت Pilot على Windows وافتح أول مشروع لك اليوم. التنزيل مجاني، والباقات تبدأ من ‏$2.99 شهريًا عندما تحتاج رصيد مدار.', 'Install Pilot on Windows and open your first project today. Download is free — plans start at $2.99/month when you need Madar credits.']
})
