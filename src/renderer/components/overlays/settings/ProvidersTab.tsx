import { Boxes, Layers, Plus, Trash2 } from 'lucide-react'
import { useStore } from '@/lib/store'
import { useLang } from '@/lib/i18n'
import { confirmAction } from '@/components/ConfirmDialog'
import { errText, SectionCard } from '@/components/settingsShared'

export default function ProvidersTab({ onEdit }: { onEdit: (id: string) => void }) {
  const providers = useStore((s) => s.providers)
  const settings = useStore((s) => s.settings)
  const setSettings = useStore((s) => s.setSettings)
  const refreshProviders = useStore((s) => s.refreshProviders)
  const notify = useStore((s) => s.notify)
  const { lang } = useLang()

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

  return (
    <div className="set-stack">
      <SectionCard
        icon={Boxes}
        title={lang === 'ar' ? 'المزوّدون' : 'Providers'}
        desc={lang === 'ar' ? 'كل مزود بمفتاحه ونماذجه — أضف، عدّل القدرات، أو احذف في أي وقت.' : 'Each provider with its key and models — add, edit capabilities, or delete at any time.'}
        action={<button className="btn btn-brass" onClick={() => onEdit('new')}><Plus size={15} /> {lang === 'ar' ? 'إضافة مزود' : 'Add provider'}</button>}
      >
        {providers.length === 0 ? (
          <div className="set-empty">
            <Boxes size={22} />
            <p>{lang === 'ar' ? 'لا مزوّدين بعد — أضف أول مزود لبدء الجلسات.' : 'No providers yet — add your first provider to start sessions.'}</p>
          </div>
        ) : (
          <div className="set-list">
            {providers.map((p) => (
              <div key={p.id} className="set-row">
                <span className="set-avatar" aria-hidden="true">{p.name.trim().slice(0, 1)}</span>
                <div className="set-row-main">
                  <div className="set-row-title">
                    <strong>{p.name}</strong>
                    <span className="badge">{p.models.length} {lang === 'ar' ? 'نموذج' : p.models.length === 1 ? 'model' : 'models'}</span>
                  </div>
                  <p className="mono set-row-sub">{p.baseUrl}</p>
                </div>
                <div className="set-row-actions">
                  <button className="btn" onClick={() => onEdit(p.id)}>{lang === 'ar' ? 'تعديل' : 'Edit'}</button>
                  <button className="icon-btn" aria-label={lang === 'ar' ? `حذف ${p.name}` : `Delete ${p.name}`} onClick={() => remove(p)}><Trash2 size={15} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard
        icon={Layers}
        title={lang === 'ar' ? 'النماذج النشطة' : 'Active models'}
        desc={lang === 'ar' ? 'النموذج الافتراضي لكل الجلسات، والاحتياطي عندما يتكرّر الفشل.' : 'The default model for all sessions, and the fallback when failures repeat.'}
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
