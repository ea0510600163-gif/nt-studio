import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { Bot, ChevronDown, ChevronUp, EyeOff, Hand, Maximize2, Pause, Play, Power, Send, Settings, Square } from 'lucide-react'
import type { HudMotion, HudPayload } from '@shared/types'
import { robotContact } from '@shared/robotContact'
import { statusMeta } from '@/lib/computerUi'
import { L } from '@/lib/lang'
import { ROBOT_DIRECTIONAL, ROBOT_POSE_IMAGES, robotPose } from '@/lib/robotPoses'
import { toolMeta } from '@/lib/toolMeta'

const hud = window.nt.hud
const LIMIT = 96

function chime(question: boolean) {
  const audio = new AudioContext()
  const notes = question ? [622, 830] : [523, 659, 784]
  notes.forEach((hz, i) => {
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    const at = audio.currentTime + i * 0.105
    osc.frequency.value = hz
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.055, at + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.22)
    osc.connect(gain).connect(audio.destination)
    osc.start(at)
    osc.stop(at + 0.23)
    if (i === notes.length - 1) osc.onended = () => { void audio.close() }
  })
}

function Speech({ text, askId, lang }: { text: string; askId: string; lang: HudPayload['lang'] }) {
  const [revealed, setRevealed] = useState(0)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const cursor = useRef(0)
  const previous = useRef('')
  const target = open ? text.length : Math.min(LIMIT, text.length)
  useEffect(() => {
    if (!text.startsWith(previous.current)) cursor.current = 0
    previous.current = text
    const advance = () => {
      cursor.current = Math.min(target, cursor.current + Math.max(3, Math.ceil((target - cursor.current) / 8)))
      setRevealed(cursor.current)
    }
    advance()
    if (cursor.current >= target) return
    const timer = window.setInterval(() => {
      advance()
      if (cursor.current >= target) window.clearInterval(timer)
    }, 30)
    return () => window.clearInterval(timer)
  }, [text, target])

  const answer = async (event: FormEvent) => {
    event.preventDefault()
    if (sending || !draft.trim()) return
    setSending(true)
    setError('')
    try {
      await hud.answer(askId, draft.trim())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setSending(false)
    }
  }
  const t = (ar: string, en: string) => L(lang, ar, en)
  return <>
    <div className="pet-message">
      <p dir="auto" data-open={open}>{text.slice(0, revealed)}{!open && revealed === LIMIT && text.length > LIMIT ? '…' : ''}</p>
      {text.length > LIMIT && <button className="pet-expand" aria-expanded={open}
        aria-label={open ? t('طي الرد', 'Collapse reply') : t('عرض الرد كاملاً', 'Read full reply')}
        onClick={() => setOpen(!open)}>{open ? <ChevronUp /> : <ChevronDown />}</button>}
    </div>
    {askId && <form className="pet-reply" onSubmit={answer}>
      <input dir="auto" autoFocus value={draft} onChange={e => setDraft(e.target.value)}
        aria-label={t('إجابتك', 'Your answer')} placeholder={t('اكتب إجابتك…', 'Type your answer…')} />
      <button className="pet-send" disabled={sending || !draft.trim()} aria-label={t('إرسال', 'Send')}><Send /></button>
    </form>}
    {error && <p role="alert">{error}</p>}
  </>
}

function applyMotion(motion: HudMotion) {
  const root = document.documentElement
  root.dataset.panelBelow = String(motion.panelBelow)
  root.style.setProperty('--pet-center', motion.centerX + 'px')
  root.style.setProperty('--pet-lean', motion.lean + 'deg')
  root.style.setProperty('--pet-speed', String(motion.speed))
  root.style.setProperty('--pet-look-x', String(motion.look.x))
  root.style.setProperty('--pet-face', String(motion.face ?? (motion.look.x < 0 ? -1 : 1)))
}

export default function HudOverlay() {
  const [payload, setPayload] = useState<HudPayload | null>(null)
  const [touch, setTouch] = useState<{ id: string; verified?: boolean } | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const lastSignal = useRef('')
  useEffect(() => {
    let live = true
    let received = false
    const apply = (value: HudPayload) => {
      applyMotion(value)
      document.documentElement.lang = value.lang
      document.documentElement.dir = value.lang === 'ar' ? 'rtl' : 'ltr'
      setPayload(value)
    }
    const applyTouchMotion = (value: HudMotion) => {
      applyMotion(value)
      if (value.touchId) setTouch({ id: value.touchId, verified: value.touchVerified })
    }
    const off = window.nt.on<HudPayload>('computer:hud', value => { received = true; apply(value) })
    const offMotion = window.nt.on<HudMotion>('computer:hudMotion', applyTouchMotion)
    void hud.payload().then(value => { if (live && !received && value) apply(value) })
    return () => { live = false; off(); offMotion() }
  }, [])
  const ready = !!payload
  useLayoutEffect(() => {
    const element = panel.current
    if (!element) return
    let lastH = -1
    const resize = () => {
      const h = element.offsetHeight
      if (h === lastH) return
      lastH = h
      void hud.setPanelHeight(h)
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ready])
  useEffect(() => {
    let hovered = false
    const hit = (next: boolean) => {
      if (next === hovered) return
      hovered = next
      void hud.setInteractive(next)
    }
    let raf = 0
    let pending: { x: number; y: number } | null = null
    const move = (e: MouseEvent) => {
      pending = { x: e.clientX, y: e.clientY }
      if (raf) return
      raf = window.requestAnimationFrame(() => {
        raf = 0
        if (!pending) return
        hit(dragging.current || !!document.elementFromPoint(pending.x, pending.y)?.closest('button, .pet-glass'))
      })
    }
    const leave = () => { if (!dragging.current) hit(false) }
    const release = () => {
      if (dragging.current) { dragging.current = false; void hud.dragEnd() }
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('blur', release)
    document.addEventListener('mouseleave', leave)
    return () => {
      if (raf) window.cancelAnimationFrame(raf)
      window.removeEventListener('mousemove', move)
      window.removeEventListener('blur', release)
      document.removeEventListener('mouseleave', leave)
      release()
      hit(false)
    }
  }, [])
  const signal = payload?.askId || (payload?.status === 'done' ? 'done-' + payload.turn : '')
  useEffect(() => {
    if (signal && lastSignal.current !== signal) chime(!!payload?.askId)
    lastSignal.current = signal
  }, [signal, payload?.askId])
  useEffect(() => {
    if (!touch) return
    const timer = window.setTimeout(() => setTouch(null), 550)
    return () => window.clearTimeout(timer)
  }, [touch])

  if (!payload) return null
  const { lang, status, action, expanded, askId } = payload
  const t = (ar: string, en: string) => L(lang, ar, en)
  const meta = payload.tool ? toolMeta(payload.tool, {}, lang) : null
  const desktopTool = ['computer', 'progress'].includes(payload.tool) || !payload.tool
  const pose = payload.enter ? 'hero' : robotPose({
    status, actionKind: desktopTool ? action?.kind : payload.tool, actionPose: desktopTool ? action?.pose : undefined, toolCat: meta?.cat
  })
  const statusLabel = statusMeta(status, lang).label
  const contact = robotContact(pose)
  const text = payload.message || (meta && !desktopTool ? meta.label : payload.activity || payload.thought || statusLabel)
  const paused = status === 'paused'
  const takeover = status === 'takeover'
  const controls = [
    { action: paused ? 'resume' : 'pause', icon: paused ? Play : Pause, label: paused ? t('استئناف', 'Resume') : t('إيقاف مؤقت', 'Pause'), disabled: !payload.desktopActive || takeover },
    { action: takeover ? 'return' : 'takeover', icon: takeover ? Bot : Hand, label: takeover ? t('إعادة التحكم', 'Return control') : t('استلام التحكم', 'Take over'), disabled: !payload.desktopActive },
    { action: 'restore_studio', icon: Maximize2, label: t('فتح الاستوديو', 'Open Studio'), disabled: false },
    { action: 'stop', icon: Square, label: t('إيقاف', 'Stop'), disabled: !payload.desktopActive }
  ] as const
  const release = () => {
    if (!dragging.current) return
    dragging.current = false
    void hud.dragEnd()
  }
  return <main className="desktop-pet" data-status={status} data-enter={payload.enter || undefined} data-pose={pose}>
    <div ref={panel} className="pet-panel">
      {expanded && <nav className="pet-glass pet-menu" aria-label={t('أدوات الروبوت', 'Robot controls')}>
        {controls.map(({ action: command, icon: Icon, label, disabled }) =>
          <button key={command} disabled={disabled} title={label} aria-label={label}
            data-action={command} onClick={() => void hud.control(command)}><Icon /></button>)}
        <button className="pet-hide" title={t('إخفاء لدقيقة', 'Hide for a minute')} aria-label={t('إخفاء لدقيقة', 'Hide for a minute')} onClick={() => void hud.hide()}><EyeOff /></button>
        <button title={t('إنهاء التطبيق', 'Quit application')} aria-label={t('إنهاء التطبيق', 'Quit application')} onClick={() => void hud.quit()}><Power /></button>
      </nav>}
      {(askId || payload.message || status !== 'idle') && <aside hidden={expanded} className="pet-glass pet-speech" aria-label={statusLabel}>
        <div className="pet-tech" aria-hidden="true">
          <span className="pet-live" data-on={status === 'acting' || status === 'thinking' || status === 'waiting' || undefined} />
          <span dir="ltr">{status.toUpperCase()}{payload.tool ? ` · ${payload.tool}` : ''}</span>
          {payload.windowTitle && <span className="pet-tech-win" dir="auto">«{payload.windowTitle.slice(0, 36)}»</span>}
        </div>
        <Speech key={askId || payload.turn} text={text} askId={askId} lang={lang} />
        {action?.usesSystemCursor && <span className="pet-syscursor">{t('يستخدم مؤشر النظام', 'Using system cursor')}</span>}
        {action && !action.usesSystemCursor && (action.method === 'uia-invoke' || action.method === 'uia-set-value') && (
          <span className="pet-syscursor">{t('تنفيذ مباشر دون مؤشر النظام', 'Direct — no system cursor')}</span>
        )}
      </aside>}
    </div>
    <div className="pet-body">
      <button className="pet-gear" aria-expanded={expanded} title={t('أدوات الروبوت', 'Robot controls')}
        aria-label={t('أدوات الروبوت', 'Robot controls')} onClick={() => void hud.setExpanded(!expanded)}><Settings /></button>
      <button className="pet-toggle" aria-label={t('اسحب الروبوت', 'Drag robot')} title={statusLabel}
        onPointerDown={e => {
          if (e.button !== 0) return
          dragging.current = true
          e.currentTarget.setPointerCapture(e.pointerId)
          void hud.dragStart(e.screenX, e.screenY)
        }}
        onPointerMove={e => { if (dragging.current) void hud.dragMove(e.screenX, e.screenY) }}
        onPointerUp={release} onLostPointerCapture={release} onPointerCancel={release}>
        <span className="pet-aura" />
        <span className="pet-reticle" />
        {action && <span key={action.id ?? `${action.kind}|${action.pose}`} className="pet-pulse" />}
        {touch && contact && (
          <span
            key={touch.id}
            className="pet-touch"
            style={{ '--tip-x': contact.x + 'px', '--tip-y': contact.y + 'px' } as CSSProperties}
            data-verified={touch.verified === false ? 'false' : touch.verified ? 'true' : undefined}
            onAnimationEnd={() => setTouch(null)}
          />
        )}
        {pose === 'camera' && <span key={`flash|${action?.kind}|${action?.pose}`} className="pet-flash" />}
        <span className="pet-underglow" />
        <span className="pet-sprite-wrap"><span className="pet-tilt">
          <img key={pose} className="pet-sprite" data-directional={ROBOT_DIRECTIONAL.has(pose)} draggable={false} alt="" src={ROBOT_POSE_IMAGES[pose]} />
        </span></span>
      </button>
    </div>
  </main>
}
