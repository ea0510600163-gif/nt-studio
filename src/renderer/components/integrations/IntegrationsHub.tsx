import { ChevronDown, LoaderCircle, Plug, RefreshCw, Unplug } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { IntegrationState, IntegrationStatus } from '@shared/types'
import { PLATFORMS, PLATFORM_IDS } from '@shared/integrations'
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

function PlatformCard({ state }: { state: IntegrationState }) {
  const { lang } = useLang()
  const connect = useStore((s) => s.connectIntegration)
  const submitToken = useStore((s) => s.submitIntegrationToken)
  const cancel = useStore((s) => s.cancelIntegration)
  const disconnect = useStore((s) => s.disconnectIntegration)
  const refresh = useStore((s) => s.refreshIntegration)
  const notify = useStore((s) => s.notify)
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(false)
  const platform = PLATFORMS[state.id]
  const accent = platformAccent(state.id)
  const status = STATUS[state.status]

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
        'سيُحذف التفويض المحفوظ على هذا الجهاز وتُزال أدوات المنصة من الوكيل. يمكنك الربط مجددًا في أي وقت.',
        'The authorization saved on this machine is deleted and the platform tools are removed from the agent. You can connect again anytime.'
      ),
      confirmLabel: L(lang, 'فصل الحساب', 'Disconnect'),
      tone: 'coral'
    })
    if (ok) await run(() => disconnect(state.id), L(lang, 'تعذّر فصل الحساب', 'Could not disconnect'))
  }

  return (
    <article className="int-card" data-status={state.status}>
      <header className="int-card-head">
        <span className="int-icon" style={{ color: accent }}>
          <PlatformIcon id={state.id} size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="int-name">{platform.name[lang]}</h3>
          <p className="int-tagline">{platform.tagline[lang]}</p>
        </div>
        <span className="int-status" data-status={state.status}>
          {state.status === 'connecting' && <LoaderCircle size={11} className="spin" />}
          {status[lang]}
        </span>
      </header>

      <p className="int-desc">{platform.description[lang]}</p>

      <div className="int-chips">
        {platform.capabilities.map((c) => (
          <span key={c.en} className="int-chip">{c[lang]}</span>
        ))}
      </div>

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

      {state.status === 'connecting' && !state.pending && !state.needsToken && (
        <div className="int-pending">
          <p>{L(lang, 'أكمل التفويض في المتصفح ثم عد إلى هنا — سيتم التفعيل تلقائيًا.', 'Finish the authorization in your browser and come back — it activates automatically.')}</p>
        </div>
      )}

      {state.needsToken && (
        <div className="int-pending">
          <p>
            {L(
              lang,
              'أنشئ تطبيقًا في إعدادات Gumroad ثم اضغط «Generate access token» والصق التوكن هنا:',
              'Create an application in your Gumroad settings, press "Generate access token" and paste the token here:'
            )}
          </p>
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
            <button className="btn btn-brass" disabled={busy} onClick={() => void run(() => connect(state.id), L(lang, 'تعذّر إعادة المحاولة', 'Could not retry'))}>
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
          <button type="button" className="int-extra-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            <span>
              {L(lang, 'الأدوات والعمليات', 'Tools and operations')} (<span className="num">{state.tools.length}</span> / <span className="num">{state.operations.length}</span>)
            </span>
            <ChevronDown size={13} className={`transition ${open ? 'rotate-180' : ''}`} />
          </button>
          {open && (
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
    </article>
  )
}

export default function IntegrationsHub() {
  const { lang } = useLang()
  const integrations = useStore((s) => s.integrations)
  const setOverlay = useStore((s) => s.setOverlay)
  const byId = new Map(integrations.map((s) => [s.id, s]))
  const states = PLATFORM_IDS.map((id) => byId.get(id)).filter((s): s is IntegrationState => !!s)

  return (
    <Modal title={L(lang, 'التطبيقات والتكاملات', 'Apps & integrations')} onClose={() => setOverlay(null)} size="lg">
      <div className="int-hub">
        <p className="int-intro">
          {L(
            lang,
            'اربط حساباتك مرة واحدة ليستخدمها الذكاء الاصطناعي مباشرة: المستودعات وقواعد البيانات والمنتجات تصبح أدوات أصلية داخل التطبيق، بصلاحيات تحددها أنت.',
            'Connect your accounts once and the AI uses them directly: repositories, databases and products become native tools inside the app, under permissions you control.'
          )}
        </p>
        <div className="int-grid">
          {states.map((state) => (
            <PlatformCard key={state.id} state={state} />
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
