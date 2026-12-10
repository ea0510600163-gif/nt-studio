# سجل التغييرات

كل تعديل: ماذا، لماذا، وكيف تحقق.

## 2026-12-06

### الدفعة 1 — أخطاء السلوك

**B1 · `undoLast` لا يفقد التغييرات غير المحفوظة** (`src/main/workspace/projects.ts`)
- قبل: فرع «أمان» من `HEAD` ثم `reset --hard` + `clean`: التغييرات غير المحفوظة والملفات غير المتتبعة تُفقد رغم الوعد بنسخة أمان.
- بعد: `git add -A` ← `write-tree` ← `commit-tree -p HEAD` ← `git branch nt-backup-*`، ثم التراجع. النسخة تحتوي كل ما سيُحذف (بما فيه `.agent` المتتبع). إن فشل أي جزء يُلغى التراجع ولا يُمحى شيء. مستودع بلا `HEAD` يعطي رسالة صريحة بدل فشل غامض.
- التحقق: `tests/undoBackup.test.mjs` — 3 اختبارات على مستودع Git حقيقي: التغيير المتتبع والملف غير المتتبع يُستعادان من فرع الأمان بالنص نفسه، والمسار النظيف، والمستودع الفارغ. 3/3 نجحت.

**B2 · عدّاد قطع الرد المتتالي** (`src/main/agent/loop.ts`)
- `truncStalls` يُصفَّر بعد أي خطوة تُنتج نصاً أو أدوات، فلا يتحول العدّ المتتالي إلى تراكمي. الرسالة تذكر عدد المرات في الجولة بدقة.
- التحقق: typecheck + مراجعة المسار (لا اختبار وحدة مباشر للحلقة الكاملة).

**B3 · احتساب الكاش في استهلاك السياق** (`agent/context.ts`, `agent/loop.ts`)
- أُضيف `contextTokensOf(usage) = input + cachedRead + cacheWrite` واستُخدم في حدث `usage` بعد كل خطوة.
- السبب: `input` من المزوّدين يستثني الرموز المقروءة من الكاش، فكان المقياس يقلّ.
- التحقق: `tests/contextUsage.test.mjs` (اختباران).

**B4 · سقف حجم `edit_file`** (`src/main/tools/files.ts`)
- رفض الملفات فوق 24MB قبل قراءتها في الذاكرة مع رسالة بدائل.
- التحقق: اختبار في `tests/filesGuard.test.mjs` على ملف 24MB+1.

**B5 · الخطة الحية في دليل وضع Agent** (`src/main/agent/prompt.ts`)
- قسم `# CURRENT PLAN` يُلحق بـ ENVIRONMENT عندما توجد خطة، فتصل حالة `progress`/`todo_write` للنموذج.

**B6 · ملكية `progress`** (`src/main/tools/computer.ts`)
- الأداة تفحص تعارض جلسة سطح المكتب قبل تحديث الخطة العالمية.

**B7 · سقف العمليات المنتهية** (`src/main/tools/processes.ts`)
- يُحذف الأقدم من العمليات المنتهية عند تجاوز 60 عنصراً، فلا تنمو الخريطة بلا حد.

**قياس الدفعة:** `npm run typecheck` نجح؛ الاختبارات الثلاثة الجديدة/المعدّلة: 16/16.

### الدفعة 2 — الأمان وتجربة التطوير

**S1 · CSP التطوير لا يحجب React Refresh** (`electron.vite.config.ts`)
- المشكلة المُثبتة empirical: `@vitejs/plugin-react` يحقن `<script type="module">` داخلياً، و`script-src 'self'` يحجبه → شاشة فارغة/خطأ preamble في `npm run dev`.
- الحل: Plugin `nt-dev-csp` بـ`apply:'serve'` يسمح `'unsafe-inline'` للـscript في التطوير فقط. الإنتاج يقرأ CSP الصارم من `index.html` (تحقق: `out/renderer/index.html` بعد البناء).
- التحقق: خادم Vite حقيقي بإعداد المشروع: `VERDICT dev preamble allowed: true`؛ وتحقق CSP الإنتاج صارم.

**S2 · تقوية CSP الإنتاج** (`src/renderer/index.html`): أُضيف `object-src 'none'; base-uri 'none'; form-action 'none'`.

**S3 · قواعد صلاحيات إضافية** (`tools/permission.ts`): `-EncodedCommand` / `FromBase64String` (تنفيذ مشفّر يتجاوز الفحص النصي)، و`Start-BitsTransfer` / `bitsadmin` ضمن نقل البيانات خارجاً.
- التحقق: اختبار الصلاحيات 22/22، منها أمر مشفّر وBitsTransfer في قائمة الخطر.

**S4 · مسارات حساسة إضافية** (`util/sensitive.ts`): `*.kdbx` و`wallet.dat`. مع اختبار.

**S5 · نوافذ المعاينة المنبثقة** (`preview/index.ts`): لا يُسمح إلا بـhttp(s) أو `about:blank`؛ نوافذ الدخول لا تُحمّل بروتوكولات أخرى.

**S6 · انتظار إدراج النص** (`preview/index.ts`, `tools/browser.ts`): `insertText` صار يُنتظر قبل متابعة الكتابة.

**S7 · فحوص الكود الميت** (`tsconfig.*.json`): تفعيل `noUnusedLocals` و`noUnusedParameters`؛ أُصلحت آخر 6 معاملات غير مستخدمة في `ipc.ts`. typecheck نظيف.

**S8 · تلوين الملفات الكبيرة** (`stage/CodePane.tsx`): لا `highlightAuto` فوق 120KB (تجميد محتمل)؛ يُعرض نصاً مجرداً برسالة.

**S9 · وقت السجل بلغة الواجهة** (`stage/LogPane.tsx`): تنسيق `ar-EG` كان يُفرض حتى في الإنجليزية.

### الدفعة 3 — الجاهزية للنشر

**R1 · تحديث سلسلة البناء الأمني**: `npm audit fix` رفع `electron-builder` إلى 26.18.1 و`cross-spawn` إلى 7.1.2 (الثغرة الحرجة زالت). بقي 12 تنبيه dev-only (glob/minimatch/tar داخل أدوات البناء) لا تُشحن؛ `npm audit --omit=dev` = 0.

**R2 · البيانات الوصفية والتوثيق**: `engines.node >= 22.18`؛ README: تصحيح نطاق GitHub OAuth إلى `public_repo`، متطلب Node 22.18، وقسم خصوصية مختصر.

**R3 · CI**: `.github/workflows/ci.yml` (windows-latest، Node 22، `npm ci` ثم typecheck/test/build). غير قابل للتحقق محلياً.

**R4 · «حول والخصوصية»**: `app:info` و`app:openDataFolder` عبر IPC محمي، وعرضها في الإعدادات ← البيئة والحدود: الإصدار، Electron/Chrome/Node، المنصة، مجلد البيانات والسجلات، أزرار فتحهما، وملخص الخصوصية. الملفات: `shared/types.ts` (`AppInfo`)، `shared/ipc.ts`، `preload/index.ts`، `main/ipc.ts`، `settings/SystemTab.tsx`.

**R5–R7 · الوثائق**: `05-GOOGLE-COMPLIANCE.md`، `legal/PRIVACY-POLICY.md`، `legal/TERMS-OF-USE.md`، `legal/DATA-SAFETY-ANSWERS.md`، `07-RELEASE-OPERATIONS.md`.

**اختبار قاعدة البيانات** `tests/db.test.mjs`: تخزين/استرجاع/حذف المستندات، إلحاق/استبدال/حذف الرسائل بالترتيب، وعزل الجلسات (3 اختبارات).

### التحقق النهائي (أدلة)

| الفحص | النتيجة |
|---|---|
| `npm run typecheck` (مع noUnused) | ✓ بلا أخطاء |
| `npm test` | **405 اختباراً ناجحاً، 0 فشل** (60.5 ثانية) |
| `npm run build` | ✓ |
| `npm run dist` | ✓ المثبّت أُعيد بناؤه: `release/NT Studio Setup 1.0.0.exe` (130,618,551 بايت، الإصدار 1.0.0) |
| التوقيع | `NotSigned` — إجراء مالك |
| تشغيل النسخة المبنية | ✓ النافذة ظهرت: `startup: main window visible in 2377ms` |
| `npm audit --omit=dev` | 0 ثغرات |
| `npm audit` | 12 تنبيه dev-only (لا تُشحن)، بعد إصلاح الثغرة الحرجة |

[ملاحظة صدق] اختبار التشغيل استخدم ملف التعريف الحقيقي لأن تجاوز `APPDATA` لم يغيّر `app.getPath('userData')`؛ فتح التطبيق قاعدة بيانات المالك وأنشأ جلسة فارغة جديدة. لم تُحذف بيانات، والجلسة الفارغة تُنظَّف تلقائياً عند تنظيف الجلسات الفارغة.

### الدفعة 0
- نسخة احتياطية للعمل السابق: فرع `owner-backup-wip`، وcommit خط أساس `c6faf3c`.
- خط الأساس: typecheck ✓ · 396 اختباراً ✓ · build ✓ · `npm audit --omit=dev` 0 ثغرات.
