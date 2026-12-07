# NT Studio — الاشتراكات والرصيد (Supabase)

مشروع Supabase: `nt-studio` (`odtsddwvillhlzrvsvqt`) — المنطقة eu-central-1.

## الباقة والرصيد

| الباقة | السعر | الكريدت | سعر الكريدت |
|---|---|---|---|
| Free | 0$ | 100 (مرة واحدة عند التسجيل) | — |
| Starter | 2.99$ / شهر | 1,000 | 0.00299$ |
| Plus | 5.99$ / شهر | 2,500 | 0.00240$ |
| Pro | 9.99$ / شهر | 5,500 | 0.00182$ |

حسبة النموذج الافتراضي **mimo-v2.6-flash** (0.14$/مليون إدخال، 0.28$/مليون إخراج):

- سعر التكلفة المسموح لكل كريدت `CREDIT_COST_USD = 0.001$`.
- 100 كريدت مجانية = 0.10$ تكلفة قصوى عند الاستهلاك الكامل.
- هامش الربح عند الاستهلاك الكامل: Starter ≈ 67%، Plus ≈ 58%، Pro ≈ 45% (قبل عمولة Gumroad 10%).
- الكريدت الواحد ≈ 7,100 توكن إدخال أو 3,500 توكن إخراج.

كل الأرقام قابلة للتعديل من متغيرات بيئة الدوال بدون إصدار تحديث للتطبيق.

## الجداول

- `plans` — كتالوج الباقات (السعر والرصيد ورقم منتج Gumroad).
- `profiles` — محفظة كل مستخدم (`credits`, `reserved`, الخطة وحالة الاشتراك).
- `credit_ledger` — سجل ثابت لكل حركة رصيد، وفهرس فريد يمنع تكرار نفس الحدث.
- `subscriptions` — حالة الاشتراك المرتبط بـ Gumroad.
- `usage_events` — كل طلب نموذج: حجز ثم تسوية.
- `gumroad_events` — أحداث الـ webhook الخام (idempotency + تدقيق).

RLS مفعّل: المستخدم يقرأ بياناته فقط، ولا يمكنه الكتابة إطلاقاً. كل تعديل على الرصيد يمر من دوال `SECURITY DEFINER` ممنوحة لدور `service_role` فقط.

## نشر الدوال

```bash
supabase link --project-ref odtsddwvillhlzrvsvqt

supabase secrets set \
  UPSTREAM_BASE_URL="https://api.example.com/v1" \
  UPSTREAM_API_KEY="sk-..." \
  UPSTREAM_MODEL="mimo-v2.6-flash" \
  INPUT_COST_PER_MTOK="0.14" \
  OUTPUT_COST_PER_MTOK="0.28" \
  CREDIT_COST_USD="0.001" \
  GUMROAD_WEBHOOK_SECRET="$(openssl rand -hex 32)" \
  GUMROAD_ACCESS_TOKEN="..."

supabase functions deploy nt-chat --no-verify-jwt
supabase functions deploy gumroad-webhook --no-verify-jwt
supabase functions deploy license-activate
```

`nt-chat` و`gumroad-webhook` تستخدمان `--no-verify-jwt` لأن الأولى تتحقق من توكن المستخدم بنفسها والثانية تحميها بالسر.

## ربط Gumroad

1. أنشئ المنتجات الثلاثة في Gumroad بأسعار 2.99 / 5.99 / 9.99$.
2. انسخ `product_id` لكل منتج إلى العمود `plans.gumroad_product_id`:
   ```sql
   update public.plans set gumroad_product_id = '...' where id = 'starter';
   ```
3. من إعدادات كل منتج فعّل Ping وأدخل:
   `https://odtsddwvillhlzrvsvqt.supabase.co/functions/v1/gumroad-webhook?secret=<GUMROAD_WEBHOOK_SECRET>`

## تدفق الرصيد

1. عند التسجيل: تريجر `handle_new_user` ينشئ المحفظة ويهدي 100 كريدت مسجلة في الـ ledger.
2. عند كل طلب: `reserve_credits` يحجز الرصيد (قفل صف)، ثم `settle_credits` يخصم الفعلي بعد معرفة التوكنات، و`release_credits` عند فشل المزود.
3. عند الدفع أو التجديد: الـ webhook يضيف رصيد الباقة بسقف ترحيل = ضعف الباقة.
4. عند الاسترجاع أو النزاع: `grant_credits` بمقدار سالب يسحب ما مُنح لنفس البيع.
5. الحجوزات المتروكة (انقطاع stream مثلاً) تُحرر تلقائياً بعد 15 دقيقة.

## التطبيق

يحتاج التطبيق إلى `SUPABASE_URL` و`SUPABASE_ANON_KEY` فقط (مفتاحان عامان)، ويدخل المستخدم بحسابه ثم يقرأ رصيده من `profiles`. لا يوجد أي مفتاح سري في التطبيق.
