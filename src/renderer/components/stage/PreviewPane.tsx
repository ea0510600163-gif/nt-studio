import { CircleCheck, ExternalLink, LoaderCircle, Monitor, RefreshCw, Smartphone, Tablet, TriangleAlert, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { DeviceKind } from '@shared/types'
import { useStore } from '@/lib/store'
import { useLang } from '@/lib/i18n'
import { useOverlayOpen } from '@/lib/overlay'
import AgentConsole from '@/components/computer/AgentConsole'

type PreviewSequenceWindow = Window & { __ntPreviewBoundsSequence?: number }

function nextPreviewBoundsSequence(): number {
  const target = window as PreviewSequenceWindow
  target.__ntPreviewBoundsSequence = (target.__ntPreviewBoundsSequence ?? 0) + 1
  return target.__ntPreviewBoundsSequence
}

function compactUrl(raw: string): string {
  if (!raw) return ''
  try {
    const u = new URL(raw)
    return u.pathname === '/' ? u.host : `${u.host}${u.pathname}`
  } catch {
    return raw
  }
}

function ClosePreviewButton() {
  const { lang } = useLang()
  const preview = useStore((s) => s.preview)
  const closePreview = useStore((s) => s.closePreview)
  if (!preview.open) return null
  return (
    <button
      className="icon-btn no-drag shrink-0"
      onClick={() => void closePreview()}
      aria-label={lang === 'ar' ? 'إغلاق المعاينة' : 'Close preview'}
      title={lang === 'ar' ? 'إغلاق المعاينة' : 'Close preview'}
    >
      <X size={16} />
    </button>
  )
}

export function PreviewToolbar() {
  const { lang } = useLang()
  const preview = useStore((s) => s.preview)
  const sessionId = useStore((s) => s.sessionId)
  const [devOpen, setDevOpen] = useState(false)
  const devWrap = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!devOpen) return
    const onDown = (e: PointerEvent) => { if (!devWrap.current?.contains(e.target as Node)) setDevOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDevOpen(false) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey) }
  }, [devOpen])

  const dev: { id: DeviceKind; icon: typeof Monitor; label: string }[] = [
    { id: 'mobile', icon: Smartphone, label: lang === 'ar' ? 'جوال' : 'Mobile' },
    { id: 'tablet', icon: Tablet, label: lang === 'ar' ? 'تابلت' : 'Tablet' },
    { id: 'desktop', icon: Monitor, label: lang === 'ar' ? 'ديسكتوب' : 'Desktop' }
  ]

  const onDevice = (d: DeviceKind) => {
    void window.nt.preview.setDevice(d)
  }

  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5">
      <div ref={devWrap} className="relative flex shrink-0 items-center gap-1.5">
        <div className="flex items-center gap-1.5 @max-[560px]:hidden">
          {dev.map((d) => (
            <button key={d.id} className="icon-btn" data-active={preview.device === d.id} title={d.label} aria-label={d.label} onClick={() => onDevice(d.id)}>
              <d.icon size={16} />
            </button>
          ))}
        </div>
        <span className="@min-[561px]:hidden">
          <button className="icon-btn" aria-haspopup="menu" aria-expanded={devOpen} aria-label={lang === 'ar' ? 'نوع الجهاز' : 'Device type'} title={lang === 'ar' ? 'نوع الجهاز' : 'Device type'} onClick={() => setDevOpen((o) => !o)}>
            <Monitor size={16} />
          </button>
        </span>
        {devOpen && (
          <div role="menu" aria-label={lang === 'ar' ? 'نوع الجهاز' : 'Device type'} className="pop absolute start-0 top-full z-30 mt-1 min-w-[9rem] p-1">
            {dev.map((d) => (
              <button key={d.id} role="menuitemradio" aria-checked={preview.device === d.id} className="row-hover flex w-full items-center gap-2 px-2 py-1.5 text-start t-sm" onClick={() => { onDevice(d.id); setDevOpen(false) }}>
                <d.icon size={14} className="shrink-0" />
                <span className="min-w-0 flex-1">{d.label}</span>
                {preview.device === d.id && <CircleCheck size={13} className="shrink-0 text-brass-hi" />}
              </button>
            ))}
          </div>
        )}
      </div>
      <button className="icon-btn shrink-0" title={lang === 'ar' ? 'إعادة التحميل' : 'Reload'} aria-label={lang === 'ar' ? 'إعادة التحميل' : 'Reload'} disabled={!preview.open} onClick={() => void window.nt.preview.reload()}>
        <RefreshCw size={15} className={preview.loading ? 'spin' : ''} />
      </button>
      <div className="mono mx-1 flex h-[26px] min-w-0 flex-1 items-center gap-2 rounded-lg border border-hair bg-surface px-3 t-xs text-mute @max-[560px]:px-2">
        {preview.loading && <LoaderCircle size={12} className="spin shrink-0 text-brass" />}
        <span className="truncate @max-[560px]:hidden">{preview.url}</span>
        <span className="truncate @min-[561px]:hidden">{compactUrl(preview.url) || preview.title}</span>
      </div>
      {preview.errors > 0 && (
        <span className="badge shrink-0" data-tone="coral" title={lang === 'ar' ? 'أخطاء Console/شبكة في الصفحة' : 'Console/network errors on the page'} role="img" aria-label={lang === 'ar' ? `${preview.errors} أخطاء في الصفحة` : `${preview.errors} errors on the page`}>
          <TriangleAlert size={12} />
          <span className="num">{preview.errors}</span>
        </span>
      )}
      {preview.ownerSessionId != null && preview.ownerSessionId !== sessionId && (
        <span className="badge shrink-0" data-tone="sky">{lang === 'ar' ? 'مملوكة لجلسة أخرى' : 'Owned by another session'}</span>
      )}
      <button className="icon-btn shrink-0" title={lang === 'ar' ? 'فتح في المتصفح' : 'Open in browser'} aria-label={lang === 'ar' ? 'فتح في المتصفح' : 'Open in browser'} disabled={!preview.open} onClick={() => void (async () => { const reason = await window.nt.preview.external(); if (reason) useStore.getState().notify(reason, 'warn') })()}><ExternalLink size={15} /></button>
      <ClosePreviewButton />
    </div>
  )
}

export default function PreviewPane({ active }: { active: boolean }) {
  const { lang } = useLang()
  const host = useRef<HTMLDivElement>(null)
  const preview = useStore((s) => s.preview)
  const tab = useStore((s) => s.tab)
  const mode = useStore((s) => s.mode)
  const overlayOpen = useOverlayOpen()
  const webVisible = active && tab === 'preview' && !overlayOpen && mode !== 'agent'

  const sync = useCallback(() => {
    const el = host.current
    if (!el) return
    const r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) return
    void window.nt.preview.setBounds({ x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height), seq: nextPreviewBoundsSequence(), boundsEpoch: useStore.getState().preview.boundsEpoch })
  }, [])

  useEffect(() => {
    sync()
    const ro = new ResizeObserver(sync)
    if (host.current) ro.observe(host.current)
    window.addEventListener('resize', sync)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', sync)
    }
  }, [sync])
  useEffect(() => { void window.nt.preview.setSuppressed(!webVisible); if (webVisible) sync() }, [webVisible, sync])
  useEffect(() => { sync() }, [preview.boundsEpoch, sync])

  if (mode === 'agent') {
    return <AgentConsole />
  }
  return (
    <div ref={host} className={`relative h-full ${preview.open ? 'bg-bg' : 'grid-bg'}`}>
      {!preview.open && <span className="stage-empty-label">{lang === 'ar' ? 'المعاينة' : 'Preview'}</span>}
    </div>
  )
}
