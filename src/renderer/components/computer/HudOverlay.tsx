import { useEffect, useState } from 'react'
import { Bot, GripHorizontal, Hand, Maximize2, Pause, Play, ShieldAlert, Square } from 'lucide-react'
import type { HudPayload } from '@shared/types'
import { statusMeta } from '@/lib/computerUi'
import { L } from '@/lib/lang'

export default function HudOverlay() {
  const [payload, setPayload] = useState<HudPayload | null>(null)

  useEffect(() => {
    let active = true
    const apply = (value: HudPayload | null) => {
      if (!active || !value) return
      document.documentElement.lang = value.lang
      document.documentElement.dir = value.lang === 'ar' ? 'rtl' : 'ltr'
      setPayload(value)
    }
    const off = window.nt.on<HudPayload>('computer:hud', apply)
    void window.nt.hud.payload().then(apply).catch(console.error)
    return () => {
      active = false
      off()
    }
  }, [])

  if (!payload) return null
  const { status, thought, stuck, lang, expanded } = payload
  const t = (ar: string, en: string) => L(lang, ar, en)
  const statusLabel = statusMeta(status, lang).label
  const paused = status === 'paused'
  const takeover = status === 'takeover'
  const toggleLabel = expanded ? t('طيّ أدوات التحكم', 'Collapse controls') : t('فتح أدوات التحكم', 'Open controls')
  const controls = [
    { action: paused ? 'resume' : 'pause', icon: paused ? Play : Pause, label: paused ? t('استئناف', 'Resume') : t('إيقاف مؤقت', 'Pause'), disabled: takeover },
    { action: takeover ? 'return' : 'takeover', icon: takeover ? Bot : Hand, label: takeover ? t('إعادة التحكم للوكيل', 'Return control to agent') : t('استلام التحكم', 'Take over') },
    { action: 'restore_studio', icon: Maximize2, label: t('استعادة الاستوديو', 'Restore Studio') },
    { action: 'stop', icon: Square, label: t('إيقاف', 'Stop') }
  ] as const

  return (
    <main className="desktop-pet" data-status={status}>
      {expanded && (
        <section className="pet-menu" id="pet-controls" aria-label={t('أدوات التحكم', 'Desktop controls')}>
          <header className="pet-menu-header drag">
            <span className="pet-status">{statusLabel}</span>
            {stuck && <span title={t('الوكيل يكرّر الإجراء', 'The agent is repeating an action')}><ShieldAlert size={14} /></span>}
            <GripHorizontal className="pet-grip" size={16} aria-hidden="true" />
          </header>
          {thought && <p className="pet-thought" dir="auto" title={thought}>{thought}</p>}
          <div className="pet-actions">
            {controls.map(({ action, icon: Icon, label, ...options }) => (
              <button
                key={action}
                type="button"
                className="icon-btn"
                data-action={action}
                title={label}
                aria-label={label}
                disabled={'disabled' in options && options.disabled}
                onClick={() => void window.nt.hud.control(action).catch(console.error)}
              >
                <Icon size={16} aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      )}
      <button
        className="pet-toggle"
        type="button"
        title={statusLabel + ' · ' + toggleLabel}
        aria-label={statusLabel + ' · ' + toggleLabel}
        aria-expanded={expanded}
        aria-controls={expanded ? 'pet-controls' : undefined}
        onClick={() => void window.nt.hud.setExpanded(!expanded).catch(console.error)}
      >
        <span className="pet-aura" aria-hidden="true" />
        <span className="pet-floor" aria-hidden="true" />
        <span className="pet-robot" aria-hidden="true">
          <span className="pet-head">
            <span className="pet-antenna" />
            <span className="pet-ear pet-ear-left" />
            <span className="pet-ear pet-ear-right" />
            <span className="pet-shell" />
            <span className="pet-visor">
              <span className="pet-eyes"><i /><i /></span>
              <span className="pet-smile" />
            </span>
          </span>
          <span className="pet-torso"><i /></span>
          <span className="pet-arm pet-arm-left" />
          <span className="pet-arm pet-arm-right" />
          <span className="pet-foot pet-foot-left" />
          <span className="pet-foot pet-foot-right" />
        </span>
      </button>
    </main>
  )
}
