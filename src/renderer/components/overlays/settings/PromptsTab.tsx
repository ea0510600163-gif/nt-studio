import { Bot, Check, Code2, MessageSquarePlus, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Lang } from '@shared/types'
import { useStore } from '@/lib/store'
import { useLang } from '@/lib/i18n'
import { errText, SectionCard } from '@/components/settingsShared'

function PromptCard({ icon, title, desc, value, onChange, placeholder, defaultText, lang }: { icon: LucideIcon; title: string; desc: string; value: string; onChange: (v: string) => void; placeholder: string; defaultText: string; lang: Lang }) {
  const custom = value.trim() !== ''
  return (
    <SectionCard
      icon={icon}
      title={title}
      desc={desc}
      action={
        <>
          {defaultText !== '' && (
            <button type="button" className="chip" onClick={() => onChange(defaultText)}>
              {lang === 'ar' ? 'تعبئة الافتراضي' : 'Fill default'}
            </button>
          )}
          {custom && (
            <button type="button" className="chip" onClick={() => onChange('')}>
              {lang === 'ar' ? 'استعادة الافتراضي' : 'Restore default'}
            </button>
          )}
        </>
      }
    >
      <textarea
        dir="auto"
        className="field mono t-xs set-textarea"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
      <div className="set-meta">
        <span className="num">{value.length.toLocaleString('en-US')} {lang === 'ar' ? 'حرف' : 'chars'}</span>
        <span className="badge" data-tone={custom ? 'jade' : 'mute'}>{custom ? (lang === 'ar' ? 'مخصّص' : 'Custom') : (lang === 'ar' ? 'الافتراضي' : 'Default')}</span>
      </div>
    </SectionCard>
  )
}

export default function PromptsTab() {
  const settings = useStore((s) => s.settings)
  const defaultPrompts = useStore((s) => s.defaultPrompts)
  const setSettings = useStore((s) => s.setSettings)
  const notify = useStore((s) => s.notify)
  const { lang } = useLang()

  const [persona, setPersona] = useState(settings?.persona ?? '')
  const [studioPrompt, setStudioPrompt] = useState(settings?.studioPrompt ?? '')
  const [agentPrompt, setAgentPrompt] = useState(settings?.agentPrompt ?? '')

  useEffect(() => { setPersona(settings?.persona ?? '') }, [settings?.persona])
  useEffect(() => { setStudioPrompt(settings?.studioPrompt ?? '') }, [settings?.studioPrompt])
  useEffect(() => { setAgentPrompt(settings?.agentPrompt ?? '') }, [settings?.agentPrompt])

  if (!settings) return null

  const savePrompts = async () => {
    try {
      await setSettings({
        studioPrompt: studioPrompt.trim(),
        agentPrompt: agentPrompt.trim(),
        persona: persona.trim()
      })
      notify(lang === 'ar' ? 'حُفظت إعدادات برومنت الوكلاء بنجاح' : 'Agent prompt settings saved successfully', 'info')
    } catch (e) {
      notify(lang === 'ar' ? `تعذّر حفظ البرومنت: ${errText(e)}` : `Could not save prompts: ${errText(e)}`, 'error')
    }
  }

  return (
    <div className="set-stack">
      <PromptCard
        icon={Code2}
        title={lang === 'ar' ? 'برومنت وضع البناء (Studio)' : 'Studio build prompt'}
        desc={lang === 'ar' ? 'الدليل التعريفي الأساسي للوكيل في وضع البرمجة وبناء وتعديل المشاريع. اتركه فارغاً لاستخدام الدليل الافتراضي أو خصّصه بالكامل.' : 'The core reference guide for the agent in coding and project build/edit mode. Leave empty to use the default guide or fully customize it.'}
        value={studioPrompt}
        onChange={setStudioPrompt}
        placeholder={defaultPrompts.studioPrompt || (lang === 'ar' ? 'الدليل التعريفي الافتراضي لوضع Studio…' : 'Default Studio mode reference guide…')}
        defaultText={defaultPrompts.studioPrompt}
        lang={lang}
      />

      <PromptCard
        icon={Bot}
        title={lang === 'ar' ? 'برومنت التحكم بالكمبيوتر' : 'Computer-control prompt'}
        desc={lang === 'ar' ? 'الدليل التعريفي للوكيل في وضع التحكم الكامل بسطح المكتب وواجهات ويندوز (لقطات + UIA). اتركه فارغاً للدليل الافتراضي أو خصّصه بالكامل.' : 'The reference guide for the agent in full desktop and Windows UI control mode (screenshots + UIA). Leave empty for the default guide or fully customize it.'}
        value={agentPrompt}
        onChange={setAgentPrompt}
        placeholder={defaultPrompts.agentPrompt || (lang === 'ar' ? 'الدليل التعريفي الافتراضي لوضع التحكم بالكمبيوتر…' : 'Default computer-control mode reference guide…')}
        defaultText={defaultPrompts.agentPrompt}
        lang={lang}
      />

      <PromptCard
        icon={MessageSquarePlus}
        title={lang === 'ar' ? 'التوجيه الشخصي الإضافي' : 'Personal standing briefing'}
        desc={lang === 'ar' ? 'توجيه حر يُلحق بذيل تعليمات النظام في جميع الأوضاع (أسلوب الوكيل، تفضيلاتك الخاصة، قواعدك المفضلة).' : 'Free-form briefing appended to the end of system instructions in all modes (agent style, your preferences, favorite rules).'}
        value={persona}
        onChange={setPersona}
        placeholder={lang === 'ar' ? 'مثال: خاطبني دائماً باختصار، واستخدم تصميمات هندسية داكنة عالية الفخامة…' : 'Example: always address me briefly, and use luxurious dark engineering designs…'}
        defaultText=""
        lang={lang}
      />

      <div className="set-actions">
        <p className="set-hint">{lang === 'ar' ? 'تُحفظ التغييرات في الإعدادات وتُستخدم عند بناء تعليمات النظام.' : 'Changes are saved to settings and used when system instructions are built.'}</p>
        <button type="button" className="btn btn-brass" onClick={() => void savePrompts()}>
          <Check size={15} /> {lang === 'ar' ? 'حفظ جميع إعدادات البرومنت' : 'Save all prompt settings'}
        </button>
      </div>
    </div>
  )
}
