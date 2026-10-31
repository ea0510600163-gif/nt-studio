import { FitAddon } from '@xterm/addon-fit'
import { Terminal, type ITheme } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { CircleCheck, LoaderCircle, Square, TerminalSquare, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ProcInfo } from '@shared/types'
import { useStore } from '@/lib/store'
import { useLang } from '@/lib/i18n'
import { useTheme } from '@/lib/theme'

function readTermTheme(): ITheme {
  const cs = getComputedStyle(document.documentElement)
  const v = (cssVar: string): string => cs.getPropertyValue(cssVar).trim()
  return {
    background: v('--term-bg'),
    foreground: v('--term-fg'),
    cursor: v('--term-cursor'),
    selectionBackground: v('--term-selection'),
    black: v('--term-black'),
    red: v('--term-red'),
    green: v('--term-green'),
    yellow: v('--term-yellow'),
    blue: v('--term-blue'),
    magenta: v('--term-magenta'),
    cyan: v('--term-cyan'),
    white: v('--term-white')
  }
}

export default function TerminalPane({ onProcsChange }: { onProcsChange?: (runningCount: number) => void }) {
  const { lang } = useLang()
  const el = useRef<HTMLDivElement>(null)
  const term = useRef<Terminal | null>(null)
  const fit = useRef<FitAddon | null>(null)
  const [procs, setProcs] = useState<ProcInfo[]>([])
  const [cur, setCur] = useState('')
  const curRef = useRef('')
  curRef.current = cur
  const tab = useStore((s) => s.tab)
  const { effective } = useTheme()

  useEffect(() => {
    const t = new Terminal({
      fontFamily: 'JetBrains Mono, Consolas, monospace', fontSize: 12.5, cursorBlink: true, convertEol: false, scrollback: 5000,
      theme: readTermTheme()
    })
    const f = new FitAddon()
    t.loadAddon(f)
    t.open(el.current!)
    term.current = t
    fit.current = f
    t.onData((d) => curRef.current && void window.nt.term.input(curRef.current, d))
    const ro = new ResizeObserver(() => { try { f.fit() } catch {} })
    ro.observe(el.current!)
    const offData = window.nt.on<{ id: string; data: string }>('term:data', (m) => { if (m.id === curRef.current) t.write(m.data) })
    const applyList = (l: ProcInfo[]) => {
      setProcs(l)
      onProcsChange?.(l.filter((p) => p.running).length)
      if (!l.length) return
      const currentProc = l.find((p) => p.id === curRef.current)
      if (!currentProc || (!currentProc.running && l[l.length - 1].running)) {
        const latestRunning = [...l].reverse().find((p) => p.running)
        setCur((latestRunning ?? l[l.length - 1]).id)
      }
    }
    const offProcs = window.nt.on<ProcInfo[]>('term:procs', applyList)
    void window.nt.term.procs().then(applyList)
    return () => { ro.disconnect(); offData(); offProcs(); t.dispose() }
  }, [onProcsChange])

  useEffect(() => {
    const t = term.current
    if (!t) return
    t.options.theme = readTermTheme()
    t.refresh(0, t.rows - 1)
  }, [effective])

  useEffect(() => {
    const t = term.current
    if (!t || !cur) return
    t.reset()
    void window.nt.term.replay(cur).then((b) => t.write(b))
  }, [cur])
  useEffect(() => { if (tab === 'terminal') try { fit.current?.fit() } catch {} }, [tab])

  const active = procs.find((p) => p.id === cur)
  return (
    <div className="flex h-full flex-col" dir="ltr">
      <div className="flex min-h-11 shrink-0 items-center gap-2 overflow-x-auto border-b border-hair px-3 py-1.5" dir="rtl">
        {procs.length === 0 && <span className="t-sm text-faint">{lang === 'ar' ? 'لا عمليات بعد — ستظهر أوامر الوكيل هنا فور تشغيلها.' : 'No processes yet — agent commands will appear here once started.'}</span>}
        {procs.map((p) => {
          const state = p.running ? 'running' : p.exitCode === 0 ? 'ok' : 'fail'
          const stateText = p.running ? (lang === 'ar' ? 'قيد التشغيل' : 'Running') : p.exitCode === 0 ? (lang === 'ar' ? 'انتهت بنجاح' : 'Exited successfully') : (lang === 'ar' ? `فشلت برمز ${p.exitCode ?? '—'}` : `Failed with code ${p.exitCode ?? '—'}`)
          return (
            <button key={p.id} className="chip shrink-0" data-on={p.id === cur} onClick={() => setCur(p.id)} title={`${p.command} — ${stateText}`} aria-label={`${p.name} — ${stateText}`}>
              <span role="img" aria-label={stateText} title={stateText} className="inline-flex shrink-0">
                {state === 'running' && <LoaderCircle size={11} className="spin text-brass" />}
                {state === 'ok' && <CircleCheck size={11} className="text-jade" />}
                {state === 'fail' && <X size={11} strokeWidth={3} className="text-coral" />}
              </span>
              <span className="min-w-0 max-w-[140px] truncate">{p.name}</span>
              {!p.running && p.exitCode !== null && <span className="num t-2xs text-faint" title={lang === 'ar' ? `رمز الخروج: ${p.exitCode}` : `Exit code: ${p.exitCode}`}>{p.exitCode}</span>}
            </button>
          )
        })}
        <span className="flex-1" />
        {active?.running && (
          <button className="chip !border-coral/50 !text-coral shrink-0" onClick={() => void window.nt.term.stop(active.id)}>
            <Square size={10} fill="currentColor" />
            {lang === 'ar' ? 'إيقاف العملية' : 'Stop process'}
          </button>
        )}
      </div>
      {active && (
        <div className="flex items-center gap-2 border-b border-hair/60 bg-surface/60 px-3 py-1 text-[11px] text-mute" dir="ltr">
          <TerminalSquare size={12} className="shrink-0 text-faint" />
          <span className="mono min-w-0 flex-1 truncate">{active.command}</span>
          <span className="num shrink-0 text-faint" dir="rtl">
            {active.running ? (lang === 'ar' ? 'قيد التشغيل' : 'Running') : (lang === 'ar' ? `رمز الخروج: ${active.exitCode ?? 0}` : `Exit code: ${active.exitCode ?? 0}`)}
          </span>
        </div>
      )}
      <div ref={el} className="min-h-0 flex-1 bg-[var(--term-bg)]" />
    </div>
  )
}
