import { ChevronDown, ShieldCheck, ShieldOff, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Lang, PermissionMode } from '@shared/types'
import { useStore } from '@/lib/store'
import { useLang } from '@/lib/i18n'
import { storedLang } from '@/lib/lang'
import { popStyle } from '@/lib/popover'
import { confirmAction } from './ConfirmDialog'

export interface PermissionOption {
  id: PermissionMode
  label: string
  labelEn: string
  short: string
  shortEn: string
  hint: string
  hintEn: string
  icon: LucideIcon
}

export const PERMISSION_OPTIONS: PermissionOption[] = [
  {
    id: 'ask',
    label: 'الأدوات الافتراضية',
    labelEn: 'Default tools',
    short: 'افتراضي',
    shortEn: 'Default',
    hint: 'تنفّذ القراءة والبحث والكتابة والماوس تلقائياً، وتسألك قبل الحذف وأوامر النظام والملفات الحساسة والنشر.',
    hintEn: 'Reads, search, writing and mouse run automatically; asks before deletion, system commands, sensitive files and publishing.',
    icon: ShieldCheck
  },
  {
    id: 'full',
    label: 'الوصول الكامل',
    labelEn: 'Full access',
    short: 'وصول كامل',
    shortEn: 'Full access',
    hint: 'ينفّذ كل شيء تلقائياً، ويطلب تأكيدك فقط للحساس جداً: الحذف، أوامر النظام المدمرة، المفاتيح والأسرار، والنشر العام.',
    hintEn: 'Runs everything automatically, asking only for the highly sensitive: deletion, destructive system commands, keys and secrets, and public publishing.',
    icon: ShieldOff
  }
]

export function pickPermissionText(o: PermissionOption, lang: Lang): { label: string; short: string; hint: string } {
  return lang === 'ar' ? { label: o.label, short: o.short, hint: o.hint } : { label: o.labelEn, short: o.shortEn, hint: o.hintEn }
}

function currentLang(): Lang {
  const s = useStore.getState().settings?.language
  if (s === 'ar' || s === 'en') return s
  return storedLang()
}

const WARNED_KEY = 'nt.fullAccessWarned'

export async function applyPermissionMode(mode: PermissionMode): Promise<boolean> {
  if ((useStore.getState().settings?.permissionMode ?? 'ask') === mode) return true
  const lang = currentLang()
  if (mode === 'full' && !localStorage.getItem(WARNED_KEY)) {
    const ok = await confirmAction({
      title: lang === 'ar' ? 'تفعيل الوصول الكامل' : 'Enable full access',
      message:
        lang === 'ar'
          ? 'سينفّذ النموذج كل إجراء مباشرة بلا موافقتك، عدا الحساس جداً (حذف الملفات، أوامر النظام المدمرة، قراءة المفاتيح وكلمات السر، والنشر العام) فيطلب تأكيدك.\nيمكنك العودة إلى «الأدوات الافتراضية» في أي وقت.'
          : 'The model will run every action directly without your approval, except the highly sensitive (deleting files, destructive system commands, reading keys and passwords, and public publishing) which need your confirmation.\nYou can return to "Default tools" at any time.',
      confirmLabel: lang === 'ar' ? 'تفعيل' : 'Enable',
      tone: 'coral'
    })
    if (!ok) return false
    localStorage.setItem(WARNED_KEY, '1')
  }
  await useStore.getState().setSettings({ permissionMode: mode })
  return true
}

export default function PermissionPicker() {
  const { lang } = useLang()
  const mode = useStore((s) => s.settings?.permissionMode ?? 'ask')
  const [open, setOpen] = useState(false)
  const [style, setStyle] = useState<CSSProperties>({})
  const ref = useRef<HTMLDivElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const active = PERMISSION_OPTIONS.find((o) => o.id === mode) ?? PERMISSION_OPTIONS[0]
  const t = pickPermissionText(active, lang)
  const Icon = active.icon

  useEffect(() => {
    const f = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener('mousedown', f)
    return () => window.removeEventListener('mousedown', f)
  }, [])

  useEffect(() => {
    if (!open) return
    const f = () => setStyle(popStyle(btn.current))
    window.addEventListener('resize', f)
    return () => window.removeEventListener('resize', f)
  }, [open])

  const toggle = () => {
    if (open) {
      setOpen(false)
      return
    }
    setStyle(popStyle(btn.current))
    setOpen(true)
  }

  const pick = async (id: PermissionMode) => {
    setOpen(false)
    await applyPermissionMode(id)
  }

  return (
    <div ref={ref} className="no-drag">
      <button
        ref={btn}
        className="model-pill"
        onClick={toggle}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={lang === 'ar' ? `صلاحيات الأدوات: ${t.label}` : `Tool permissions: ${t.label}`}
        title={t.hint}
      >
        <Icon size={12} className={`shrink-0 ${mode === 'full' ? 'text-coral' : 'text-jade'}`} />
        <span className="max-w-[110px] truncate t-xs">{t.short}</span>
        <ChevronDown size={12} className={`shrink-0 text-faint transition ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="pop rise z-50 p-1.5 r-4" style={style} role="listbox" aria-label={lang === 'ar' ? 'صلاحيات الأدوات' : 'Tool permissions'}>
          {PERMISSION_OPTIONS.map((o) => {
            const I = o.icon
            const on = o.id === mode
            const ot = pickPermissionText(o, lang)
            return (
              <button
                key={o.id}
                role="option"
                aria-selected={on}
                data-on={on}
                onClick={() => void pick(o.id)}
                className="menu-item flex w-full items-start gap-2.5 r-2 px-2.5 py-2 text-start"
              >
                <I size={14} className={`mt-0.5 shrink-0 ${o.id === 'full' ? 'text-coral' : 'text-jade'}`} />
                <span className="min-w-0 flex-1">
                  <span className={`block t-xs font-medium ${on ? 'text-brass-hi' : ''}`}>{ot.label}</span>
                  <span className="mt-0.5 block t-2xs leading-[1.6] text-faint">{ot.hint}</span>
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
