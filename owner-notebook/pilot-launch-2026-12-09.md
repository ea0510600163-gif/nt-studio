# Pilot — إطلاق 2026-12-09 (تحقق حي)

## ما كان ناقصاً وأُصلح اليوم

1. **نموذج مدار لم يكن يُزرع افتراضياً**: كان Preset يدوياً فقط في نموذج الإضافة.
   - `ensureMadarProvider()` في `src/main/store/providers.ts` يزرع مزود Madar
     (`id=madar`, موديل `nt-studio-madar`, vision) مرة واحدة (`madarSeedVersion`)
     ويجعله الافتراضي، ويستدعى من `initializeRuntime` في `src/main/index.ts`.
   - نموذج Madar الجاهز صار `vision: true` لمطابقة الزرع (المزوّد الخلفي Savant بصري).
   - اختبار `tests/madarDefault.test.mjs`.
2. **أسرار Supabase كانت فارغة** (سبب 503 للدفع و500 لـ nt-chat): ضُبطت عبر لوحة
   المشروع: `UPSTREAM_*` (مفتاح SubQ تم اختباره مباشرة: رد `OK`)،
   معدلات الكريديت (`0.14/0.28/0.001`)، `GUMROAD_ACCESS_TOKEN` (من تطبيق
   Gumroad ‏«NT Studio Billing»)، و`GUMROAD_WEBHOOK_SECRET` مولّد جديد (48 hex).
   نسخة محلية مطابقة في `supabase/.env` (ignored في Git).
3. **Webhooks لم تكن مسجلة**: سُجلت الموارد الثمانية (sale/refund/dispute/
   dispute_won/cancellation/subscription_updated/subscription_ended/
   subscription_restarted) بنجاح عبر `register-gumroad-webhooks.mjs`.
4. **نصوص منتجات Gumroad** حدّثت عبر API: حُذفت عبارة «قيد الربط»، وصارت تصف
   إضافة الرصيد التلقائي بعد تأكيد الدفعة لكل باقة (1,000/2,500/5,500).
5. **نسخة المتصفح (demo) نُشرت** على موقع الدفع تحت `/demo/` ورُبطت من الصفحة
   الرئيسية وصفحة التحميل (زر «جرّب نسخة المتصفح»).
6. **اختبار Deno كان متوقعاً بمنطق قديم** عند عدم مطابقة بريد التذكرة: حُدّثت
   التوقعات لدلالة مطابقة البريد الحالية في `20261207155741`.

## تحقق حي (E2E مستخدم جديد، حساب تجريبي حُذف بعد الاختبار)

- دخول (password grant لحساب مؤكد): 200
- `claim_welcome_credits`: `granted` — 100 كريديت (مرة واحدة لكل حساب/جهاز،
  سقف يومي 10,000 = 100 منحة/يوم)
- `billing-wallet`: رصيد 100 متاح
- `create_billing_checkout(starter)` ← تذكرة UUID
- `billing-checkout` ← رابط `eyamy.gumroad.com/l/rqqiax` فيه `nt_checkout` والبريد
- `nt-chat` بمحادثة حقيقية: رد `OK`، تسوية خصمت 1 كريديت (100←99، المحجوز عاد 0)
- `account-delete`: حُذف الحساب، ثم المحفظة رجعت 401

## بيئة الإنتاج الآن

- Auth: بريد (رابط سحري) + GitHub مفعّلان، Google معطّل بقرار الإطلاق اليوم.
- روابط Auth: Site URL = موقع Pages، وRedirect = `…/nt-studio-billing/**` (موثق).
- الباقات مفعّلة للشراء: Starter $2.99/1,000، Plus $5.99/2,500، Pro $9.99/5,500 شهرياً.
- الدوال المنشورة: nt-chat، billing-checkout، billing-wallet، gumroad-webhook،
  license-activate، account-bridge، account-delete.
- اختبارات: `npm test` ‏493/493، ‏`typecheck` نظيف، `build` ناجح،
  دفع Deno ‏4/4، تحليل ملفات الموقع سليم.

- **مثبّت سطح المكتب الجديد** (بزرع Madar) رُفع بديلاً لأصل إصدار GitHub
  ‏v1.0.1 بنفس اسم `NT-Studio-Setup-1.0.1.exe` (133,348,583 بايت) مع
  `latest.yml` و`.blockmap` (كانا غائبين؛ التحديث التلقائي الآن مكتمل الأصول).
  تم التحقق من روابط التنزيل العامة وحجم الأصل.

## باقي خطوة واحدة بيد المالك

- **شراء حقيقي تجريبي واحد** (Starter ‏$2.99) من صفحة الباقات بالبريد التجريبي
  ثم التحقق من ظهور +1,000، ثم استرداده من Gumroad والتحقق من العكس.
  هذا المسار مختبر محلياً (PGlite) وحيّاً جزئياً (التذكرة والرابط والـwebhook
  والصلاحيات)، لكن البيع الحقيقي الأول هو الإثبات النهائي.
- بعد نجاحه: لا تغييرات مطلوبة. عند الحاجة لاحقاً: تفعيل Google، رفع سقف
  رصيد الترحيب اليومي، توقيع المثبّت (SmartScreen).
