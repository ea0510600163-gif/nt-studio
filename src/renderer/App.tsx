import AccountGate from './components/AccountGate'
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { RotateCcw, TriangleAlert } from 'lucide-react'
import type { ApprovalRequest } from '@shared/types'
import Chat from './components/Chat'
import CommandPalette from './components/CommandPalette'
import { ConfirmDialogHost, confirmAction } from './components/ConfirmDialog'
import IntegrationsHub from './components/integrations/IntegrationsHub'
import { IntegrationApprovalHost, requestIntegrationApproval } from './components/integrations/IntegrationApproval'
import ProjectsDrawer from './components/overlays/ProjectsDrawer'
import SettingsModal from './components/overlays/SettingsModal'
import ProviderForm from './components/ProviderForm'
import Stage from './components/Stage'
import TopBar from './components/TopBar'
import WorkspaceRail, { type WorkspaceLayout } from './components/WorkspaceRail'
import { ThemeProvider } from './lib/theme'
import { LangProvider } from './lib/i18n'
import { useLang, L } from './lib/i18n'
import { toolMeta } from './lib/toolMeta'
import { useStore } from './lib/store'
import { isEnglish } from './lib/lang'

const W_MIN = 340
const W_MAX = 680
const W_STEP = 16
const clampW = (v: number) => Math.min(W_MAX, Math.max(W_MIN, v))
const BOOT_GRACE = 8000

function BootGate() {
  const ready = useStore((s) => s.ready)
  const { lang } = useLang()
  const [attempt, setAttempt] = useState(0)
  const [waiting, setWaiting] = useState(true)

  useEffect(() => {
    if (ready) return
    setWaiting(true)
    const t = setTimeout(() => setWaiting(false), BOOT_GRACE)
    return () => clearTimeout(t)
  }, [ready, attempt])

  if (waiting) return <div className="grid h-full place-items-center t-md text-mute">{L(lang, 'جارٍ التحميل…', 'Loading…')}</div>

  return (
    <div className="grid h-full place-items-center p-6">
      <div className="pop rise w-full max-w-[440px] r-4 p-6">
        <div className="mx-auto grid size-10 place-items-center r-full" style={{ background: 'color-mix(in srgb, var(--color-coral) 16%, transparent)', color: 'var(--color-coral)' }}>
          <TriangleAlert size={18} />
        </div>
        <h1 className="mt-4 text-center font-display t-xl font-bold">{L(lang, 'تعذّر إكمال الإقلاع', 'Boot failed')}</h1>
        <p className="mt-2 text-center t-sm text-mute">{L(lang, 'لم تصل بيانات المشروع والجلسات في الوقت المتوقّع. أعد المحاولة، وإن تكرّر فراجع سجلّ التطبيق (app.log داخل مجلد logs في بيانات المستخدم) لمزيد من التفصيل.', 'Project and session data did not arrive in time. Retry, and if it persists check the app log (app.log inside the logs folder in user data) for details.')}</p>
        <button
          className="btn btn-brass mx-auto mt-5"
          onClick={() => { setAttempt((a) => a + 1); void useStore.getState().bootstrap().catch(() => {}) }}
        >
          <RotateCcw size={15} /> {L(lang, 'إعادة المحاولة', 'Retry')}
        </button>
      </div>
    </div>
  )
}

function FirstRun({ onSaved }: { onSaved: () => void }) {
  const { lang } = useLang()
  return (
    <div className="grid h-full items-start overflow-auto p-8" style={{ paddingTop: 'var(--sp-16)' }}>
      <div className="my-auto grid w-full max-w-[980px] items-start gap-12 md:grid-cols-[1fr_1.25fr]">
        <div className="md:sticky md:top-8">
          <div className="mb-6 grid size-14 place-items-center r-5 bg-brass font-display t-3xl font-bold text-[var(--color-accent-ink)]">{L(lang, 'ن', 'N')}</div>
          <h1 className="font-display t-5xl font-bold leading-[1.45]">{L(lang, 'مرحباً في NT Studio', 'Welcome to NT Studio')}</h1>
          <p className="mt-3 max-w-[36ch] t-lg text-mute">{L(lang, 'وكيل ذكي يعمل بصلاحيات كاملة على جهازك. تصف له ما تريد، فيبني المشروع ويشغّله ويفحصه أو يتحكم بسطح المكتب مباشرة.', 'An AI agent with full access to your machine. Describe what you want and it builds, runs, and inspects the project or controls the desktop directly.')}</p>
          <p className="mt-6 t-md text-faint">{L(lang, 'الخطوة الأولى: أضف مزود النموذج الذي سيفكّر ويقرّر. يمكنك إضافة أكثر من مزود لاحقاً.', 'First step: add the model provider that will think and decide. You can add more providers later.')}</p>
        </div>
        <div className="card p-6">
          <ProviderForm onDone={onSaved} />
        </div>
      </div>
    </div>
  )
}

function AppContent() {
  const ready = useStore((s) => s.ready)
  const providers = useStore((s) => s.providers)
  const overlay = useStore((s) => s.overlay)
  const toast = useStore((s) => s.toast)
  const chatW = useStore((s) => s.chatW)
  const mode = useStore((s) => s.mode)
  const { lang } = useLang()
  const [palette, setPalette] = useState(false)
  const [layout, setLayout] = useState<WorkspaceLayout>('split')
  const [railOpen, setRailOpen] = useState(false)
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 720px)').matches)
  const workspace = useRef<HTMLDivElement>(null)
  const drag = useRef(false)
  const wRef = useRef(chatW)

  useEffect(() => useStore.getState().bind(), [])
  useEffect(() => { void useStore.getState().bootstrap().catch(() => {}) }, [])

  useEffect(
    () =>
      window.nt.on<ApprovalRequest>('permission:request', (req) => {
        void (async () => {
          const freshEn = isEnglish()
          const command = req.tool === 'run_command' ? req.target : ''
          const ok = req.integration
            ? await requestIntegrationApproval(req)
            : await confirmAction({
                title: `${freshEn ? 'Approval required' : 'موافقة مطلوبة'}: ${toolMeta(req.tool, {}, freshEn ? 'en' : 'ar').label}`,
                message: `${req.reason}${!command && req.target ? `\n${freshEn ? 'Target' : 'الهدف'}: ${req.target}` : ''}`,
                code: command || undefined,
                codeLabel: freshEn ? 'Command' : 'الأمر',
                confirmLabel: freshEn ? 'Execute' : 'تنفيذ',
                tone: req.danger ? 'coral' : 'brass'
              })
          await window.nt.permission.answer(req.requestId, ok)
        })()
      }),
    []
  )

  useEffect(() => {
    const query = window.matchMedia('(max-width: 720px)')
    const update = () => setCompact(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    const v = Number(localStorage.getItem('nt.chatW'))
    if (v) useStore.getState().setChatWidth(clampW(v))
  }, [])
  useEffect(() => { wRef.current = chatW }, [chatW])

  const moveDrag = useCallback((clientX: number) => {
    if (!drag.current) return
    const rect = workspace.current?.getBoundingClientRect()
    const w =
      document.documentElement.dir === 'ltr'
        ? clampW(clientX - (rect?.left ?? 0))
        : clampW((rect?.right ?? window.innerWidth) - clientX)
    wRef.current = w
    useStore.getState().setChatWidth(w)
  }, [])

  const endDrag = useCallback(() => {
    if (!drag.current) return
    drag.current = false
    document.body.style.cursor = ''
    localStorage.setItem('nt.chatW', String(wRef.current))
    void window.nt.preview.setSuppressed(false)
  }, [])

  const startDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    drag.current = true
    document.body.style.cursor = 'col-resize'
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch {}
    void window.nt.preview.setSuppressed(true)
  }

  useEffect(() => {
    const mv = (e: PointerEvent) => moveDrag(e.clientX)
    window.addEventListener('pointermove', mv)
    window.addEventListener('pointerup', endDrag)
    window.addEventListener('pointercancel', endDrag)
    window.addEventListener('blur', endDrag)
    return () => {
      window.removeEventListener('pointermove', mv)
      window.removeEventListener('pointerup', endDrag)
      window.removeEventListener('pointercancel', endDrag)
      window.removeEventListener('blur', endDrag)
    }
  }, [moveDrag, endDrag])

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const el = e.target instanceof HTMLElement ? e.target : null
      const editable = !!el?.closest('input, textarea, select, [contenteditable="true"]')
      if (e.key === 'Escape') { setPalette(false); return }
      if (e.repeat || editable) return
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K' || e.key === 'p' || e.key === 'P')) {
        e.preventDefault()
        setPalette(true)
      }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  const setWidth = (v: number) => {
    const w = clampW(v)
    useStore.getState().setChatWidth(w)
    localStorage.setItem('nt.chatW', String(w))
  }

  if (!ready) return <BootGate />
  const switchMode = (m: typeof mode) => {
    if (m === 'agent' && layout === 'chat') setLayout('split')
    void useStore.getState().setMode(m).catch(() => {})
  }
  return (
    <div className="studio-app">
      <TopBar layout={layout} onLayout={setLayout} mode={mode} onMode={switchMode} />
      {providers.length === 0 ? (
        <FirstRun onSaved={() => useStore.getState().openSettingsTab('providers')} />
      ) : (
        <main className="studio-main">
          {railOpen && <WorkspaceRail onLayout={setLayout} />}
          <div ref={workspace} className="workspace-panels" data-layout={layout}>
            <div style={{ width: chatW }} className="chat-column" hidden={layout === 'stage'}><Chat railOpen={railOpen} onRail={() => setRailOpen((v) => !v)} /></div>
            <div
              hidden={layout !== 'split' || compact}
              role="separator"
              aria-orientation="vertical"
              aria-label={L(lang, 'تغيير عرض لوحة المحادثة', 'Resize chat panel')}
              aria-valuenow={chatW}
              aria-valuemin={W_MIN}
              aria-valuemax={W_MAX}
              tabIndex={0}
              draggable={false}
              onPointerDown={startDrag}
              onPointerMove={(e) => moveDrag(e.clientX)}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onLostPointerCapture={endDrag}
              onKeyDown={(e) => {
                const sign = document.documentElement.dir === 'ltr' ? -1 : 1
                if (e.key === 'ArrowLeft') { e.preventDefault(); setWidth(chatW + sign * W_STEP) }
                else if (e.key === 'ArrowRight') { e.preventDefault(); setWidth(chatW - sign * W_STEP) }
                else if (e.key === 'Home') { e.preventDefault(); setWidth(W_MIN) }
                else if (e.key === 'End') { e.preventDefault(); setWidth(W_MAX) }
              }}
              className="workspace-divider"
            />
            <div className="stage-column" hidden={layout === 'chat' || (compact && layout === 'split')}><Stage active={layout !== 'chat' && !(compact && layout === 'split')} /></div>
          </div>
        </main>
      )}
      {overlay === 'projects' && <ProjectsDrawer />}
      {overlay === 'settings' && <SettingsModal />}
      {overlay === 'integrations' && <IntegrationsHub />}
      <ConfirmDialogHost />
      <IntegrationApprovalHost />
      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[60] flex justify-center px-4">
          <div role={toast.level === 'error' ? 'alert' : 'status'} data-level={toast.level} className="toast rise pointer-events-auto">
            {toast.text}
          </div>
        </div>
      )}
      {palette && <CommandPalette onClose={() => setPalette(false)} onNavigate={() => setLayout('stage')} />}
    </div>
  )
}

export default function App() {
  return (
    <ThemeProvider>
      <LangProvider>
        <AccountGate><AppContent /></AccountGate>
      </LangProvider>
    </ThemeProvider>
  )
}
