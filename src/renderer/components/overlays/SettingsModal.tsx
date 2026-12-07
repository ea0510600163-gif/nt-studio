import { Bot, Boxes, CreditCard, Gauge, Settings2, Sparkles, X, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import type { Lang } from '@shared/types'
import { useStore, type SettingsTab } from '@/lib/store'
import { useLang } from '@/lib/i18n'
import ProviderForm from '@/components/ProviderForm'
import Modal from './Modal'
import ProvidersTab from './settings/ProvidersTab'
import PromptsTab from './settings/PromptsTab'
import SkillsTab from './settings/SkillsTab'
import SubscriptionTab from './settings/SubscriptionTab'
import SystemTab from './settings/SystemTab'

const SETTINGS_TABS: { id: SettingsTab; icon: LucideIcon; label: Record<Lang, string>; hint: Record<Lang, string>; desc: Record<Lang, string> }[] = [
  {
    id: 'providers',
    icon: Boxes,
    label: { ar: 'المزوّدون والنماذج', en: 'Providers & models' },
    hint: { ar: 'الاتصال والمفاتيح', en: 'Connections & keys' },
    desc: {
      ar: 'مزوّدات الذكاء الاصطناعي ومفاتيحها ونماذجها — كل ما يصل التطبيق بالمحرّك في مكان واحد.',
      en: 'AI providers, their keys and models — everything that connects the app to the engine in one place.'
    }
  },
  {
    id: 'prompts',
    icon: Bot,
    label: { ar: 'برومنت الوكلاء', en: 'Agent prompts' },
    hint: { ar: 'الدليل والتوجيه', en: 'Guides & briefing' },
    desc: {
      ar: 'الدليل التعريفي الذي يقود الوكيل في وضع البناء، ووضع التحكم بالكمبيوتر، وتوجيهك الشخصي الدائم.',
      en: 'The reference guide that drives the agent in build mode and computer-control mode, plus your standing briefing.'
    }
  },
  {
    id: 'skills',
    icon: Sparkles,
    label: { ar: 'المهارات', en: 'Skills' },
    hint: { ar: 'خبرات جاهزة', en: 'Ready expertise' },
    desc: {
      ar: 'مكتبة الخبرات المتخصصة التي تُلحق بالنموذج فوراً، مع إنشاء المهارات وتعديلها وتفعيلها.',
      en: 'A library of specialized expertise attached to the model instantly — create, edit, and activate skills.'
    }
  },
  {
    id: 'subscription',
    icon: CreditCard,
    label: { ar: 'الاشتراك', en: 'Subscription' },
    hint: { ar: 'الباقات والرصيد', en: 'Plans & credits' },
    desc: {
      ar: 'باقتك الحالية ورصيد الكريدت، والباقات المتاحة — كل ما يتعلق باشتراكك في مكان واحد.',
      en: 'Your current plan, credit balance, and available plans — everything about your subscription in one place.'
    }
  },
  {
    id: 'system',
    icon: Gauge,
    label: { ar: 'البيئة والحدود', en: 'Environment & limits' },
    hint: { ar: 'الصلاحيات والتشغيل', en: 'Permissions & runtime' },
    desc: {
      ar: 'صلاحيات الأدوات، المظهر، اللغة، مجلد العمل، وسقوف التشغيل — إعدادات الجهاز والجلسة.',
      en: 'Tool permissions, appearance, language, workspace folder, and runtime ceilings — device and session settings.'
    }
  }
]

export default function SettingsModal() {
  const providers = useStore((s) => s.providers)
  const settings = useStore((s) => s.settings)
  const settingsTab = useStore((s) => s.settingsTab)
  const openSettingsTab = useStore((s) => s.openSettingsTab)
  const setOverlay = useStore((s) => s.setOverlay)
  const { lang } = useLang()

  const [editing, setEditing] = useState<string | 'new' | null>(null)

  if (!settings) return null

  if (editing) {
    return (
      <Modal title={editing === 'new' ? (lang === 'ar' ? 'مزود جديد' : 'New provider') : (lang === 'ar' ? 'تعديل المزود' : 'Edit provider')} onClose={() => setEditing(null)} size="md">
        <ProviderForm initial={providers.find((p) => p.id === editing)} onDone={() => setEditing(null)} onCancel={() => setEditing(null)} />
      </Modal>
    )
  }

  const activeIndex = Math.max(0, SETTINGS_TABS.findIndex((t) => t.id === settingsTab))
  const active = SETTINGS_TABS[activeIndex]

  return (
    <Modal title={lang === 'ar' ? 'مركز الإعدادات والتخصيص الهندسي' : 'Settings & engineering customization center'} onClose={() => setOverlay(null)} size="lg" bare>
      <div className="set-shell">
        <aside className="set-rail">
          <div className="set-brand">
            <span className="set-emblem"><Settings2 size={19} /></span>
            <div>
              <h2 className="set-brand-title">{lang === 'ar' ? 'مركز الإعدادات' : 'Settings center'}</h2>
              <p className="set-brand-sub">{lang === 'ar' ? 'تخصيص المحرّك والوكلاء' : 'Engine & agent customization'}</p>
            </div>
          </div>

          <nav className="set-nav" role="tablist" aria-orientation="vertical" aria-label={lang === 'ar' ? 'أقسام الإعدادات' : 'Settings sections'}>
            {SETTINGS_TABS.map(({ id, icon: Icon, label, hint }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={settingsTab === id}
                onClick={() => openSettingsTab(id)}
                className="set-nav-item"
              >
                <span className="set-nav-icon"><Icon size={16} /></span>
                <span className="set-nav-text">
                  <span className="set-nav-label">{label[lang]}</span>
                  <span className="set-nav-hint">{hint[lang]}</span>
                </span>
              </button>
            ))}
          </nav>

          <div className="set-rail-foot">
            <span className="set-kbd">Esc</span>
            <span>{lang === 'ar' ? 'للإغلاق' : 'to close'}</span>
          </div>
        </aside>

        <div className="set-main">
          <header className="set-main-head">
            <div>
              <p className="set-eyebrow"><span dir="ltr">{`0${activeIndex + 1} / 0${SETTINGS_TABS.length}`}</span></p>
              <h3 className="set-main-title">{active.label[lang]}</h3>
              <p className="set-main-desc">{active.desc[lang]}</p>
            </div>
            <button className="icon-btn set-close" onClick={() => setOverlay(null)} aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}><X size={17} /></button>
          </header>

          <div className="set-scroll" key={settingsTab} role="tabpanel" aria-label={active.label[lang]}>
            {settingsTab === 'providers' && <ProvidersTab onEdit={setEditing} />}
            {settingsTab === 'prompts' && <PromptsTab />}
            {settingsTab === 'skills' && <SkillsTab />}
            {settingsTab === 'subscription' && <SubscriptionTab />}
            {settingsTab === 'system' && <SystemTab />}
          </div>
        </div>
      </div>
    </Modal>
  )
}
