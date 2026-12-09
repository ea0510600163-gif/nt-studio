import { FolderOpen, Gauge, Info, Languages, Monitor, Moon, Palette, ShieldCheck, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  DEFAULT_COMMAND_TIMEOUT_SEC,
  DEFAULT_COMPACT_AT_PERCENT,
  DEFAULT_MAX_OUTPUT_TOKENS,
  DEFAULT_MAX_RUN_MS,
  DEFAULT_MAX_STEPS,
  DEFAULT_MAX_TOTAL_STEPS,
  type AppInfo,
  type Lang
} from '@shared/types'
import { useStore } from '@/lib/store'
import { useTheme, type ThemeMode } from '@/lib/theme'
import { useLang } from '@/lib/i18n'
import { errText, SectionCard } from '@/components/settingsShared'
import { PERMISSION_OPTIONS, applyPermissionMode, pickPermissionText } from '@/components/PermissionPicker'

type LimitKey = 'maxSteps' | 'maxTotalStepsAcrossResumes' | 'maxRunMs' | 'commandTimeoutSec' | 'compactAtPercent' | 'maxOutputTokens'

const LIMITS: { k: LimitKey; min: number; max: number; scale?: number; defaultValue: number }[] = [
  { k: 'maxSteps', min: 1, max: 100000, defaultValue: DEFAULT_MAX_STEPS },
  { k: 'maxTotalStepsAcrossResumes', min: 1, max: 1000000, defaultValue: DEFAULT_MAX_TOTAL_STEPS },
  { k: 'maxRunMs', min: 1, max: 1440, scale: 60_000, defaultValue: DEFAULT_MAX_RUN_MS },
  { k: 'commandTimeoutSec', min: 1, max: 86400, defaultValue: DEFAULT_COMMAND_TIMEOUT_SEC },
  { k: 'compactAtPercent', min: 10, max: 99, defaultValue: DEFAULT_COMPACT_AT_PERCENT },
  { k: 'maxOutputTokens', min: 256, max: 2000000, defaultValue: DEFAULT_MAX_OUTPUT_TOKENS }
]

function limitText(lang: Lang, k: LimitKey): { label: string; hint: string } {
  switch (k) {
    case 'maxSteps': return { label: lang === 'ar' ? 'حد الخطوات لكل جولة' : 'Step limit per run', hint: lang === 'ar' ? '1 – 100,000 دورة' : '1 – 100,000 cycles' }
    case 'maxTotalStepsAcrossResumes': return { label: lang === 'ar' ? 'حد الخطوات الإجمالي للمهمة' : 'Total step limit per task', hint: lang === 'ar' ? '1 – 1,000,000 دورة عبر الاستئنافات' : '1 – 1,000,000 cycles across resumes' }
    case 'maxRunMs': return { label: lang === 'ar' ? 'حد زمن الجولة (دقيقة)' : 'Run time limit (minutes)', hint: lang === 'ar' ? '1 – 1,440 دقيقة' : '1 – 1,440 minutes' }
    case 'commandTimeoutSec': return { label: lang === 'ar' ? 'مهلة الأمر (ثانية)' : 'Command timeout (seconds)', hint: lang === 'ar' ? '1 – 86,400 ثانية' : '1 – 86,400 seconds' }
    case 'compactAtPercent': return { label: lang === 'ar' ? 'تلخيص السياق عند %' : 'Compact context at %', hint: '10 – 99%' }
    case 'maxOutputTokens': return { label: lang === 'ar' ? 'أقصى tokens للرد' : 'Max reply tokens', hint: '256 – 2,000,000' }
  }
}

function themeLabel(lang: Lang, m: 'dark' | 'light' | 'system'): string {
  if (lang === 'en') return m === 'dark' ? 'Dark' : m === 'light' ? 'Light' : 'System'
  return m === 'dark' ? 'ليلي' : m === 'light' ? 'نهاري' : 'النظام'
}

export default function SystemTab() {
  const settings = useStore((s) => s.settings)
  const defaultPrompts = useStore((s) => s.defaultPrompts)
  const setSettings = useStore((s) => s.setSettings)
  const notify = useStore((s) => s.notify)
  const theme = useTheme()
  const { lang, setLang } = useLang()

  const [root, setRoot] = useState(settings?.workspaceRoot ?? '')
  useEffect(() => { setRoot(settings?.workspaceRoot ?? '') }, [settings?.workspaceRoot])
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null)
  useEffect(() => {
    let alive = true
    void window.nt.app.info().then((x) => { if (alive) setAppInfo(x) }).catch(() => {})
    return () => { alive = false }
  }, [])

  if (!settings) return null

  const rootTrim = root.trim()
  const rootError = rootTrim === '' ? (lang === 'ar' ? 'المسار مطلوب.' : 'Path is required.') : /[\\/]$/.test(rootTrim) ? (lang === 'ar' ? 'لا تجعل المسار ينتهي بفاصل (\\ أو /).' : 'Path must not end with a separator (\\ or /).') : ''
  const commitRoot = () => {
    if (rootError) {
      notify(lang === 'ar' ? `مجلد مساحة العمل: ${rootError}` : `Workspace folder: ${rootError}`, 'warn')
      setRoot(settings.workspaceRoot)
      return
    }
    if (rootTrim !== settings.workspaceRoot) {
      void setSettings({ workspaceRoot: rootTrim }).catch((e) => notify(lang === 'ar' ? `تعذّر حفظ المجلد: ${errText(e)}` : `Could not save folder: ${errText(e)}`, 'error'))
    }
  }

  const activePermission = PERMISSION_OPTIONS.find((o) => o.id === settings.permissionMode) ?? PERMISSION_OPTIONS[0]

  return (
    <div className="set-stack">
      <SectionCard
        icon={ShieldCheck}
        title={lang === 'ar' ? 'صلاحيات الأدوات' : 'Tool permissions'}
        desc={lang === 'ar' ? 'من يقرّر تنفيذ الإجراء الخطر: أنت أم النموذج.' : 'Who approves risky actions: you or the model.'}
      >
        <div className="seg set-seg" role="listbox" aria-label={lang === 'ar' ? 'صلاحيات الأدوات' : 'Tool permissions'}>
          {PERMISSION_OPTIONS.map((o) => {
            const I = o.icon
            const t = pickPermissionText(o, lang)
            return (
              <button key={o.id} type="button" role="option" aria-selected={settings.permissionMode === o.id} title={t.hint} onClick={() => void applyPermissionMode(o.id)} className="seg-item">
                <I size={15} /> {t.label}
              </button>
            )
          })}
        </div>
        <p className="set-hint">{pickPermissionText(activePermission, lang).hint}</p>
      </SectionCard>

      <SectionCard
        icon={Palette}
        title={lang === 'ar' ? 'المظهر الهندسي' : 'Engineering appearance'}
        desc={lang === 'ar' ? 'ليلي (Obsidian Cyber) أو نهاري أو تبعاً للنظام.' : 'Dark (Obsidian Cyber), light, or system.'}
      >
        <div className="seg set-seg" role="listbox" aria-label={lang === 'ar' ? 'المظهر' : 'Appearance'}>
          {([['dark', Moon], ['light', Sun], ['system', Monitor]] as const).map(([m, I]) => (
            <button key={m} type="button" role="option" aria-selected={theme.mode === m} onClick={() => theme.setMode(m as ThemeMode)} className="seg-item">
              <I size={15} /> {themeLabel(lang, m)}
            </button>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        icon={Languages}
        title={lang === 'ar' ? 'اللغة' : 'Language'}
        desc={lang === 'ar' ? 'لغة الواجهة — تُطبَّق فوراً على كل الشاشات.' : 'Interface language — applies instantly to all screens.'}
        action={lang !== 'ar' ? (
          <button type="button" className="chip" onClick={() => setLang('ar')}>
            Restore default
          </button>
        ) : undefined}
      >
        <div className="seg set-seg" role="listbox" aria-label={lang === 'ar' ? 'اللغة' : 'Language'}>
          {(['ar', 'en'] as const).map((l) => (
            <button key={l} type="button" role="option" aria-selected={lang === l} onClick={() => setLang(l)} className="seg-item">
              {l === 'ar' ? 'العربية' : 'English'}
            </button>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        icon={FolderOpen}
        title={lang === 'ar' ? 'مجلد مساحة العمل' : 'Workspace folder'}
        desc={lang === 'ar' ? 'كل مشروع جديد يُنشأ داخل هذا المجلد في مجلد فرعي باسمه.' : 'Every new project is created inside this folder in a subfolder with its name.'}
        action={defaultPrompts.workspaceRoot && root.trim() !== defaultPrompts.workspaceRoot ? (
          <button
            type="button"
            className="chip"
            onClick={() => {
              setRoot(defaultPrompts.workspaceRoot)
              void setSettings({ workspaceRoot: defaultPrompts.workspaceRoot }).catch((e) => notify(lang === 'ar' ? `تعذّر حفظ المجلد: ${errText(e)}` : `Could not save folder: ${errText(e)}`, 'error'))
            }}
          >
            {lang === 'ar' ? 'استعادة الافتراضي' : 'Restore default'}
          </button>
        ) : undefined}
      >
        <div>
          <input
            dir="ltr"
            className="field mono"
            value={root}
            onChange={(e) => setRoot(e.target.value)}
            onBlur={commitRoot}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), commitRoot())}
            aria-invalid={!!rootError || undefined}
            aria-label={lang === 'ar' ? 'مجلد مساحة العمل' : 'Workspace folder'}
          />
          {rootError && <p className="set-hint mt-2 text-coral">{rootError}</p>}
        </div>
      </SectionCard>

      <SectionCard
        icon={Gauge}
        title={lang === 'ar' ? 'حدود التشغيل المتقدمة' : 'Advanced runtime limits'}
        desc={lang === 'ar' ? 'سقوف الوكيل — تُطبَّق على كل الجلسات فوراً.' : 'Agent ceilings — applied to all sessions immediately.'}
      >
        <div className="set-grid set-grid-2">
          {LIMITS.map((f) => {
            const t = limitText(lang, f.k)
            const scale = f.scale ?? 1
            return (
              <div key={f.k} className="set-limit">
                <div className="set-limit-head">
                  <label className="set-label" htmlFor={`limit-${f.k}`}>{t.label}</label>
                  {settings[f.k] !== f.defaultValue && (
                    <button type="button" className="set-link" onClick={() => void setSettings({ [f.k]: f.defaultValue })}>
                      {lang === 'ar' ? 'استعادة' : 'Restore'}
                    </button>
                  )}
                </div>
                <input
                  id={`limit-${f.k}`}
                  dir="ltr"
                  type="number"
                  className="field mono num"
                  min={f.min}
                  max={f.max}
                  value={settings[f.k] / scale}
                  onChange={(e) => void setSettings({ [f.k]: Math.min(f.max, Math.max(f.min, +e.target.value || f.min)) * scale })}
                />
                <p className="set-hint num">{t.hint}</p>
              </div>
            )
          })}
        </div>
      </SectionCard>

      <SectionCard
        icon={Info}
        title={lang === 'ar' ? 'حول التطبيق والخصوصية' : 'About & privacy'}
        desc={lang === 'ar' ? 'الإصدار والمنصة وأماكن تخزين بياناتك.' : 'Version, platform, and where your data lives.'}
      >
        {appInfo && (
          <div className="set-grid set-grid-2">
            {[
              [lang === 'ar' ? 'الإصدار' : 'Version', appInfo.version],
              ['Electron / Chrome / Node', `${appInfo.electron} / ${appInfo.chrome} / ${appInfo.node}`],
              [lang === 'ar' ? 'المنصة' : 'Platform', `${appInfo.platform} ${appInfo.arch}`],
              [lang === 'ar' ? 'مجلد البيانات' : 'Data folder', appInfo.userData],
              [lang === 'ar' ? 'السجلات' : 'Logs', appInfo.logsDir]
            ].map(([label, value]) => (
              <div key={label} className="set-limit">
                <span className="set-label">{label}</span>
                <span className="mono t-sm break-all text-mute" dir="ltr">{value}</span>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn" onClick={() => void window.nt.app.openDataFolder('data').catch(() => {})}>
            <FolderOpen size={15} /> {lang === 'ar' ? 'فتح مجلد البيانات' : 'Open data folder'}
          </button>
          <button type="button" className="btn" onClick={() => void window.nt.app.openDataFolder('logs').catch(() => {})}>
            <FolderOpen size={15} /> {lang === 'ar' ? 'فتح السجلات' : 'Open logs'}
          </button>
        </div>
        <p className="set-hint">
          {lang === 'ar'
            ? 'لم يظهر في مراجعة الكود عميل تحليلات أو تيليمترية داخل التطبيق، لكن بعض الميزات تستخدم خدمات خارجية: تسجيل الدخول والمحفظة والاشتراك عبر Supabase، والمشتريات عبر Gumroad. عند تفعيل Madar، تمر الطلبات عبر خادم Pilot إلى مزوّد النموذج المدمج؛ ومزوّدك الخاص يتلقى السياق مباشرةً. قد يشمل السياق رسائل ونتائج أدوات، وفي وضع Agent لقطات شاشة أو محتوى الحافظة. مفاتيح API ورموز الجلسة تُحفظ عبر تشفير Windows، بينما المحادثات والإعدادات المحلية غير مشفّرة. حذف مجلد البيانات لا يحذف حسابك أو سجلات الدفع والرصيد لدى الخدمات الخارجية.'
            : 'A code review found no analytics or telemetry client in the app, but some features use external services: sign-in, wallet, and subscription data through Supabase, and purchases through Gumroad. When enabled, Madar requests pass through Pilot’s server to its configured model provider; your own provider receives context directly. Context may include messages and tool results, and Agent mode may send screenshots or clipboard content. API keys and session tokens are stored using Windows encryption, while local chats and settings are not encrypted. Deleting the local data folder does not delete your account or remote billing and credit records.'}
        </p>
      </SectionCard>
    </div>
  )
}
