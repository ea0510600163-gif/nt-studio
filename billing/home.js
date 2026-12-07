import { siteLanguage } from './site-language.js'

const fragment = new URLSearchParams(location.hash.slice(1))
if (location.hash === '#plans' || fragment.has('ticket')) {
  const plans = new URL('./plans.html', location.href)
  plans.search = location.search
  plans.hash = location.hash
  location.replace(plans.href)
}

siteLanguage({
  title: ['NT Studio — بيئة عمل بالذكاء الاصطناعي على Windows', 'NT Studio — AI workspace for Windows'],
  nav: ['التنقل الرئيسي', 'Main navigation'],
  features: ['الإمكانات', 'Features'],
  plans: ['الباقات', 'Plans'],
  signIn: ['تسجيل الدخول', 'Sign in'],
  platform: ['بيئة عمل للذكاء الاصطناعي على Windows', 'AI workspace for Windows'],
  headline: ['من أول فكرة إلى آخر فحص.', 'From first idea to final check.'],
  intro: ['افتح مشروعك، صف ما تريد بناءه، وتابع تعديل الملفات وتشغيل الأوامر ومعاينة النتيجة في مساحة عمل واحدة.', 'Open a project, describe what you want to build, and follow file edits, commands, and previews in one workspace.'],
  downloadPage: ['التحميل', 'Download'],
  download: ['تحميل لنظام Windows', 'Download for Windows'],
  example: ['مثال على سير العمل', 'Example workflow'],
  prompt: ['افحص المشروع، شغّل الاختبارات، ثم افتح المعاينة.', 'Inspect the project, run the tests, and open the preview.'],
  step1: ['قراءة ملفات المشروع', 'Read project files'],
  step2: ['تشغيل الاختبارات وعرض النتيجة', 'Run tests and show the outcome'],
  step3: ['فتح المعاينة في الاستوديو', 'Open the preview inside Studio'],
  featureTitle: ['أدواتك الأساسية في متناولك', 'Your essential tools in one place'],
  coding: ['تطوير المشروع', 'Build your project'],
  codingBody: ['راجع الملفات والتغييرات، وشغّل المشروع والاختبارات من الطرفية.', 'Review files and diffs, then run your project and tests from the terminal.'],
  control: ['معاينة وتحكّم', 'Preview and control'],
  controlBody: ['شاهد النتيجة فورًا، وراقب عمل المساعد على سطح المكتب وتدخّل عند الحاجة.', 'Preview results while the assistant works on your desktop, and step in whenever you need to.'],
  providers: ['مرونة في اختيار النموذج', 'Pick your model'],
  providersBody: ['اختر مدار عند توفره، أو أضف مزوّد النموذج الذي تستخدمه بمفتاحك.', 'Choose Madar when it becomes available, or connect your preferred provider with your own key.'],
  builtIn: ['مدار · النموذج المدمج', 'Madar · built-in model'],
  welcomeTitle: ['ابدأ بـ100 كريدت ترحيبية', 'Start with 100 welcome credits'],
  welcomeBody: ['عرض الإطلاق للحسابات الجديدة المؤهلة بعد التحقق. تابع حالة الاشتراكات في صفحة الباقات.', 'A launch offer for eligible, verified new accounts. Check the plans page for subscription availability.']
})
