import { ChevronDown, LoaderCircle, Plug, RefreshCw, Search, Unplug } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { IntegrationState, IntegrationStatus } from '@shared/types'
import { CATEGORIES, PLATFORMS, PLATFORM_IDS } from '@shared/integrations'
import { useStore } from '@/lib/store'
import { L, useLang } from '@/lib/i18n'
import { PlatformIcon, platformAccent } from '@/lib/platforms'
import { confirmAction } from '@/components/ConfirmDialog'
import Modal from '@/components/overlays/Modal'

const STATUS: Record<IntegrationStatus, { ar: string; en: string }> = {
  connected: { ar: 'متصل', en: 'Connected' },
  connecting: { ar: 'جارٍ الربط', en: 'Connecting' },
  disconnected: { ar: 'غير متصل', en: 'Not connected' },
  error: { ar: 'خطأ', en: 'Error' }
}

const time = (ts: number, lang: 'ar' | 'en') =>
  new Date(ts).toLocaleTimeString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })

function ConnectorRow({ state }: { state: IntegrationState }) {
  const { lang } = useLang()
  const connect = useStore((s) => s.connectIntegration)
  const submitToken = useStore((s) => s.submitIntegrationToken)
  const submitClient = useStore((s) => s.submitIntegrationClient)
  const cancel = useStore((s) => s.cancelIntegration)
  const disconnect = useStore((s) => s.disconnectIntegration)
  const refresh = useStore((s) => s.refreshIntegration)
  const notify = useStore((s) => s.notify)
  const [token, setToken] = useState('')
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(false)
  const [toolsOpen, setToolsOpen] = useState(false)
  const platform = PLATFORMS[state.id]
  const accent = platformAccent(state.id)
  const status = STATUS[state.status]

  useEffect(() => {
    if (state.status === 'connecting' || state.status === 'error' || state.needsToken || state.needsClient) setOpen(true)
  }, [state.status, state.needsToken, state.needsClient])

  useEffect(() => {
    if (state.status !== 'connecting') setToken('')
  }, [state.status])

  const run = async (action: () => Promise<void>, failure: string) => {
    if (busy) return
    setBusy(true)
    try {
      await action()
    } catch (e) {
      notify(`${failure}: ${e instanceof Error ? e.message : String(e)}`, 'error')
    } finally {
      setBusy(false)
    }
  }

  const askDisconnect = async () => {
    const ok = await confirmAction({
      title: L(lang, `فصل حساب ${platform.name.ar}`, `Disconnect ${platform.name.en}`),
      message: L(
        lang,
        'سيُحذف التفويض المحفوظ على هذا الجهاز وتُزال أدوات الموصل من الوكيل. يمكنك الربط مجددًا في أي وقت.',
        'The authorization saved on this machine is deleted and the connector tools are removed from the agent. You can connect again anytime.'
      ),
      confirmLabel: L(lang, 'فصل الحساب', 'Disconnect'),
      tone: 'coral'
    })
    if (ok) await run(() => disconnect(state.id), L(lang, 'تعذّر فصل الحساب', 'Could not disconnect'))
  }

  const canSubmitClient = clientId.trim().length > 0 && clientSecret.trim().length > 0

  return (
    <article className="int-item" data-status={state.status} data-open={open}>
      <button type="button" className="int-summary" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="int-icon" style={{ color: accent }}>
          <PlatformIcon id={state.id} size={17} />
        </span>
        <span className="int-name">{platform.name[lang]}</span>
        {state.status !== 'disconnected' && (
          <span className="int-dot" data-status={state.status} title={status[lang]} aria-label={status[lang]}>
            {state.status === 'connecting' && <LoaderCircle size={9} className="spin" />}
          </span>
        )}
        <ChevronDown size={15} className="int-chevron" />
      </button>

      {open && (
        <div className="int-body">
          <div className="int-body-head">
            <p className="int-desc">{platform.description[lang]}</p>
            <span className="int-status" data-status={state.status}>
              {state.status === 'connecting' && <LoaderCircle size={11} className="spin" />}
              {status[lang]}
            </span>
          </div>

          <div className="int-chips">
            {platform.capabilities.map((c) => (
              <span key={c.en} className="int-chip">{c[lang]}</span>
            ))}
          </div>

          <p className="int-auth">
            <strong>{platform.auth[lang]}</strong>
            <span aria-hidden>·</span>
            {platform.authDetail[lang]}
          </p>

          {state.account && (
            <p className="int-account">
              <span>{L(lang, 'الحساب', 'Account')}</span>
              <strong dir="auto">{state.account}</strong>
            </p>
          )}

          {state.status === 'connecting' && state.pending && (
            <div className="int-pending">
              <p>{L(lang, 'أدخل هذا الرمز في الصفحة التي فُتحت في المتصفح:', 'Enter this code on the page opened in your browser:')}</p>
              <p className="int-code" dir="ltr">{state.pending.userCode}</p>
            </div>
          )}

          {state.status === 'connecting' && !state.pending && !state.needsToken && !state.needsClient && (
            <div className="int-pending">
              <p>{L(lang, 'أكمل التفويض في المتصفح ثم عد إلى هنا — سيتم التفعيل تلقائيًا.', 'Finish the authorization in your browser and come back — it activates automatically.')}</p>
            </div>
          )}

          {state.needsToken && (
            <div className="int-pending">
              <p>{L(lang, 'الصق مفتاح الوصول أو التوكن الخاص بالحساب هنا:', 'Paste the account access key or token here:')}</p>
              <input
                className="field mono"
                dir="ltr"
                type="password"
                value={token}
                placeholder={L(lang, 'الصق التوكن هنا', 'Paste the token here')}
                onChange={(e) => setToken(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && token.trim() && void run(() => submitToken(state.id, token), L(lang, 'تعذّر التحقق من التوكن', 'Could not verify the token'))}
              />
            </div>
          )}

          {state.status === 'connected' && platform.authKind === 'api-key' && platform.optionalToken && (
            <div className="int-pending">
              <p>{L(lang, 'مفتاح API اختياري لرفع الحدود — الصقه هنا إن أردت.', 'Optional API key for higher limits — paste it here if you want.')}</p>
              <input
                className="field mono"
                dir="ltr"
                type="password"
                value={token}
                placeholder={L(lang, 'الصق التوكن هنا', 'Paste the token here')}
                onChange={(e) => setToken(e.target.value)}
              />
              <button className="btn" disabled={busy || !token.trim()} onClick={() => void run(() => submitToken(state.id, token), L(lang, 'تعذّر التحقق من التوكن', 'Could not verify the token'))}>
                {L(lang, 'حفظ المفتاح', 'Save key')}
              </button>
            </div>
          )}

          {state.needsClient && (
            <div className="int-pending">
              <p>{L(lang, 'هذا الموصل يحتاج تطبيق OAuth خاصًا بك: أدخل Client ID وClient Secret.', 'This connector needs your own OAuth app: enter the Client ID and Client Secret.')}</p>
              {state.redirectUri && (
                <>
                  <p>{L(lang, 'إن كان تطبيق OAuth يتطلب عنوان عودة، سجّل هذا العنوان:', 'If your OAuth app requires a redirect URI, register this one:')}</p>
                  <code className="int-redirect" dir="ltr">{state.redirectUri}</code>
                </>
              )}
              <input
                className="field mono"
                dir="ltr"
                value={clientId}
                placeholder="Client ID"
                onChange={(e) => setClientId(e.target.value)}
              />
              <input
                className="field mono"
                dir="ltr"
                type="password"
                value={clientSecret}
                placeholder="Client Secret"
                onChange={(e) => setClientSecret(e.target.value)}
              />
            </div>
          )}

          {state.status === 'error' && state.detail && <p className="int-error">{state.detail}</p>}

          <footer className="int-actions">
            {state.status === 'disconnected' && (
              <button className="btn btn-brass" disabled={busy} onClick={() => void run(() => connect(state.id), L(lang, 'تعذّر بدء الربط', 'Could not start connecting'))}>
                <Plug size={14} /> {L(lang, 'ربط', 'Connect')}
              </button>
            )}
            {state.status === 'connecting' && (
              <>
                {state.needsToken && (
                  <button className="btn btn-brass" disabled={busy || !token.trim()} onClick={() => void run(() => submitToken(state.id, token), L(lang, 'تعذّر التحقق من التوكن', 'Could not verify the token'))}>
                    {L(lang, 'تحقق وربط', 'Verify and connect')}
                  </button>
                )}
                {state.needsClient && (
                  <button className="btn btn-brass" disabled={busy || !canSubmitClient} onClick={() => void run(() => submitClient(state.id, clientId, clientSecret), L(lang, 'تعذّر متابعة الربط', 'Could not continue connecting'))}>
                    {L(lang, 'متابعة الربط', 'Continue')}
                  </button>
                )}
                <button className="btn btn-ghost" disabled={busy} onClick={() => void run(() => cancel(state.id), L(lang, 'تعذّر إلغاء الربط', 'Could not cancel'))}>
                  {L(lang, 'إلغاء', 'Cancel')}
                </button>
              </>
            )}
            {state.status === 'connected' && (
              <>
                <button className="btn" disabled={busy} onClick={() => void run(() => refresh(state.id), L(lang, 'تعذّر تحديث الأدوات', 'Could not refresh tools'))}>
                  <RefreshCw size={14} /> {L(lang, 'تحديث الأدوات', 'Refresh tools')}
                </button>
                <button className="btn btn-ghost" disabled={busy} onClick={() => void run(() => connect(state.id), L(lang, 'تعذّر إعادة التوثيق', 'Could not re-authenticate'))}>
                  {L(lang, 'إعادة التوثيق', 'Re-authenticate')}
                </button>
                <button className="btn btn-danger" disabled={busy} onClick={() => void askDisconnect()}>
                  <Unplug size={14} /> {L(lang, 'فصل', 'Disconnect')}
                </button>
              </>
            )}
            {state.status === 'error' && (
              <>
                <button className="btn btn-brass" disabled={busy} onClick={() => void run(() => connect(state.id), L(lang, 'تعذّرت إعادة المحاولة', 'Could not retry'))}>
                  <Plug size={14} /> {L(lang, 'إعادة المحاولة', 'Retry')}
                </button>
                <button className="btn btn-danger" disabled={busy} onClick={() => void askDisconnect()}>
                  <Unplug size={14} /> {L(lang, 'فصل', 'Disconnect')}
                </button>
              </>
            )}
          </footer>

          {(state.tools.length > 0 || state.operations.length > 0) && (
            <div className="int-extra">
              <button type="button" className="int-extra-toggle" aria-expanded={toolsOpen} onClick={() => setToolsOpen((v) => !v)}>
                <span>
                  {L(lang, 'الأدوات والعمليات', 'Tools and operations')} (<span className="num">{state.tools.length}</span> / <span className="num">{state.operations.length}</span>)
                </span>
                <ChevronDown size={13} className={`transition ${toolsOpen ? 'rotate-180' : ''}`} />
              </button>
              {toolsOpen && (
                <div className="int-extra-body">
                  {state.tools.length > 0 && (
                    <ul className="int-tools">
                      {state.tools.map((tool) => (
                        <li key={tool.name}>
                          <span className="int-tool-title" dir="auto">{tool.title}</span>
                          <span className="int-tool-kind" data-kind={tool.readOnly ? 'read' : 'write'}>
                            {tool.readOnly ? L(lang, 'قراءة', 'Read') : L(lang, 'تعديل', 'Write')}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {state.operations.length > 0 && (
                    <ul className="int-ops">
                      {state.operations.slice(0, 12).map((op) => (
                        <li key={op.id} data-ok={op.ok}>
                          <span className="num mono t-2xs">{time(op.at, lang)}</span>
                          <span className="min-w-0 flex-1 truncate" dir="auto">{op.title}</span>
                          <span className="num t-2xs">{op.ms < 1000 ? `${op.ms}ms` : `${(op.ms / 1000).toFixed(1)}s`}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  )
}

export default function IntegrationsHub() {
  const { lang } = useLang()
  const integrations = useStore((s) => s.integrations)
  const setOverlay = useStore((s) => s.setOverlay)
  const [query, setQuery] = useState('')
  const byId = new Map(integrations.map((s) => [s.id, s]))
  const states = PLATFORM_IDS.map((id) => byId.get(id)).filter((s): s is IntegrationState => !!s)
  const q = query.trim().toLowerCase()
  const filtered = q
    ? states.filter((s) => {
        const p = PLATFORMS[s.id]
        return p.name.ar.toLowerCase().includes(q) || p.name.en.toLowerCase().includes(q) || p.description[lang].toLowerCase().includes(q)
      })
    : states
  const groups = CATEGORIES.map((category) => ({
    category,
    states: filtered.filter((s) => PLATFORMS[s.id].category.en === category.en)
  })).filter((g) => g.states.length > 0)

  return (
    <Modal title={L(lang, 'الموصلات', 'Connectors')} onClose={() => setOverlay(null)} size="lg">
      <div className="int-hub">
        <p className="int-intro">
          {L(
            lang,
            'اربط حساباتك مرة واحدة ليستخدمها الذكاء الاصطناعي مباشرة: المتجر والإعلانات والإيميل والتصميم وإدارة العملاء تصبح أدوات أصلية داخل التطبيق، بصلاحيات تحددها أنت.',
            'Connect your accounts once and the AI uses them directly: commerce, ads, email, design and CRM become native tools inside the app, under permissions you control.'
          )}
        </p>
        <label className="int-search">
          <Search size={15} aria-hidden />
          <input
            className="field"
            type="search"
            value={query}
            placeholder={L(lang, 'ابحث عن موصل…', 'Search connectors…')}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {groups.length === 0 && <p className="int-empty">{L(lang, 'لا يوجد موصل مطابق للبحث.', 'No connector matches the search.')}</p>}
        <div className="int-groups">
          {groups.map((group) => (
            <section key={group.category.en} className="int-group">
              <h3 className="int-group-title">
                {group.category[lang]}
                <span className="num">{group.states.length}</span>
              </h3>
              <div className="int-rows">
                {group.states.map((state) => <ConnectorRow key={state.id} state={state} />)}
              </div>
            </section>
          ))}
        </div>
        <p className="int-foot">
          {L(
            lang,
            'العمليات التي تغيّر حسابك تمرّ عبر بطاقة موافقة في الوضع الافتراضي، وتُنفَّذ تلقائيًا في وضع الوصول الكامل ضمن الصلاحيات الممنوحة.',
            'Operations that change your account go through an approval card in default mode, and run automatically in full-access mode within the granted permissions.'
          )}
        </p>
      </div>
    </Modal>
  )
}
