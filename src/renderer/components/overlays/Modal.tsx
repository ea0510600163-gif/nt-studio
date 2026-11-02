import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { useLang } from '@/lib/i18n'
import { useOverlayHold } from '@/lib/overlay'
import { isConfirmOpen, trapDialogFocus } from '@/components/ConfirmDialog'

const MODAL_WIDTH = {
  sm: 'max-w-[540px]',
  md: 'max-w-[840px]',
  lg: 'max-w-[1180px]'
} as const

type ModalSize = keyof typeof MODAL_WIDTH

export default function Modal({ title, onClose, children, size = 'sm', bare }: { title: string; onClose: () => void; children: ReactNode; size?: ModalSize; bare?: boolean }) {
  const titleId = useId()
  const panel = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  const { lang } = useLang()
  useOverlayHold()
  useEffect(() => { closeRef.current = onClose }, [onClose])

  useEffect(() => {
    const restore = document.activeElement as HTMLElement | null
    const el = panel.current
    el?.focus({ preventScroll: true })
    const k = (e: KeyboardEvent) => {
      if (isConfirmOpen()) return
      if (e.key === 'Escape') {
        e.preventDefault()
        closeRef.current()
        return
      }
      if (e.key === 'Tab') trapDialogFocus(el, e)
    }
    window.addEventListener('keydown', k)
    return () => {
      window.removeEventListener('keydown', k)
      if (restore && document.contains(restore)) restore.focus({ preventScroll: true })
    }
  }, [])

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-6 backdrop-blur-md" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`pop rise r-5 flex w-full flex-col overflow-hidden ${MODAL_WIDTH[size]} ${bare ? '' : 'max-h-[90vh]'}`}
      >
        {bare ? (
          <>
            <h2 id={titleId} className="sr-only">{title}</h2>
            {children}
          </>
        ) : (
          <>
            <header className="flex items-center justify-between gap-3 border-b border-hair px-5 py-3.5">
              <h2 id={titleId} className="font-display t-xl font-bold tracking-wide">{title}</h2>
              <button className="icon-btn" onClick={onClose} aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}><X size={16} /></button>
            </header>
            <div className="overflow-auto p-5 [scrollbar-gutter:stable]">{children}</div>
          </>
        )}
      </div>
    </div>
  )
}
