# مراجعة جاهزية Pilot قبل الإطلاق

تاريخ المراجعة: 8 ديسمبر 2026

## نتيجة أولية

- **[حقيقة من المستودع]** الكود المحلي يوحّد عنوان Supabase على مشروع `odtsddwvillhlzrvsvqt` في التطبيق والموقع وسكربت النشر. موصل Supabase المتاح في هذه الجلسة يعرض مشروعاً واحداً مختلفاً باسم `servs` (`ztmohkbsuysltyzudcze`)؛ لذلك لا يمكن اعتباره مرجع الإنتاج حتى يطابقه المالك أو يربط المشروع الصحيح.
- **[حقيقة من الموصل]** منتجات Gumroad الثلاثة المنشورة هي NT Studio Starter/Plus/Pro بأسعار شهرية 2.99 و5.99 و9.99 دولار، والأوصاف والإيصالات ما زالت تقول إن تفعيل الرصيد قيد الربط. الأرصدة المعلنة في الموقع والكود هي 1,000 و2,500 و5,500.
- **[حقيقة من الاختبار]** في التحقق النهائي بعد التغييرات المحلية، نجح `npm run typecheck`، ونجحت اختبارات Node 437/437، ونجح `npm run build`. هذه فحوص محلية ولا تثبت تكامل الإنتاج أو صلاحية تدفق الدفع.
- **[حقيقة من موصل Supabase]** المشروع الوحيد الذي يعرضه الموصل حالياً فيه وظيفة `gumroad-webhook` فقط وجدول `gumroad_webhook_events`، وهو لا يطابق إعدادات ومخطط المشروع الموجودين بالمستودع؛ هذا دليل على عدم تطابق موصل البيئة، لا حكم على مشروع الإنتاج الصحيح.

## مراجع خارجية تم التحقق منها

- توصي وثائق Supabase بحصر عناوين إعادة التوجيه المسموح بها، وتذكر أن رابط الدخول السحري أحادي الاستخدام وأن مهلة OTP الافتراضية 60 ثانية وصلاحية الرابط ساعة. [1] [2]
- وثائق Gumroad تشرح أن إشعارات Ping مكررة وقد تصل بترتيب غير مضمون، وتوصي بجعل الإشعار محفزاً للتحقق من البيع عبر API لا مصدراً نهائياً للحقيقة. كما تذكر أن Ping الموقع له توقيع اختياري وأن سرّ URL يظل قابلاً للتسرب عبر السجلات. [3] [4]
- توثيق GitHub يقول إن التطبيقات الجديدة على GitHub.com ستحتاج إلى دعم access tokens منتهية اعتباراً من 5 يناير 2027؛ مدة الوصول 8 ساعات والتجديد 6 أشهر دون استخدام. تدفق Device يدعم ذلك، لكن عميل Pilot الحالي يخزّن access token كسلسلة فقط ولا يحتفظ ببيانات refresh. [5]
- توثيق GitHub يوصي بالنظر في GitHub Apps لأنها تسمح بصلاحيات أدق ورموز تثبيت أقصر. [5]

## مراجع أمان إضافية تم فتحها والتحقق منها

- يوضح Supabase أن تمرير IP العميل إلى Auth يتطلب تفعيلًا صريحًا للمشروع ومفتاحًا سريًا؛ تستخدم Auth ترويسة `Sb-Forwarded-For`. لذلك لا يجوز وضع مفتاح سري في تطبيق Pilot المكتبي، ولا يمكن اعتبار تفعيل هذه الميزة مؤكدًا للمشروع الصحيح حاليًا. كما تسرد الوثائق حدود Auth الافتراضية، ومنها 30 طلب تسجيل/دخول لكل IP خلال 5 دقائق و2 رسالة بريد في الساعة عبر مزود البريد المدمج. [6] [7]
- يدعم Supabase CAPTCHA عبر hCaptcha وCloudflare Turnstile، ويتطلب رمزًا من الواجهة وسرًا في إعداد المشروع. لم يثبت تفعيله على مشروع Pilot؛ لذلك تظل مكافحة التسجيل الآلي بحاجة إلى إعداد واختبار في المشروع الصحيح. [8]
- يشرح مثال Supabase الرسمي تحديد المعدل عبر عمليات ذرية في Redis ويمكنه احتساب المستخدم المصادق؛ كما تعرض وثائق حماية API فحص `X-Forwarded-For` وتخزين سجلات تحديد المعدل في مخطط خاص. لا تثبت هذه الأمثلة وحدها أن ترويسة IP موثوقة في إعداد Pilot دون التحقق على المشروع المنشور. [9] [10]
- يحدد توثيق Gumroad الحالي Ping على أنه at-least-once وغير مرتب، ويوصي بإزالة التكرار على `sale_id` مع `resource_name` وتأكيد البيع عبر API. كما يوفر توقيع HMAC زمنيًا اختياريًا، ويحذر من أن سر URL وحده قد يتسرب عبر السجلات والوكلاء وسجل المتصفح. [11]
- يتيح Supabase `EdgeRuntime.waitUntil()` إرسال استجابة webhook سريعًا ومتابعة عمل خلفي، لكن المهمة تبقى محدودة بعمر وموارد الـ Edge Function؛ لذا فهي ليست وحدها طابورًا دائمًا يضمن إعادة المحاولة بعد الإيقاف. [12]

## سجل تحقق محلي إضافي

- أُعيد تشغيل `tests/providerPresets.test.mjs` منفردًا بعد ملاحظة فشل سابق متعلق بـSubQ؛ نجحت الاختبارات الستة الحالية، ولم يتطلب الأمر تغيير بيانات النموذج. وفي المجموعة الكاملة نجح اختبار `SubQ Savant 1.4` ضمن 437 اختبارًا؛ سبب الفشل الأسبق غير محسوم.

## تغييرات محلية وبوابة الإصدار

- أضيفت حالة تحقق مرئية عند فتح التطبيق، مع مؤشر تحميل أثناء فتح المتصفح لتسجيل الدخول. وحُسنت شارة الحساب وتبويب الاشتراك لتحديث المحفظة عند عودة التركيز، وإظهار فشل المزامنة بدل عرض رقم قديم كأنه حديث.
- أضيف حدث IPC موحد لنتيجة جلب المحفظة، واختبار نجاح/فشل له. أضيفت بطاقة Starter ثنائية اللغة تعرض 1,000 كريدت مقابل 2.99 دولار شهريًا وتفتح صفحة الخطط على اختيار Starter.
- **مكافأة الترحيب لم تُربط عمدًا:** الدالة المحلية الحالية تتحقق من البريد المؤكد وتكرار الحساب/الجهاز والميزانية اليومية، لكنها لا تفرض حداثة الحساب ولا حد IP. استدعاؤها قبل تعديل الخادم قد يمنح حسابًا قديمًا رصيدًا غير مقصود؛ ولا يكفي فحص العميل بديلًا عن ضمان خلفي. يلزم نشر دالة وخطة قاعدة بيانات آمنتين على المشروع الصحيح أولًا.
- **مزامنة Madar بعد الاستخدام غير مكتملة:** لا يوجد نداء محلي إلى `nt-chat` في مسار `src/main/providers/llm.ts`، كما أن نقطة الخدمة الحية رُصدت سابقًا برد 404. لا ينبغي عرض Madar على أنه مدفوع ومربوط قبل نشره وربطه واختباره.
- **الدفع والإطلاق العائلي محجوبان:** إعداد المستودع يستهدف `odtsddwvillhlzrvsvqt`، بينما موصل Supabase المتاح يعرض `ztmohkbsuysltyzudcze` فقط. في الفحص الحي السابق أعادت `nt-chat` و`license-activate` حالة 404، وأعاد `billing-checkout` حالة 503. لذلك لم يُجرَ نشر أو شراء تجريبي، ولم تُبنَ حزمة توزيع للعائلة.
- في مراجعة الكود المحلي، يعتمد webhook على سر في عنوان URL ويعالج التحقق من البيع وتحديث قاعدة البيانات ضمن الطلب نفسه؛ لم يُجرَ تعديل أو اختبار Deno له. يجب إتمام مراجعة التوقيع والمهلة وإعادة المحاولة والاسترداد واختبارها قبل اعتباره جاهزًا.
- تفعيل Google لم يُغيّر ولم يُتحقق منه في المشروع المستهدف؛ يمكن تأجيله، لكنه يظل ضمن التحقق المطلوب قبل فتح التسجيل العام. Deno وSupabase CLI غير متاحين على الجهاز في الفحص السابق، لذا لم تُنفذ اختبارات Deno أو تحقق نشر الوظائف.

**قرار الإطلاق:** لا تُرسل النسخة الحالية كتجربة عائلية مع تفعيل الدفع أو Madar. تغييرات الواجهة محلية ومبنية بنجاح، لكن المشروع الحي غير مطابق وتدفقا الدفع والنموذج غير متاحين؛ يلزم ربط المشروع الصحيح وإصلاح نقاط الخدمة ثم اختبار تسجيل الدخول والمكافأة وشراء تجريبي ووصول الرصيد قبل البناء التوزيعي.

## فحص حي أخير بتاريخ 8 ديسمبر 2026

- **[حقيقة من موصل Gumroad]** حساب البائع مؤكد البريد، ويسمح بالنشر، ولا يعرض متطلبات ناقصة. المنتجات Starter وPlus وPro منشورة بأسعار شهرية قدرها 2.99 و5.99 و9.99 دولار. صفحة Starter العامة تفتح بحالة HTTP 200. هذا يؤكد إعداد حساب البائع والمنتج، لا اكتمال الربط من التطبيق إلى المحفظة. [13] [14]
- **[حقيقة من الفحص الحي]** صفحات موقع Pilot الرئيسية والخطط وتسجيل الدخول تُفتح بحالة HTTP 200. لكن ملفات `home.js` و`app.js` و`sign-in.js` المنشورة تختلف عن الملفات المحلية؛ لم تصل تعديلات الفوترة المحلية إلى الموقع. [15] [16] [17] [18] [19] [20]
- **[حقيقة من الفحص الحي]** طلب POST إلى `billing-checkout` أعاد HTTP 503. طلبا `nt-chat` و`license-activate` أعادا HTTP 404. الدفع وربط Madar غير جاهزين للاختبار المتكامل. [21] [22] [23]
- **[حقيقة من Git]** الفرع المحلي `audit/robot-life-20261208` عند الالتزام `a2086d2` غير موجود على `origin`، والملفات المعدلة وغير المتتبعة لم تُرفع. يشير `origin/main` إلى `54594e7`. يحتوي مجلد `release` على مثبت `NT-Studio-Setup-1.0.1.exe` بتاريخ 7 ديسمبر؛ لم يُنشأ مثبت جديد بعد البناء الحالي. [24]

**نتيجة الفحص:** لم يُنشر البرنامج أو ملفات الموقع أو تحديثات السيرفر. حساب Gumroad والمنتجات جاهزة من جهة البائع، لكن خدمة إنشاء الدفع تعيد 503 ولا يوجد تأكيد شراء فعلي أو إضافة رصيد؛ لذلك بقي شرطك بعدم النشر قائمًا.

## روابط المصادر

[13]: https://eyamy.gumroad.com "Gumroad store"
[14]: https://eyamy.gumroad.com/l/rqqiax "NT Studio Starter product"
[15]: https://ea0510600163-gif.github.io/nt-studio-billing/ "Pilot billing home"
[16]: https://ea0510600163-gif.github.io/nt-studio-billing/plans.html "Pilot plans"
[17]: https://ea0510600163-gif.github.io/nt-studio-billing/sign-in.html "Pilot sign-in"
[18]: https://ea0510600163-gif.github.io/nt-studio-billing/home.js "Published Pilot home script"
[19]: https://ea0510600163-gif.github.io/nt-studio-billing/app.js "Published Pilot billing script"
[20]: https://ea0510600163-gif.github.io/nt-studio-billing/sign-in.js "Published Pilot sign-in script"
[21]: https://odtsddwvillhlzrvsvqt.supabase.co/functions/v1/billing-checkout "Billing checkout function"
[22]: https://odtsddwvillhlzrvsvqt.supabase.co/functions/v1/nt-chat "Madar chat function"
[23]: https://odtsddwvillhlzrvsvqt.supabase.co/functions/v1/license-activate "License activation function"
[24]: https://github.com/ea0510600163-gif/nt-studio "NT Studio repository"
[1]: https://supabase.com/docs/guides/auth/auth-email-passwordless.md "Supabase Passwordless Email Sign-In"
[2]: https://supabase.com/docs/guides/auth/redirect-urls.md "Supabase Redirect URLs"
[3]: https://gumroad.com/ping "Gumroad Ping"
[4]: https://gumroad.com/api "Gumroad API"
[6]: https://supabase.com/docs/guides/auth/rate-limits/ip-forwarding "Supabase Forward end-user IP addresses"
[7]: https://supabase.com/docs/guides/auth/rate-limits "Supabase Auth rate limits"
[8]: https://supabase.com/docs/guides/auth/auth-captcha "Supabase CAPTCHA protection"
[9]: https://supabase.com/docs/guides/functions/examples/rate-limiting.md "Supabase Edge Function rate-limiting example"
[10]: https://supabase.com/docs/guides/api/securing-your-api "Supabase Securing your API"
[11]: https://gumroad.com/ping "Gumroad Ping: signatures, retries, idempotency"
[12]: https://supabase.com/docs/guides/functions/background-tasks.md "Supabase Edge Function background tasks"
[5]: https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps "GitHub Authorizing OAuth Apps"
