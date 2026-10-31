import { Bot, Code2, Eye, ScrollText, TerminalSquare } from 'lucide-react'
import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { Tab } from '@/lib/store'
import { useStore } from '@/lib/store'
import { useLang } from '@/lib/i18n'
import CodePane from '@/components/stage/CodePane'
import LogPane from '@/components/stage/LogPane'
import PreviewPane, { PreviewToolbar } from '@/components/stage/PreviewPane'
import TerminalPane from '@/components/stage/TerminalPane'

const ORDER: Tab[] = ['preview', 'code', 'terminal', 'log']

export default function Stage({ active = true }: { active?: boolean }) {
  const { lang } = useLang()
  const project = useStore((s) => s.project)
  const preview = useStore((s) => s.preview)
  const tab = useStore((s) => s.tab)
  const setTab = useStore((s) => s.setTab)
  const mode = useStore((s) => s.mode)
  const [runningProcs, setRunningProcs] = useState(0)
  const bar = useRef<HTMLDivElement>(null)

  const onTabKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const i = ORDER.indexOf(tab)
    if (i < 0) return
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl'
    const nextKey = rtl ? 'ArrowLeft' : 'ArrowRight'
    const prevKey = rtl ? 'ArrowRight' : 'ArrowLeft'
    const next = e.key === 'Home' ? 0
      : e.key === 'End' ? ORDER.length - 1
        : e.key === nextKey ? (i + 1) % ORDER.length
          : e.key === prevKey ? (i - 1 + ORDER.length) % ORDER.length
            : -1
    if (next < 0) return
    e.preventDefault()
    setTab(ORDER[next])
    bar.current?.querySelector<HTMLButtonElement>(`#stage-tab-${ORDER[next]}`)?.focus()
  }

  return (
    <section className="stage-workspace">
      <header className="stage-heading @container">
        <div className="min-w-0">
          <h2>{mode === 'agent' ? (lang === 'ar' ? 'إيجنت — تحكم كامل بالكمبيوتر' : 'Agent — full computer control') : project?.name || (lang === 'ar' ? 'مساحة البناء' : 'Build space')}</h2>
        </div>
        <div ref={bar} role="tablist" aria-label={lang === 'ar' ? 'ألواح المسرح' : 'Stage panels'} onKeyDown={onTabKey} className="seg min-w-0 max-w-full overflow-x-auto">
          <button id="stage-tab-preview" role="tab" aria-selected={tab === 'preview'} aria-controls="stage-panel-preview" tabIndex={tab === 'preview' ? 0 : -1}
            className="seg-item shrink-0" title={mode === 'agent' ? (lang === 'ar' ? 'لوحة الإيجنت' : 'Agent panel') : (lang === 'ar' ? 'المعاينة' : 'Preview')} aria-label={mode === 'agent' ? (lang === 'ar' ? 'لوحة الإيجنت' : 'Agent panel') : (lang === 'ar' ? 'المعاينة' : 'Preview')} onClick={() => setTab('preview')}>
            {mode === 'agent' ? <Bot size={14} /> : <Eye size={14} />}
            <span className="@max-[420px]:hidden">{mode === 'agent' ? (lang === 'ar' ? 'الإيجنت' : 'Agent') : (lang === 'ar' ? 'المعاينة' : 'Preview')}</span>
            {preview.errors > 0 && <span className="size-1.5 rounded-full bg-coral" />}
          </button>
          <button id="stage-tab-code" role="tab" aria-selected={tab === 'code'} aria-controls="stage-panel-code" tabIndex={tab === 'code' ? 0 : -1}
            className="seg-item shrink-0" title={lang === 'ar' ? 'الكود' : 'Code'} aria-label={lang === 'ar' ? 'الكود' : 'Code'} onClick={() => setTab('code')}>
            <Code2 size={14} />
            <span className="@max-[420px]:hidden">{lang === 'ar' ? 'الكود' : 'Code'}</span>
          </button>
          <button id="stage-tab-terminal" role="tab" aria-selected={tab === 'terminal'} aria-controls="stage-panel-terminal" tabIndex={tab === 'terminal' ? 0 : -1}
            className="seg-item shrink-0" title={lang === 'ar' ? 'الطرفية' : 'Terminal'} aria-label={lang === 'ar' ? 'الطرفية' : 'Terminal'} onClick={() => setTab('terminal')}>
            <TerminalSquare size={14} />
            <span className="@max-[420px]:hidden">{lang === 'ar' ? 'الطرفية' : 'Terminal'}</span>
            {runningProcs > 0 && <span className="size-1.5 rounded-full bg-jade" />}
          </button>
          <button id="stage-tab-log" role="tab" aria-selected={tab === 'log'} aria-controls="stage-panel-log" tabIndex={tab === 'log' ? 0 : -1}
            className="seg-item shrink-0" title={lang === 'ar' ? 'سجل الوكيل' : 'Agent log'} aria-label={lang === 'ar' ? 'سجل الوكيل' : 'Agent log'} onClick={() => setTab('log')}>
            <ScrollText size={14} />
            <span className="@max-[420px]:hidden">{lang === 'ar' ? 'سجل الوكيل' : 'Agent log'}</span>
          </button>
        </div>
        {tab === 'preview' && mode !== 'agent' && <PreviewToolbar />}
      </header>
      <div className="stage-panel-area min-h-0 flex-1">
        <div id="stage-panel-preview" role="tabpanel" aria-labelledby="stage-tab-preview" tabIndex={0} className="h-full" hidden={tab !== 'preview'}><PreviewPane active={active} /></div>
        <div id="stage-panel-code" role="tabpanel" aria-labelledby="stage-tab-code" tabIndex={0} className="h-full" hidden={tab !== 'code'}><CodePane /></div>
        <div id="stage-panel-terminal" role="tabpanel" aria-labelledby="stage-tab-terminal" tabIndex={0} className="h-full" hidden={tab !== 'terminal'}><TerminalPane onProcsChange={setRunningProcs} /></div>
        <div id="stage-panel-log" role="tabpanel" aria-labelledby="stage-tab-log" tabIndex={0} className="h-full" hidden={tab !== 'log'}><LogPane /></div>
      </div>
    </section>
  )
}
