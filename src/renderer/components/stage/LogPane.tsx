import { CircleCheck, Info, ScrollText, TriangleAlert, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Lang } from '@shared/types'
import { type LogEntry, useStore } from '@/lib/store'
import { useLang } from '@/lib/i18n'
import { CATS, toolMeta } from '@/lib/toolMeta'
import Empty from './Empty'

type LogFilter = 'all' | 'tools' | 'notices' | 'errors'

function logStatus(l: LogEntry, lang: Lang): { icon: ReactNode; text: string } {
  if (l.kind === 'tool') return l.ok
    ? { icon: <CircleCheck size={12} className="shrink-0 text-jade" />, text: lang === 'ar' ? 'نجحت الأداة' : 'Tool succeeded' }
    : { icon: <X size={12} strokeWidth={3} className="shrink-0 text-coral" />, text: lang === 'ar' ? 'فشلت الأداة' : 'Tool failed' }
  if (l.level === 'error') return { icon: <X size={12} strokeWidth={3} className="shrink-0 text-coral" />, text: lang === 'ar' ? 'خطأ' : 'Error' }
  if (l.level === 'warn') return { icon: <TriangleAlert size={12} className="shrink-0 text-brass" />, text: lang === 'ar' ? 'تنبيه' : 'Warning' }
  return { icon: <Info size={12} className="shrink-0 text-faint" />, text: lang === 'ar' ? 'معلومة' : 'Info' }
}

export default function LogPane() {
  const { lang } = useLang()
  const log = useStore((s) => s.log)
  const tab = useStore((s) => s.tab)
  const [filter, setFilter] = useState<LogFilter>('all')
  const ref = useRef<HTMLDivElement>(null)
  const timeFmt = useMemo(
    () => new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }),
    [lang]
  )

  const filtered = useMemo(() => {
    if (filter === 'tools') return log.filter((l) => l.kind === 'tool')
    if (filter === 'notices') return log.filter((l) => l.kind === 'notice')
    if (filter === 'errors') return log.filter((l) => (l.kind === 'tool' && !l.ok) || l.level === 'error' || l.level === 'warn')
    return log
  }, [log, filter])
  const counts = useMemo(() => ({
    all: log.length,
    tools: log.filter((l) => l.kind === 'tool').length,
    notices: log.filter((l) => l.kind === 'notice').length,
    errors: log.filter((l) => (l.kind === 'tool' && !l.ok) || l.level === 'error' || l.level === 'warn').length
  }), [log])

  useEffect(() => { ref.current?.scrollTo({ top: ref.current.scrollHeight }) }, [filtered.length, tab])

  if (!log.length) return <Empty icon={ScrollText} text={lang === 'ar' ? 'سجل الأدوات والتنبيهات سيظهر هنا أثناء عمل الوكيل.' : 'Tool and notice logs will appear here while the agent works.'} />

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-1.5 border-b border-hair px-3 py-1.5">
        {([
          ['all', lang === 'ar' ? 'الكل' : 'All', counts.all],
          ['tools', lang === 'ar' ? 'الأدوات' : 'Tools', counts.tools],
          ['notices', lang === 'ar' ? 'التنبيهات' : 'Notices', counts.notices],
          ['errors', lang === 'ar' ? 'الأخطاء والتحذيرات' : 'Errors & warnings', counts.errors]
        ] as const).map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className="chip !h-7 !px-2.5 !text-xs"
            data-on={filter === id}
          >
            <span>{label}</span>
            <span className="num text-[10px] opacity-75">{count}</span>
          </button>
        ))}
      </div>
      <div
        ref={ref}
        className="min-h-0 flex-1 overflow-auto p-3 [scrollbar-gutter:stable]"
      >
        {filtered.length === 0 ? (
          <p className="py-8 text-center t-sm text-faint">{lang === 'ar' ? 'لا توجد عناصر تطابق هذا التصنيف.' : 'No items match this filter.'}</p>
        ) : (
          <div className="space-y-1">
            {filtered.map((l) => {
              const st = logStatus(l, lang)
              const m = l.kind === 'tool' ? toolMeta(l.text, {}) : null
              const Icon = m?.icon
              return (
                <div key={l.id} className="flex items-center gap-2.5 rounded-lg border border-hair/40 bg-surface/50 px-3 py-1.5 t-xs">
                  <span className="num mono shrink-0 text-[11px] text-faint">{timeFmt.format(l.ts)}</span>
                  <span role="img" aria-label={st.text} title={st.text} className="inline-flex shrink-0">{st.icon}</span>
                  {m && Icon ? (
                    <>
                      <Icon size={13} className="shrink-0" style={{ color: CATS[m.cat].color }} />
                      <span className="shrink-0 font-medium text-ink/90">{m.label}</span>
                      <span className="mono shrink-0 text-[11px] text-faint">({l.text})</span>
                      {l.arg && <span className="mono min-w-0 flex-1 truncate text-[11px] text-mute" dir="ltr">{l.arg}</span>}
                      {!l.arg && <span className="flex-1" />}
                    </>
                  ) : (
                    <span className="min-w-0 flex-1 truncate text-mute" style={{ unicodeBidi: 'plaintext' }}>{l.text}</span>
                  )}
                  {l.ms != null && (
                    <span className="num mono shrink-0 text-[11px] text-faint">{l.ms < 1000 ? `${l.ms}ms` : `${(l.ms / 1000).toFixed(1)}s`}</span>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
