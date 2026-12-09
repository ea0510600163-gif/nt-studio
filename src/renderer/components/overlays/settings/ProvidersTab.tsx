import { Boxes, ChevronDown, Laptop, Layers, Link2, LoaderCircle, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PRESETS } from '@shared/models'
import type { LocalAgentInfo } from '@shared/types'
import { useStore } from '@/lib/store'
import { L, useLang } from '@/lib/i18n'
import { ProviderIcon } from '@/lib/providerIcons'
import { confirmAction } from '@/components/ConfirmDialog'
import { errText, SectionCard } from '@/components/settingsShared'

export default function ProvidersTab({ onEdit }: { onEdit: (id: string) => void }) {
  const providers = useStore((s) => s.providers)
  const settings = useStore((s) => s.settings)
  const setSettings = useStore((s) => s.setSettings)
  const refreshProviders = useStore((s) => s.refreshProviders)
  const notify = useStore((s) => s.notify)
  const { lang } = useLang()
  const [agents, setAgents] = useState<LocalAgentInfo[] | null>(null)
  const [openAgent, setOpenAgent] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [linking, setLinking] = useState('')

  const scan = () => {
    void window.nt.agents
      .scan()
      .then(setAgents)
      .catch(() => setAgents([]))
  }
  useEffect(() => {
    scan()
  }, [])

  if (!settings) return null
  const models = providers.flatMap((p) => p.models.map((m) => ({ providerId: p.id, modelId: m.id, label: `${p.name} · ${m.id}` })))
  const key = (r: { providerId: string; modelId: string } | null) => (r ? `${r.providerId}::${r.modelId}` : '')
  const pick = (v: string) => { const [providerId, ...rest] = v.split('::'); return v ? { providerId, modelId: rest.join('::') } : null }

  const remove = (p: { id: string; name: string }) => {
    void (async () => {
      const ok = await confirmAction({
        title: lang === 'ar' ? 'حذف المزود' : 'Delete provider',
        message: lang === 'ar' ? `سيُحذف «${p.name}» وكل نماذجه من الإعدادات. لا يمكن التراجع عن الحذف.` : `"${p.name}" and all its models will be removed from settings. Deletion cannot be undone.`,
        confirmLabel: lang === 'ar' ? 'حذف' : 'Delete',
        tone: 'coral'
      })
      if (!ok) return
      try {
        await window.nt.providers.remove(p.id)
        await refreshProviders()
        notify(lang === 'ar' ? 'تم حذف المزود' : 'Provider deleted', 'info')
      } catch (e) {
        notify(lang === 'ar' ? `تعذّر حذف المزود: ${errText(e)}` : `Could not delete provider: ${errText(e)}`, 'error')
      }
    })()
  }

  const openPicker = (a: LocalAgentInfo) => {
    if (openAgent === a.id) {
      setOpenAgent('')
      return
    }
    setOpenAgent(a.id)
    setPicked(a.linkedModelIds.length ? a.linkedModelIds : a.models.filter((m) => m.free).map((m) => m.id))
  }

  const toggle = (id: string) => setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))

  const link = (a: LocalAgentInfo) => {
    setLinking(a.id)
    void (async () => {
      try {
        await window.nt.agents.link(a.id, picked)
        await refreshProviders()
        scan()
        setOpenAgent('')
        notify(lang === 'ar' ? 'تم ربط الأداة وإضافة نماذجها' : 'Tool linked and its models added', 'info')
      } catch (e) {
        notify(lang === 'ar' ? `تعذّر الربط: ${errText(e)}` : `Could not link: ${errText(e)}`, 'error')
      } finally {
        setLinking('')
      }
    })()
  }

  const agentStatus = (a: LocalAgentInfo) => {
    if (a.providerId) return { tone: 'jade', text: lang === 'ar' ? 'مربوطة' : 'Linked' }
    if (a.signedIn) return { tone: 'sky', text: lang === 'ar' ? `${a.models.length} نموذج` : `${a.models.length} models` }
    if (a.installed) return { tone: 'mute', text: lang === 'ar' ? 'غير مسجّلة الدخول' : 'Not signed in' }
    return { tone: 'mute', text: lang === 'ar' ? 'غير مثبّتة' : 'Not installed' }
  }

  return (
    <div className="set-stack">
      <SectionCard icon={Laptop} title={lang === 'ar' ? 'الأدوات على الجهاز' : 'Tools on this device'}>
        {!agents ? (
          <p className="set-hint">{lang === 'ar' ? 'يجري فحص الجهاز…' : 'Scanning this device…'}</p>
        ) : (
          <div className="int-rows">
            {agents.map((a) => {
              const status = agentStatus(a)
              const open = openAgent === a.id
              return (
                <article key={a.id} className="int-item" data-open={open}>
                  <button type="button" className="int-summary" aria-expanded={open} disabled={!a.signedIn || !a.models.length} onClick={() => openPicker(a)}>
                    <ProviderIcon name={a.name} />
                    <span className="int-name"><bdi>{a.name}</bdi></span>
                    <span className="badge" data-tone={status.tone}>{status.text}</span>
                    <ChevronDown size={15} className="int-chevron" />
                  </button>
                  {open && (
                    <div className="int-body">
                      <p className="set-hint">
                        {a.account
                          ? lang === 'ar' ? `الحساب: ${a.account} — اختر النماذج التي تريدها.` : `Account: ${a.account} — pick the models you want.`
                          : a.signedIn
                            ? lang === 'ar' ? 'اختر النماذج التي تريد ربطها.' : 'Pick the models to link.'
                            : lang === 'ar' ? 'سجّل الدخول في التطبيق أولاً.' : 'Sign in within the app first.'}
                      </p>
                      <ul className="mt-3 max-h-64 divide-y divide-hair overflow-auto r-4 border border-hair">
                        {a.models.map((m) => (
                          <li key={m.id} className="flex items-center gap-2 bg-surface px-3 py-2">
                            <input id={`agent-${a.id}-${m.id}`} type="checkbox" checked={picked.includes(m.id)} onChange={() => toggle(m.id)} />
                            <label htmlFor={`agent-${a.id}-${m.id}`} className="mono min-w-0 flex-1 truncate text-start t-sm">{m.name}</label>
                            {m.free && <span className="badge" data-tone="jade">{lang === 'ar' ? 'مجاني' : 'Free'}</span>}
                            {m.vision && <span className="badge" data-tone="sky">{lang === 'ar' ? 'صور' : 'Vision'}</span>}
                            {m.contextWindow > 0 && <span className="badge num" data-tone="mute">{Math.round(m.contextWindow / 1000)}K</span>}
                          </li>
                        ))}
                      </ul>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button className="btn btn-brass" disabled={!picked.length || linking === a.id} onClick={() => link(a)}>
                          {linking === a.id ? <LoaderCircle size={15} className="spin" /> : <Link2 size={15} />}
                          {a.providerId ? (lang === 'ar' ? 'تحديث الربط' : 'Update link') : (lang === 'ar' ? 'ربط المحدد' : 'Link selected')}
                        </button>
                        <button className="btn btn-ghost" onClick={() => setOpenAgent('')}>{lang === 'ar' ? 'إلغاء' : 'Cancel'}</button>
                        <button className="chip" onClick={() => setPicked(a.models.filter((m) => m.free).map((m) => m.id))}>{lang === 'ar' ? 'المجاني فقط' : 'Free only'}</button>
                      </div>
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </SectionCard>

      <SectionCard
        icon={Boxes}
        title={lang === 'ar' ? 'المزوّدون' : 'Providers'}
        action={<button className="btn btn-brass" onClick={() => onEdit('new')}><Plus size={15} /> {lang === 'ar' ? 'إضافة مزود' : 'Add provider'}</button>}
      >
        {providers.length === 0 ? (
          <div className="set-empty">
            <Boxes size={22} />
            <p>{lang === 'ar' ? 'لا مزوّدين بعد — أضف أول مزود لبدء الجلسات.' : 'No providers yet — add your first provider to start sessions.'}</p>
          </div>
        ) : (
          <div className="int-rows">
            {providers.map((p) => (
              <article key={p.id} className="int-item provider-saved-row">
                <button type="button" className="int-summary" aria-label={L(lang, `تعديل ${p.name}`, `Edit ${p.name}`)} onClick={() => onEdit(p.id)}>
                  <ProviderIcon name={PRESETS.find((preset) => preset.baseUrl === p.baseUrl)?.name ?? agents?.find((a) => a.providerId === p.id)?.name} />
                  <span className="int-name"><bdi>{p.name}</bdi></span>
                  <Pencil size={15} className="int-chevron" />
                </button>
                <button type="button" className="icon-btn" aria-label={L(lang, `حذف ${p.name}`, `Delete ${p.name}`)} onClick={() => remove(p)}><Trash2 size={15} /></button>
              </article>
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard
        icon={Layers}
        title={lang === 'ar' ? 'النماذج النشطة' : 'Active models'}
      >
        <div className="set-grid set-grid-2">
          <div>
            <label className="set-label" htmlFor="settings-default-model">{lang === 'ar' ? 'النموذج الافتراضي' : 'Default model'}</label>
            <select id="settings-default-model" className="field" value={key(settings.defaultModel)} onChange={(e) => void setSettings({ defaultModel: pick(e.target.value) })}>
              <option value="">{lang === 'ar' ? '— اختر —' : '— Select —'}</option>{models.map((m) => <option key={key(m)} value={key(m)}>{m.label}</option>)}
            </select>
          </div>
          <div>
            <label className="set-label" htmlFor="settings-fallback-model">{lang === 'ar' ? 'النموذج الاحتياطي (عند تكرار الفشل)' : 'Fallback model (on repeated failure)'}</label>
            <select id="settings-fallback-model" className="field" value={key(settings.fallbackModel)} onChange={(e) => void setSettings({ fallbackModel: pick(e.target.value) })}>
              <option value="">{lang === 'ar' ? '— بلا —' : '— None —'}</option>{models.map((m) => <option key={key(m)} value={key(m)}>{m.label}</option>)}
            </select>
          </div>
        </div>
        <p className="set-hint">{lang === 'ar' ? 'الاحتياطي يعمل فقط بعد تكرار فشل النموذج الافتراضي.' : 'The fallback engages only after the default model fails repeatedly.'}</p>
      </SectionCard>
    </div>
  )
}
