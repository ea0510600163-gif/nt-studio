import { Check, ChevronDown, CircleAlert, ExternalLink, LoaderCircle, Plus, RefreshCw, Search, Trash2 } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { PRESETS, inferModel, type Preset } from '@shared/models'
import { endpointUrl, isMadarEndpoint, operationForStyle } from '@shared/endpoint'
import { isLocalBaseUrl } from '@shared/trusted'
import type { ApiStyle, Lang, ModelInfo, ProviderPublic } from '@shared/types'
import { L, useLang } from '@/lib/i18n'
import { useStore } from '@/lib/store'
import { ProviderIcon } from '@/lib/providerIcons'
import { errText } from '@/components/settingsShared'

const apiStyles = (lang: Lang): { id: ApiStyle; label: string }[] => [
  { id: 'openai', label: lang === 'ar' ? 'متوافقة مع OpenAI' : 'OpenAI compatible' },
  { id: 'anthropic', label: lang === 'ar' ? 'متوافقة مع Anthropic' : 'Anthropic compatible' },
  { id: 'responses', label: 'OpenAI Responses' }
]

const MAX_MODELS = 80
const CTX = { min: 1024, max: 4_000_000 }
const OUT = { min: 256, max: 2_000_000 }
const OUT_DEFAULT = 64_000
const PRICE = { min: 0, max: 1_000 }
const errUrl = (lang: Lang): string => (lang === 'ar' ? 'رابط غير صالح — مثال: https://api.example.com/v1' : 'Invalid URL — e.g. https://api.example.com/v1')
const URL_RE = /^https?:\/\/[a-z0-9.-]+(?::\d+)?(?:[/?#]\S*)?$/i
const num = (n: number) => n.toLocaleString('en-US')
const fp = (n: number) => String(+(n.toFixed(6)))
const patchCost = (m: ModelInfo, p: { input?: number; output?: number; cacheRead?: number; cacheWrite?: number }): Partial<ModelInfo> => ({
  cost: { input: m.cost?.input ?? 0, output: m.cost?.output ?? 0, cacheRead: m.cost?.cacheRead, cacheWrite: m.cost?.cacheWrite, ...p }
})

function CapNum({ label, hint, value, min, max, onCommit, float = false }: { label: string; hint: string; value: number; min: number; max: number; onCommit: (n: number) => void; float?: boolean }) {
  const { lang } = useLang()
  const [raw, setRaw] = useState(() => String(value))
  const [dirty, setDirty] = useState(false)
  useEffect(() => { if (!dirty) setRaw(String(value)) }, [value, dirty])
  const n = Number(raw)
  const bad = raw.trim() === '' || !Number.isFinite(n) || (!float && !Number.isInteger(n)) || n < min || n > max
  const commit = () => {
    setDirty(false)
    const v = Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min
    setRaw(String(v))
    onCommit(v)
  }
  return (
    <div>
      <label className="label">{label}</label>
      <input
        dir="ltr"
        type="number"
        step={float ? 'any' : 1}
        className="field mono t-md"
        min={min}
        max={max}
        value={raw}
        aria-invalid={bad || undefined}
        onChange={(e) => { setDirty(true); setRaw(e.target.value) }}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit() } }}
      />
      <p className={`t-2xs mt-1 ${bad ? 'text-coral' : 'text-faint'}`}>{bad ? (lang === 'ar' ? `عدد ${float ? '' : 'صحيح '}بين ${num(min)} و ${num(max)}` : `A ${float ? '' : 'whole '}number between ${num(min)} and ${num(max)}`) : hint}</p>
    </div>
  )
}

const presetName = (preset: Preset, lang: Lang) => lang === 'ar' && preset.nameAr ? preset.nameAr : preset.name

export default function ProviderForm({ initial, onDone, onCancel }: { initial?: ProviderPublic; onDone: () => void; onCancel?: () => void }) {
  const { lang } = useLang()
  const refresh = useStore((s) => s.refreshProviders)
  const notify = useStore((s) => s.notify)
  const settings = useStore((s) => s.settings)
  const [name, setName] = useState(initial?.name ?? '')
  const [baseUrl, setBaseUrl] = useState(initial?.baseUrl ?? '')
  const [apiKey, setApiKey] = useState('')
  const [style, setStyle] = useState<ApiStyle>(initial?.apiStyle ?? 'openai')
  const [opencode, setOpencode] = useState<boolean>(initial?.opencode ?? false)
  const [models, setModels] = useState<ModelInfo[]>(initial?.models ?? [])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState<'' | 'fetch' | 'save'>('')
  const [open, setOpen] = useState<string>('')
  const [err, setErr] = useState('')

  const [selection, setSelection] = useState<Preset | 'custom' | null>(null)
  const [query, setQuery] = useState('')
  const keyId = useId()
  const nameId = useId()
  const urlId = useId()
  const preset = selection === 'custom' ? null : selection
  const keyInput = useRef<HTMLInputElement>(null)
  const urlInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!selection) return
    if (selection === 'custom' || isLocalBaseUrl(selection.baseUrl) || isMadarEndpoint(selection.baseUrl)) urlInput.current?.focus()
    else keyInput.current?.focus()
  }, [selection])

  const choose = (next: Preset | 'custom') => {
    const selected = next === 'custom' ? null : next
    setName(selected?.name ?? '')
    setBaseUrl(selected?.baseUrl ?? '')
    setStyle(selected?.apiStyle ?? 'openai')
    setOpencode(!!selected?.opencode)
    setModels(selected?.models ?? [])
    setApiKey('')
    setDraft('')
    setOpen('')
    setErr('')
    setSelection(next)
  }

  const host = () => { try { return new URL(baseUrl.trim()).hostname } catch { return '' } }
  const urlOk = URL_RE.test(baseUrl.trim())
  const urlBad = baseUrl.trim() !== '' && !urlOk
  const endpointPreview = urlOk ? endpointUrl(baseUrl.trim(), style, operationForStyle(style), initial?.barePath ?? false) : ''
  const madar = isMadarEndpoint(baseUrl)
  const valid = baseUrl.trim() && urlOk && models.length > 0 && (apiKey.trim() || initial?.hasKey || initial?.keyless || isLocalBaseUrl(baseUrl) || madar)

  const addModel = (id: string) => {
    const t = id.trim()
    if (t && !models.some((m) => m.id === t)) setModels([...models, { ...inferModel(t), origin: 'manual' }])
    setDraft('')
  }
  const patch = (id: string, p: Partial<ModelInfo>) => setModels(models.map((m) => (m.id === id ? { ...m, ...p } : m)))

  const fetchModels = async () => {
    setBusy('fetch')
    setErr('')
    try {
      const list = await window.nt.providers.fetchModels({ id: initial?.id, baseUrl, apiKey, apiStyle: style })
      const merged = [...models]
      for (const m of list) if (!merged.some((x) => x.id === m.id)) merged.push({ ...m, origin: 'catalog' })
      setModels(merged.slice(0, MAX_MODELS))
      if (!list.length) setErr(lang === 'ar' ? 'لم يُرجع المزود قائمة نماذج؛ أضفها يدوياً.' : 'The provider returned no models; add them manually.')
    } catch (e) {
      setErr(lang === 'ar' ? 'تعذّر جلب القائمة (' + errText(e) + '). أضف النماذج يدوياً.' : 'Could not fetch the list (' + errText(e) + '). Add the models manually.')
    } finally {
      setBusy('')
    }
  }

  const save = async () => {
    if (!urlOk) {
      setErr(errUrl(lang))
      return
    }
    setBusy('save')
    setErr('')
    try {
      const p = await window.nt.providers.save({ id: initial?.id, name: name || host() || (lang === 'ar' ? 'مزوّد' : 'Provider'), baseUrl, apiKey, apiStyle: style, models, opencode, headers: initial?.headers, barePath: initial?.barePath, tool: initial?.tool, keyless: initial?.keyless })
      await refresh()
      onDone()
      if (!isMadarEndpoint(p.baseUrl)) {
        const dm = settings?.defaultModel
        const target = open || (dm && dm.providerId === p.id ? dm.modelId : '')
        void window.nt.providers.test(p.id, target || undefined)
          .then((r) => { if (!r.ok) notify(lang === 'ar' ? `تم الحفظ، لكن اختبار الاتصال فشل: ${r.message}` : `Saved, but the connection test failed: ${r.message}`, 'warn') })
          .catch((e) => notify(lang === 'ar' ? `تعذّر اختبار الاتصال: ${errText(e)}` : `Could not test the connection: ${errText(e)}`, 'error'))
      }
    } catch (e) {
      setErr(errText(e))
      setBusy('')
    }
  }

  const form = (
    <div className="provider-form">
      <div>
        {madar ? <p className="set-hint">{L(lang, 'مدار يستخدم جلسة حسابك ورصيد Pilot؛ لا يحتاج مفتاح مزود.', 'Madar uses your Pilot account and credits; no provider key is needed.')}</p> : <>
          <div className="provider-key-head">
            <label className="set-label" htmlFor={keyId}>{L(lang, 'مفتاح API', 'API key')}</label>
            {preset?.keyUrl && <a href={preset.keyUrl} target="_blank" rel="noreferrer noopener">{L(lang, 'إنشاء مفتاح', 'Get a key')} <ExternalLink size={13} /></a>}
          </div>
          <input id={keyId} ref={keyInput} dir="ltr" type="password" autoComplete="off" className="field mono" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={initial?.hasKey ? '••••••••••••' : 'sk-…'} />
          {initial?.hasKey && <p className="set-hint mt-2">{L(lang, 'اتركه فارغاً للإبقاء على المفتاح المحفوظ.', 'Leave blank to keep the saved key.')}</p>}
          {isLocalBaseUrl(baseUrl) && <p className="set-hint mt-2">{L(lang, 'المفتاح اختياري للاتصال المحلي.', 'The key is optional for local connections.')}</p>}
        </>}
      </div>
      <details className="provider-details" open={!(initial?.models ?? preset?.models)?.length}>
        <summary>{L(lang, 'الاتصال والنماذج', 'Connection and models')}<ChevronDown size={16} /></summary>
        <div className="provider-details-body">
          <div className="set-grid set-grid-2">
            <div>
              <label className="set-label" htmlFor={nameId}>{lang === 'ar' ? 'اسم المزود' : 'Provider name'}</label>
              <input id={nameId} className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder={lang === 'ar' ? 'مثال: Anthropic' : 'E.g. Anthropic'} />
            </div>
            <div>
              <label className="set-label" htmlFor={urlId}>{lang === 'ar' ? 'عنوان الاتصال' : 'Base URL'}</label>
              <input id={urlId} ref={urlInput} dir="ltr" className="field mono" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://api.example.com/v1" aria-invalid={urlBad || undefined} readOnly={madar} />
              {urlBad && <p className="t-2xs mt-1 text-coral">{errUrl(lang)}</p>}
              {urlOk && <p className="mono t-2xs mt-1 truncate text-faint" dir="ltr" title={endpointPreview}>{lang === 'ar' ? 'الطلب إلى: ' : 'Endpoint: '}{endpointPreview}</p>}
              {!urlBad && <p className="t-2xs mt-1 text-faint">{lang === 'ar' ? 'ألصق عنوان المزوّد كما في وثائقه؛ يقبل التطبيق رابط الواجهة الكامل أيضًا.' : 'Paste the provider URL from its docs; a full endpoint URL also works.'}</p>}
            </div>
          </div>
          <div>
            <span className="set-label">{lang === 'ar' ? 'نوع الواجهة' : 'API style'}</span>
            <div className="seg set-seg" role="listbox" aria-label={lang === 'ar' ? 'نوع الواجهة' : 'API style'}>
              {apiStyles(lang).map((s) => (
                <button key={s.id} role="option" aria-selected={style === s.id} disabled={madar} onClick={() => setStyle(s.id)} className="seg-item flex-1">{s.label}</button>
              ))}
            </div>
          </div>
          <label className="flex items-start gap-3 r-4 border border-hair bg-surface p-3.5">
            <input type="checkbox" className="mt-1" checked={opencode} onChange={(e) => setOpencode(e.target.checked)} disabled={madar} />
            <span>
              <span className="t-md font-medium">{lang === 'ar' ? 'مزوّد OpenCode (Go)' : 'OpenCode provider (Go)'}</span>
              <span className="block t-sm text-mute">{lang === 'ar' ? 'يرسل ترويسة ' : 'Sends the '}<span className="mono">x-opencode-session</span>{lang === 'ar' ? ' ومعرّف الجلسة مع كل نداء. فعّلها لمزوّد OpenCode فقط.' : ' header and the session id with every call. Enable it only for an OpenCode provider.'}</span>
            </span>
          </label>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="t-sm font-medium text-mute">{lang === 'ar' ? 'النماذج' : 'Models'}</span>
              <button className="chip" disabled={!baseUrl.trim() || busy !== '' || madar} onClick={() => void fetchModels()}>
                {busy === 'fetch' ? <LoaderCircle size={12} className="spin" /> : <RefreshCw size={12} />} {lang === 'ar' ? 'جلب القائمة تلقائياً' : 'Fetch list automatically'}
              </button>
            </div>
            <div className="flex gap-2">
              <input dir="ltr" className="field mono t-md" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addModel(draft))} placeholder={lang === 'ar' ? 'اسم النموذج ثم Enter' : 'Model name then Enter'} />
              <button className="btn" disabled={!draft.trim()} onClick={() => addModel(draft)}><Plus size={15} />{lang === 'ar' ? 'إضافة' : 'Add'}</button>
            </div>
            {models.length > 0 && (
              <ul className="mt-3 max-h-52 divide-y divide-hair overflow-auto r-4 border border-hair">
                {models.map((m, mi) => {
                  const capsId = `caps-${mi}`
                  return (
                    <li key={m.id} className="bg-surface">
                      <div className="flex items-center gap-2 px-3 py-2">
                        <button className="mono min-w-0 flex-1 truncate text-start t-sm" onClick={() => setOpen(open === m.id ? '' : m.id)} aria-expanded={open === m.id} aria-controls={capsId}>{m.id}</button>
                        {m.apiStyle && <span className="badge" data-tone="mute">{m.apiStyle === 'anthropic' ? 'messages' : m.apiStyle === 'responses' ? 'responses' : 'chat'}</span>}
                        <span className="badge" data-tone={m.tools ? 'sky' : 'mute'}>{m.tools ? (lang === 'ar' ? 'أدوات' : 'Tools') : (lang === 'ar' ? 'نصّي' : 'Text')}</span>
                        {m.vision && <span className="badge" data-tone="jade">{lang === 'ar' ? 'صور' : 'Vision'}</span>}
                        {m.cost && <span className="badge num" data-tone="mute" title={lang === 'ar' ? 'سعر لكل مليون رمز — إدخال/إخراج' : 'Price per million tokens — input/output'}>${fp(m.cost.input)}/${fp(m.cost.output)}</span>}
                        <button className="icon-btn" onClick={() => setOpen(open === m.id ? '' : m.id)} aria-expanded={open === m.id} aria-controls={capsId} aria-label={open === m.id ? (lang === 'ar' ? 'إخفاء القدرات' : 'Hide capabilities') : (lang === 'ar' ? 'تعديل القدرات' : 'Edit capabilities')}><ChevronDown size={13} className={open === m.id ? 'rotate-180' : ''} /></button>
                        <button className="icon-btn" onClick={() => setModels(models.filter((x) => x.id !== m.id))} aria-label={lang === 'ar' ? `حذف ${m.id}` : `Delete ${m.id}`}><Trash2 size={14} /></button>
                      </div>
                      {open === m.id && (
                        <div id={capsId} role="region" aria-label={lang === 'ar' ? `قدرات ${m.id}` : `Capabilities of ${m.id}`} className="border-t border-hair px-3 py-2.5">
                          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 t-sm">
                            <label className="flex items-center gap-2"><input type="checkbox" checked={m.tools} onChange={(e) => patch(m.id, { tools: e.target.checked })} />{lang === 'ar' ? 'يدعم استدعاء الأدوات' : 'Supports tool calling'}</label>
                            <label className="flex items-center gap-2"><input type="checkbox" checked={m.vision} onChange={(e) => patch(m.id, { vision: e.target.checked })} />{lang === 'ar' ? 'يدعم الصور' : 'Supports images'}</label>
                          </div>
                          <div className="mt-2.5 grid grid-cols-2 gap-3">
                            <CapNum label={lang === 'ar' ? 'نافذة السياق' : 'Context window'} hint={lang === 'ar' ? 'الحجم الكلّي للسياق — منه يُحسب متى يبدأ التلخيص التلقائي.' : 'Total context size — used to decide when automatic summarization starts.'} value={m.contextWindow} min={CTX.min} max={CTX.max} onCommit={(n) => patch(m.id, { contextWindow: n })} />
                            <CapNum label={lang === 'ar' ? 'أقصى إخراج' : 'Max output'} hint={lang === 'ar' ? 'ميزانية الكتابة في النداء الواحد — تحدّد حجم ما يكتبه المزوّد دفعة واحدة.' : 'Write budget per call — how much the provider may write at once.'} value={m.maxOutput ?? OUT_DEFAULT} min={OUT.min} max={OUT.max} onCommit={(n) => patch(m.id, { maxOutput: n })} />
                          </div>
                          <div className="mt-3 grid grid-cols-2 gap-3">
                            <CapNum float label={lang === 'ar' ? 'سعر الإدخال ($/مليون)' : 'Input price ($/million)'} hint={lang === 'ar' ? 'دولار لكل مليون رمز إدخال — من صفحة أسعار المزود.' : 'Dollars per million input tokens — from the provider pricing page.'} value={m.cost?.input ?? 0} min={PRICE.min} max={PRICE.max} onCommit={(n) => patch(m.id, patchCost(m, { input: n }))} />
                            <CapNum float label={lang === 'ar' ? 'سعر الإخراج ($/مليون)' : 'Output price ($/million)'} hint={lang === 'ar' ? 'دولار لكل مليون رمز إخراج.' : 'Dollars per million output tokens.'} value={m.cost?.output ?? 0} min={PRICE.min} max={PRICE.max} onCommit={(n) => patch(m.id, patchCost(m, { output: n }))} />
                            <CapNum float label={lang === 'ar' ? 'سعر قراءة الكاش ($/مليون)' : 'Cache read price ($/million)'} hint={lang === 'ar' ? 'دولار لكل مليون رمز كاش مقروء — من صفحة أسعار المزود.' : 'Dollars per million cached tokens read — from the provider pricing page.'} value={m.cost?.cacheRead ?? 0} min={PRICE.min} max={PRICE.max} onCommit={(n) => patch(m.id, patchCost(m, { cacheRead: n }))} />
                            <CapNum float label={lang === 'ar' ? 'سعر كتابة الكاش ($/مليون)' : 'Cache write price ($/million)'} hint={lang === 'ar' ? 'دولار لكل مليون رمز تُكتب في الكاش أول مرة — يُبلَّغ عنه في نمط Anthropic فقط.' : 'Dollars per million tokens first written to cache — reported in Anthropic mode only.'} value={m.cost?.cacheWrite ?? 0} min={PRICE.min} max={PRICE.max} onCommit={(n) => patch(m.id, patchCost(m, { cacheWrite: n }))} />
                          </div>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
          {preset?.docsUrl && <a className="set-link self-start" href={preset.docsUrl} target="_blank" rel="noreferrer noopener">{L(lang, 'وثائق المزوّد', 'Provider docs')}</a>}
        </div>
      </details>

      {err && <p className="flex items-start gap-2 t-md text-coral"><CircleAlert size={15} className="mt-0.5 shrink-0" />{err}</p>}
      <div className="provider-form-actions">
        <button className="btn btn-brass" disabled={!valid || busy !== ''} onClick={() => void save()}>
          {busy === 'save' ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />} {initial ? L(lang, 'حفظ التغييرات', 'Save changes') : L(lang, 'حفظ وربط', 'Save and connect')}
        </button>
        {onCancel && <button className="btn btn-ghost" onClick={onCancel}>{lang === 'ar' ? 'إلغاء' : 'Cancel'}</button>}
      </div>
    </div>
  )

  if (initial) return form

  const search = query.trim().toLowerCase()
  const customLabel = L(lang, 'مزوّد مخصّص', 'Custom provider')
  const options = [...PRESETS, 'custom' as const].filter((option) => (
    option === selection || (option === 'custom'
      ? customLabel.toLowerCase().includes(search)
      : [option.name, option.nameAr].some((label) => label?.toLowerCase().includes(search)))
  ))

  return (
    <div className="int-hub">
      <label className="int-search">
        <Search size={15} aria-hidden />
        <input className="field" type="search" value={query} placeholder={L(lang, 'ابحث عن مزوّد…', 'Search providers…')} onChange={(e) => setQuery(e.target.value)} />
      </label>
      {options.length === 0 && <p className="int-empty">{L(lang, 'لا يوجد مزوّد مطابق للبحث.', 'No provider matches the search.')}</p>}
      {options.length > 0 && (
        <div className="int-rows">
          {options.map((option) => {
            const isOpen = selection === option
            const custom = option === 'custom'
            return (
              <article key={custom ? option : option.name} className="int-item" data-open={isOpen}>
                <button type="button" className="int-summary" aria-expanded={isOpen} disabled={busy !== ''} onClick={() => isOpen ? setSelection(null) : choose(option)}>
                  <ProviderIcon name={custom ? undefined : option.name} />
                  <span className="int-name"><bdi>{custom ? customLabel : presetName(option, lang)}</bdi></span>
                  <ChevronDown size={15} className="int-chevron" />
                </button>
                {isOpen && <div className="int-body">{form}</div>}
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
