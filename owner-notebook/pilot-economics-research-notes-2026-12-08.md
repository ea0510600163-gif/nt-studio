

توصي صفحة Chat Completions في SubQ بحد `max_tokens` أعلى من 16,000 أو حذفه، لأن التفكير يستهلك من نفس حد الإخراج وقد يترك `content` فارغًا عند بلوغ الحد. صفحة أسرار Supabase الحالية تسرد `SUPABASE_PUBLISHABLE_KEYS` و`SUPABASE_SECRET_KEYS` الافتراضيين، وتضع `SUPABASE_ANON_KEY` و`SUPABASE_SERVICE_ROLE_KEY` ضمن المفاتيح القديمة.

- SubQ Chat Completions: https://docs.subq.ai/endpoints/chat-completions-api/
- Supabase Edge Function secrets: https://supabase.com/docs/guides/functions/secrets.md

التحقق المباشر من الوثائق في 8 ديسمبر 2026 أكد أن Supabase CLI v3 يستهدف البيئة المحلية افتراضيًا ويتطلب خيار `--remote` للتغييرات المستضافة؛ أوامر الإصدار 3.5.0 تعلن صراحةً `--remote[=<ref>]` لكل من `db push` و`functions deploy` و`secrets set`. وثائق SubQ تسرد `usage.prompt_tokens` و`usage.completion_tokens`، وتوصي بحد إخراج أعلى من 16,000 أو حذفه. لم توثق صفحة Chat Completions حقل `stream_options` في قائمة الطلبات، لذلك لا ينبغي افتراض دعمه؛ سأحذف تمريره إلى SubQ وأستخدم usage إن وصل في SSE مع احتياط الحساب عند غيابه.

- Supabase changelog: https://supabase.com/changelog.md
- Supabase Edge Function secrets: https://supabase.com/docs/guides/functions/secrets.md
- Supabase CLI 3.5.0 help: تمت مراجعته محليًا عبر `npx --yes supabase@3.5.0 ... --help`
- SubQ Chat Completions: https://docs.subq.ai/endpoints/chat-completions-api/

## حالة التشغيل بعد تصحيح موصل Supabase — 2026-12-08

أعاد موصل Supabase مشروع `nt-studio` بالمعرّف `odtsddwvillhlzrvsvqt` وحالة `ACTIVE_HEALTHY` في `eu-central-1`. قاعدة البيانات Postgres 17.12.0.002. سجل الترحيلات الحي يحتوي `subscriptions_core` بالإصدار `20261207130126` و`verified_gumroad_payments` بالإصدار `20261207162646`. ترحيل تسوية تجاوز الكريدت المحلي `20261208161006_settle_credit_overages.sql` غير مطبق بعد.

نتيجة استعلام القراءة من `plans` و`billing_products` مطابقة للمنتجات: Starter ‏299 سنتًا و1,000 كريدت، Gumroad ID `JRwNtPP8qpc0xs9_qttjPw==` والرابط https://eyamy.gumroad.com/l/rqqiax؛ Plus ‏599 سنتًا و2,500 كريدت، ID `TiXkunqCz4bMcJ3qhzuLTQ==` والرابط https://eyamy.gumroad.com/l/sidfhn؛ Pro ‏999 سنتًا و5,500 كريدت، ID `JkuBMZMbtg5eZB5jvcqNUw==` والرابط https://eyamy.gumroad.com/l/dxpis. كل صفوف الباقات الثلاث مفعّل فيها `checkout_enabled=true`.

موصل Gumroad أكد نشر المنتجات الثلاث الشهرية بأسعار 2.99 و5.99 و9.99 دولار. المنتج التجريبي `Test Monthly Subscription` بسعر 5 دولارات غير منشور؛ ومنتج الاختبار الأحادي بسعر دولار واحد غير منشور أيضًا. لذلك شراء الاختبار المطلوب يكون من Starter الحقيقي بسعر 2.99 دولار، لا من المنتجين التجريبيين.

### حالة تسجيل الدخول ومرجع OAuth

أعاد إعداد Auth العام `email=true` و`github=true` و`google=false`. تسجيل Google غير مفعّل في المشروع الحي. تذكر وثائق Supabase أن تفعيله على الويب يحتاج OAuth Client ID وClient Secret من Google Auth Platform، مع إضافة رابط `https://odtsddwvillhlzrvsvqt.supabase.co/auth/v1/callback` إلى Authorized redirect URIs. رابط التطبيق يُضاف إلى Authorized JavaScript origins. المرجع: https://supabase.com/docs/guides/auth/social-sign-in/auth-google.md.

الإصدار الرسمي الحالي من GitHub CLI في 8 ديسمبر 2026 هو 2.106.1. تنزيل Windows x64 ZIP طابق البصمة المنشورة رسميًا. مصادر الإصدار والتثبيت والبصمة: https://github.com/cli/cli/releases وhttps://github.com/cli/cli/blob/trunk/docs/install_windows.md وhttps://github.com/cli/cli/releases/download/v2.106.1/gh_2.106.1_checksums.txt.

### حالة موقع GitHub Pages

مستودع `nt-studio-billing` عام وفرع Pages المصدر هو `main`. نُشر commit `3c234efbf1bff85380fe5e6fa22f250f82ac44ab` إلى `main`، ثم نجح بناء Pages رقم `48123128228`: https://github.com/ea0510600163-gif/nt-studio-billing/actions/runs/48123128228. الصفحة الرئيسية وتسجيل الدخول والباقات أعادت HTTP 200 من https://ea0510600163-gif.github.io/nt-studio-billing/.

اقتصر commit على الملفات الخمسة المراجعة: `index.html` و`home.js` و`app.js` و`sign-in.html` و`sign-in.js`. تحققت من ظهور النص المحدث في الصفحة الرئيسية وتسجيل الدخول بعد النشر.

ما زالت وظائف `billing-checkout` و`billing-wallet` و`gumroad-webhook` منشورة بالإصدار 1. لم تُنشر `nt-chat` أو `license-activate`. سجل الترحيلات الحي يؤكد الإصدار `20261208172716`، وأصبح اسم الملف المحلي `20261208172716_settle_credit_overages.sql` مطابقًا له؛ لم يُعَد تنفيذ SQL.

فحص Supabase Advisors في الحالة الحالية أظهر تنبيهات متوقعة لدوال `SECURITY DEFINER` المكشوفة (`get_billing_catalog` للقراءة العامة، و`claim_welcome_credits` و`create_billing_checkout` للمستخدم المسجل)، كما أظهر أن حماية كلمات المرور المسرّبة معطلة، وأربع ملاحظات أداء عن سياسات RLS، وأربع مفاتيح أجنبية غير مفهرسة. لا توجد أسرار محفوظة في هذا السجل.


## تحقق أسعار SubQ الحالي — 2026-12-08

وثائق SubQ الرسمية تسجل `subq-savant-1.4` بحالة Preview وسياق 4M، لكنها تعرض تسعيرًا مجانيًا للإدخال والإخراج والتخزين المؤقت وقت الفحص. إعلان Subquadratic الرسمي يعرض السعر القياسي $0.10 لكل مليون رمز إدخال و$0.50 لكل مليون رمز إخراج و$0.01 للرموز المخزنة مؤقتًا، ويصف الخدمة بأنها مدفوعة حسب الاستخدام. هذا تعارض بين صفحات المزود نفسه؛ لم يتم التحقق من السعر الفعلي على مفتاح الحساب أو الرصيد/الحد المجاني. لذلك بقيت `nt-chat` غير منشورة، ولم يُحسم معدل تحويل الرموز إلى كريدت.

- صفحة النماذج الرسمية: https://docs.subq.ai/using-the-api/models/
- إعلان Subquadratic عن Savant والأسعار القياسية: https://subq.ai/introducing-subq-savant


## نتيجة الإطلاق التجريبي — 2026-12-08

### ما نُشر وما تحقق

نُشرت إصلاحات الموقع الخمسة في commit `3c234efbf1bff85380fe5e6fa22f250f82ac44ab` على `ea0510600163-gif/nt-studio-billing:main`. نجح GitHub Pages في التشغيل `48123128228`. الروابط العامة هي [الرئيسية](https://ea0510600163-gif.github.io/nt-studio-billing/)، [تسجيل الدخول](https://ea0510600163-gif.github.io/nt-studio-billing/sign-in.html)، و[الباقات](https://ea0510600163-gif.github.io/nt-studio-billing/plans.html). أعادت جميعها HTTP 200، وظهر نص الرصيد الترحيبي المحدّث في الرئيسية وتسجيل الدخول.

بعد مواءمة اسم الترحيل المحلي مع الإصدار الحي، نجح `npm run typecheck` و`npm test` (446/446) و`npm run build`. الترحيل مطبق مسبقًا على مشروع `nt-studio` الصحيح؛ لم أعد تنفيذ DDL.

### ما لم يُنشر ولماذا

لم أعد نشر وظائف الدفع الحالية. أعاد طلب آمن غير مكتمل إلى `billing-checkout` الحالة 503 مع `checkout_unavailable`، وأعاد اختبار webhook بقيمة سر غير صحيحة 503 مع `billing_unavailable`. في الكود الحالي يتطلب تفعيل الدفع وجود `GUMROAD_ACCESS_TOKEN` و`GUMROAD_WEBHOOK_SECRET` بطول 32 حرفًا على الأقل؛ نتيجة الفحص تثبت أن شرط الإعداد غير مستوفى، لكنها لا تحدد أي قيمة بعينها. لم أقرأ أي قيمة سرية ولم أنفذ شراءً. أضافت المحاولة المحلية لسرد أسرار Supabase خطأ 401 `Invalid access token`، لذلك تعذر فحص الأسماء عبر CLI.

وظيفة `license-activate` غير منشورة وتعيد 404؛ التطبيق الحالي يستدعيها عند تفعيل ترخيص، وهي تعتمد على إعداد Gumroad نفسه. وظيفة `nt-chat` غير منشورة وتعيد 404 أيضًا. لم أنشرها لأن وثائق SubQ في تاريخ الفحص تعرض Savant 1.4 كمعاينة مجانية، بينما إعلان Subquadratic الرسمي يعرض أسعارًا قياسية مدفوعة، ولم يُتحقق من سعر مفتاح الحساب أو معدل تحويل السعر إلى كريدت. يلزم حسم ذلك قبل إتاحة استخدام مدفوع.

أعاد `billing-wallet` للحركة غير المسجلة دخولًا 401 `verified_session_required`؛ هذا تحقق من حارس المصادقة فقط، وليس اختبارًا لمحفظة حساب حي. إعدادات الدخول العام ما زالت `email=true` و`github=true` و`google=false`. لم أجرِ إنشاء حساب حي أو اختبار تسجيل الدخول في هذه الجولة، ولم تُفعّل Google لغياب بيانات OAuth.

### ما يحتاجه المالك لإكمال اختبار الدفع

أضف `GUMROAD_ACCESS_TOKEN` و`GUMROAD_WEBHOOK_SECRET` في أسرار Edge Functions لمشروع `odtsddwvillhlzrvsvqt`، وتأكد أن سر webhook لا يقل عن 32 حرفًا. بعد ذلك يمكن نشر ملفات `billing-checkout` و`billing-wallet` و`gumroad-webhook` و`license-activate` الحالية، ثم إعادة الاختبار الآمن قبل أي شراء. لا ترسل القيم السرية في المحادثة.

لم يُنشر مستودع تطبيق NT Studio أو المثبّت؛ بقيت تغييرات التطبيق المحلية على فرع الصيانة `fix/robot-pro-20261208`. لم أجرِ أي عملية شراء. بعد إكمال إعداد الأسرار ونشر الدوال، يجري المالك بنفسه عملية اختبار Starter بسعر $2.99 ويتحقق من ظهور الرصيد.

## References

[1]: https://docs.subq.ai/using-the-api/models/ "SubQ models and pricing"
[2]: https://subq.ai/introducing-subq-savant "Introducing SubQ Savant"
[3]: https://github.com/ea0510600163-gif/nt-studio-billing/actions/runs/48123128228 "GitHub Pages build and deployment"
