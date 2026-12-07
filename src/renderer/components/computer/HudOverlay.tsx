import { useEffect, useRef, useState } from 'react'
import { Bot, GripHorizontal, Hand, Maximize2, Pause, Play, ShieldAlert, Square } from 'lucide-react'
import type { ComputerAgentStatus, HudPayload } from '@shared/types'
import { statusMeta } from '@/lib/computerUi'
import { L } from '@/lib/lang'

const STATUS_VOICE: Record<ComputerAgentStatus, { ar: string; en: string }> = {
  idle: { ar: 'جاهز', en: 'Ready' },
  thinking: { ar: 'أفكر…', en: 'Thinking…' },
  acting: { ar: 'أنفّذ الآن…', en: 'Acting…' },
  waiting: { ar: 'بانتظار تأكيدك…', en: 'Waiting for you…' },
  paused: { ar: 'متوقف مؤقتاً', en: 'Paused' },
  takeover: { ar: 'الجهاز بين يديك', en: 'You have control' },
  done: { ar: 'تمّت المهمة', en: 'Task done' },
  error: { ar: 'حدث خطأ', en: 'Something went wrong' }
}

const INTERACTIVE = '.pet-toggle, .pet-menu'

export default function HudOverlay() {
  const [payload, setPayload] = useState<HudPayload | null>(null)
  const interactive = useRef(false)

  useEffect(() => {
    let active = true
    const apply = (value: HudPayload | null) => {
      if (!active || !value) return
      document.documentElement.lang = value.lang
      document.documentElement.dir = value.lang === 'ar' ? 'rtl' : 'ltr'
      setPayload(value)
    }
    const off = window.nt.on<HudPayload>('computer:hud', apply)
    void window.nt.hud.payload().then(apply).catch(() => {})
    return () => {
      active = false
      off()
    }
  }, [])

  useEffect(() => {
    const setInteractive = (value: boolean) => {
      if (interactive.current === value) return
      interactive.current = value
      void window.nt.hud.setInteractive(value).catch(() => {})
    }
    const onMove = (event: MouseEvent) => {
      const target = document.elementFromPoint(event.clientX, event.clientY)
      setInteractive(!!target?.closest(INTERACTIVE))
    }
    const onLeave = () => setInteractive(false)
    window.addEventListener('mousemove', onMove)
    document.addEventListener('mouseleave', onLeave)
    return () => {
      window.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseleave', onLeave)
      setInteractive(false)
    }
  }, [])

  const status = payload?.status ?? 'idle'
  const lang = payload?.lang ?? 'ar'
  const thought = payload?.thought ?? ''
  const expanded = payload?.expanded ?? false
  const voice = STATUS_VOICE[status]
  const speechText = thought || L(lang, voice.ar, voice.en)
  const speaking = !expanded && (!!thought || status !== 'idle')

  useEffect(() => {
    void window.nt.hud.setSpeech(speaking).catch(() => {})
  }, [speaking])

  if (!payload) return null
  const { stuck } = payload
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
    <main className="desktop-pet" data-status={status} data-speaking={speaking}>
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
                onClick={() => void window.nt.hud.control(action).catch(() => {})}
              >
                <Icon size={16} aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      )}
      {speaking && (
        <aside className="pet-speech" key={speechText} aria-live="polite">
          <span className="pet-speech-aura" aria-hidden="true" />
          <p className="pet-speech-text" dir="auto">{speechText}</p>
          {status === 'thinking' && (
            <span className="pet-dots" aria-hidden="true"><i /><i /><i /></span>
          )}
        </aside>
      )}
      <button
        className="pet-toggle"
        type="button"
        title={statusLabel + ' · ' + toggleLabel}
        aria-label={statusLabel + ' · ' + toggleLabel}
        aria-expanded={expanded}
        aria-controls={expanded ? 'pet-controls' : undefined}
        onClick={() => void window.nt.hud.setExpanded(!expanded).catch(() => {})}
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
