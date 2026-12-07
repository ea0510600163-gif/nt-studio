import { ShieldAlert, X } from 'lucide-react'
import { useEffect, useId, useRef, useSyncExternalStore } from 'react'
import type { ApprovalRequest } from '@shared/types'
import { PLATFORMS } from '@shared/integrations'
import { L, useLang } from '@/lib/i18n'
import { useOverlayHold } from '@/lib/overlay'
import { trapDialogFocus } from '@/components/ConfirmDialog'
import { PlatformIcon, platformAccent } from '@/lib/platforms'

interface Entry {
  req: ApprovalRequest
  resolve: (v: boolean) => void
}

const pending: Entry[] = []
const listeners = new Set<() => void>()

const emit = () => { for (const l of listeners) l() }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const snapshot = (): Entry | null => pending[0] ?? null

function answer(v: boolean) {
  const entry = pending.shift()
  if (!entry) return
  emit()
  entry.resolve(v)
}

export function requestIntegrationApproval(req: ApprovalRequest): Promise<boolean> {
  return new Promise((resolve) => {
    pending.push({ req, resolve })
    emit()
  })
}

export function IntegrationApprovalHost() {
  const entry = useSyncExternalStore(subscribe, snapshot, snapshot)
  if (!entry) return null
  return <ApprovalCard key={entry.req.requestId} entry={entry} />
}

function ApprovalCard({ entry }: { entry: Entry }) {
  const { lang } = useLang()
  const titleId = useId()
  const descId = useId()
  const panel = useRef<HTMLDivElement>(null)
  const rejectRef = useRef<HTMLButtonElement>(null)
  useOverlayHold()
  const approval = entry.req.integration

  useEffect(() => {
    const restore = document.activeElement as HTMLElement | null
    rejectRef.current?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        answer(false)
      } else if (e.key === 'Tab') trapDialogFocus(panel.current, e)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (restore && document.contains(restore)) restore.focus({ preventScroll: true })
    }
  }, [])

  if (!approval) return null
  const platform = PLATFORMS[approval.platform]
  const accent = platformAccent(approval.platform)

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/55 p-6 backdrop-blur-md" onMouseDown={(e) => e.target === e.currentTarget && answer(false)}>
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descId} tabIndex={-1} className="pop rise int-approval r-5 w-full max-w-[520px]">
        <header className="int-approval-head">
          <span className="int-icon" style={{ color: accent }}>
            <PlatformIcon id={approval.platform} size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="int-approval-platform">{platform.name[lang]}</p>
            <h2 id={titleId} className="int-approval-title">{approval.title[lang]}</h2>
          </div>
          <button className="icon-btn -me-1 -mt-1 shrink-0" onClick={() => answer(false)} aria-label={L(lang, 'رفض', 'Reject')}><X size={16} /></button>
        </header>

        <div className="int-approval-body">
          <p id={descId} className="int-approval-summary">{approval.summary[lang]}</p>
          {approval.details.length > 0 && (
            <dl className="int-kv">
              {approval.details.map((d, i) => (
                <div key={`${d.label.en}-${i}`} className="int-kv-row">
                  <dt>{d.label[lang]}</dt>
                  <dd dir="auto">{d.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {approval.destructive && (
            <p className="int-approval-warn">
              <ShieldAlert size={14} />
              <span>{L(lang, 'هذه العملية تغيّر البيانات على المنصة ولا يمكن التراجع عنها من داخل التطبيق.', 'This operation changes data on the platform and cannot be undone from inside the app.')}</span>
            </p>
          )}
        </div>

        <footer className="int-approval-foot">
          <button ref={rejectRef} className="btn btn-ghost" onClick={() => answer(false)}>{L(lang, 'رفض', 'Reject')}</button>
          <button className="btn btn-brass" onClick={() => answer(true)}>{L(lang, 'موافقة وتنفيذ', 'Approve and run')}</button>
        </footer>
      </div>
    </div>
  )
}
