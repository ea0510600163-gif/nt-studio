import { Bot, CircleStop, Code2, FolderPlus, MessageSquare, MessageSquarePlus, MonitorPlay, Moon, OctagonX, Plug, ScrollText, Search, Settings, Sparkles, Sun, TerminalSquare } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { Lang } from '@shared/types'
import { useLang } from '@/lib/i18n'
import { useOverlayHold } from '@/lib/overlay'
import { useStore } from '@/lib/store'
import { useTheme } from '@/lib/theme'

interface Entry {
  id: string
  label: string
  kw?: string
  hint?: string
  icon: ReactNode
  g: 'cmd' | 'nav' | 'sess'
  run: () => void
}

const getGroups = (lang: Lang): { k: Entry['g']; name: string }[] => [
  { k: 'cmd', name: lang === 'ar' ? 'الأوامر والتخصيص' : 'Commands & customization' },
  { k: 'nav', name: lang === 'ar' ? 'التنقّل' : 'Navigation' },
  { k: 'sess', name: lang === 'ar' ? 'جلسات المحادثة' : 'Chat sessions' }
]

function relTime(ts: number, lang: Lang): string {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000))
  if (s < 60) return lang === 'ar' ? 'الآن' : 'Now'
  const m = Math.round(s / 60)
  if (m < 60) {
    if (lang === 'en') return m === 1 ? '1 minute ago' : `${m} minutes ago`
    return m === 1 ? 'قبل دقيقة' : m === 2 ? 'قبل دقيقتين' : m <= 10 ? `قبل ${m} دقائق` : `قبل ${m} دقيقة`
  }
  const h = Math.round(m / 60)
  if (h < 24) {
    if (lang === 'en') return h === 1 ? '1 hour ago' : `${h} hours ago`
    return h === 1 ? 'قبل ساعة' : h === 2 ? 'قبل ساعتين' : h <= 10 ? `قبل ${h} ساعات` : `قبل ${h} ساعة`
  }
  const d = Math.round(h / 24)
  if (d < 30) {
    if (lang === 'en') return d === 1 ? '1 day ago' : `${d} days ago`
    return d === 1 ? 'قبل يوم' : d === 2 ? 'قبل يومين' : d <= 10 ? `قبل ${d} أيام` : `قبل ${d} يوماً`
  }
  const mo = Math.round(d / 30)
  if (mo < 12) {
    if (lang === 'en') return mo === 1 ? '1 month ago' : `${mo} months ago`
    return mo === 1 ? 'قبل شهر' : mo === 2 ? 'قبل شهرين' : mo <= 10 ? `قبل ${mo} أشهر` : `قبل ${mo} شهراً`
  }
  const y = Math.round(mo / 12)
  return lang === 'ar' ? `قبل ${y} سنة` : y === 1 ? '1 year ago' : `${y} years ago`
}

const results = (n: number, lang: Lang) => lang === 'ar'
  ? (n === 1 ? 'نتيجة واحدة' : n === 2 ? 'نتيجتان' : n <= 10 ? `${n} نتائج` : `${n} نتيجة`)
  : (n === 1 ? '1 result' : `${n} results`)

const norm = (s: string) => s.toLowerCase().trim()

export default function CommandPalette({ onClose, onNavigate }: { onClose: () => void; onNavigate?: () => void }) {
  const { lang } = useLang()
  const [q, setQ] = useState('')
  const [act, setAct] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const prevFocus = useRef<HTMLElement | null>(null)
  useOverlayHold()

  const running = useStore((s) => s.running)
  const sessions = useStore((s) => s.sessions)
  const tab = useStore((s) => s.tab)
  const { effective, toggle } = useTheme()

  useEffect(() => { void useStore.getState().refreshSessions().catch(() => {}) }, [])

  useEffect(() => {
    prevFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    inputRef.current?.focus()
    return () => {
      const el = prevFocus.current
      if (el && document.contains(el)) el.focus()
    }
  }, [])

  const entries = useMemo<Entry[]>(() => {
    const s = useStore.getState()
    const list: Entry[] = [
      { id: 'new-chat', g: 'cmd', label: lang === 'ar' ? 'شات جديد على نفس المشروع' : 'New chat on the same project', kw: 'شات جلسة جديدة conversation new chat', icon: <MessageSquarePlus size={16} />, run: () => void s.newChatForProject() },
      { id: 'new-project', g: 'cmd', label: lang === 'ar' ? 'مشروع جديد / المشاريع' : 'New project / Projects', kw: 'مشروع project درج drawer', icon: <FolderPlus size={16} />, run: () => s.setOverlay('projects') },
      { id: 'skills', g: 'cmd', label: lang === 'ar' ? 'إدارة المهارات وصنع مهارة جديدة' : 'Manage skills & create a new skill', kw: 'مهارات skills صانع مهارة', icon: <Sparkles size={16} />, run: () => s.openSettingsTab('skills') },
      { id: 'integrations', g: 'cmd', label: lang === 'ar' ? 'التطبيقات والتكاملات' : 'Apps & integrations', kw: 'تكامل integrations github supabase gumroad ربط حساب', icon: <Plug size={16} />, run: () => s.setOverlay('integrations') },
      { id: 'prompts', g: 'cmd', label: lang === 'ar' ? 'تخصيص برومنت الوكلاء (Studio & Computer)' : 'Customize agent prompts (Studio & Computer)', kw: 'برومنت prompt وكيل تخصيص', icon: <Bot size={16} />, run: () => s.openSettingsTab('prompts') },
      { id: 'settings', g: 'cmd', label: lang === 'ar' ? 'الإعدادات والمزوّدون' : 'Settings & providers', kw: 'إعدادات settings مزود نموذج افتراضي model', icon: <Settings size={16} />, run: () => s.openSettingsTab('providers') },
      { id: 'theme', g: 'cmd', label: effective === 'dark' ? (lang === 'ar' ? 'الوضع النهاري' : 'Light mode') : (lang === 'ar' ? 'الوضع الليلي' : 'Dark mode'), kw: 'مظهر theme نهاري ليلي light dark', icon: effective === 'dark' ? <Sun size={16} /> : <Moon size={16} />, run: toggle },
      { id: 'tab-preview', g: 'nav', label: lang === 'ar' ? 'تبديل إلى المعاينة / الإيجنت' : 'Switch to preview / agent', kw: 'معاينة preview بروزر browser متصفح إيجنت', icon: <MonitorPlay size={16} />, run: () => s.focusTab('preview') },
      { id: 'tab-code', g: 'nav', label: lang === 'ar' ? 'تبديل إلى الكود' : 'Switch to code', kw: 'كود code محرر editor ملفات files', icon: <Code2 size={16} />, run: () => s.focusTab('code') },
      { id: 'tab-terminal', g: 'nav', label: lang === 'ar' ? 'تبديل إلى الطرفية' : 'Switch to terminal', kw: 'طرفية terminal أوامر shell cmd', icon: <TerminalSquare size={16} />, run: () => s.focusTab('terminal') },
      { id: 'tab-log', g: 'nav', label: lang === 'ar' ? 'تبديل إلى سجل الوكيل' : 'Switch to agent log', kw: 'سجل log وكيل agent notices', icon: <ScrollText size={16} />, run: () => s.focusTab('log') }
    ]
    const others = sessions.filter((x) => x.running && x.id !== s.sessionId)
    if (running || others.length) {
      if (running) list.push({ id: 'stop', g: 'cmd', label: lang === 'ar' ? 'إيقاف الوكيل' : 'Stop the agent', kw: 'إيقاف توقف stop agent دورته الحالية', icon: <CircleStop size={16} />, run: () => void s.stop() })
      for (const x of others)
        list.push({
          id: `stop-${x.id}`,
          g: 'cmd',
          label: lang === 'ar' ? `إيقاف: ${x.title || 'جلسة بلا عنوان'}` : `Stop: ${x.title || 'Untitled session'}`,
          kw: `إيقاف توقف stop ${x.title ?? ''}`,
          icon: <CircleStop size={16} />,
          run: () => {
            void window.nt.agent.stop(x.id)
              .catch(() => {})
              .finally(() => void useStore.getState().refreshSessions().catch(() => {}))
          }
        })
      list.push({ id: 'emergency', g: 'cmd', label: lang === 'ar' ? 'إيقاف طارئ' : 'Emergency stop', kw: 'إيقاف طارئ قتل كل العمليات emergency kill', icon: <OctagonX size={16} />, run: () => void window.nt.agent.emergencyStop() })
    }
    for (const ss of [...s.sessions].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 20)) {
      list.push({
        id: `s-${ss.id}`,
        g: 'sess',
        label: ss.title || (lang === 'ar' ? 'جلسة بلا عنوان' : 'Untitled session'),
        kw: `جلسة session ${ss.id}`,
        hint: relTime(ss.updatedAt, lang),
        icon: <MessageSquare size={16} />,
        run: () => void s.loadSession(ss.id)
      })
    }
    return list
  }, [running, sessions, effective, toggle, lang])

  const shown = useMemo(() => {
    const t = norm(q)
    if (!t) return entries
    return entries.filter((e) => norm(e.label).includes(t) || norm(e.kw ?? '').includes(t) || norm(e.id).includes(t))
  }, [entries, q])

  const idx = shown.length ? Math.min(act, shown.length - 1) : -1

  useEffect(() => {
    if (idx < 0) return
    listRef.current?.querySelector<HTMLElement>(`[data-i="${idx}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [idx, q])

  const run = (e: Entry) => {
    e.run()
    if (e.g === 'nav') onNavigate?.()
    onClose()
  }

  const onKey = (ev: KeyboardEvent) => {
    if (ev.key === 'Tab') { ev.preventDefault(); return }
    const n = shown.length
    if (ev.key === 'ArrowDown') { ev.preventDefault(); setAct(n ? (idx + 1) % n : 0) }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); setAct(n ? (idx - 1 + n) % n : 0) }
    else if (ev.key === 'Home') { ev.preventDefault(); setAct(0) }
    else if (ev.key === 'End') { ev.preventDefault(); setAct(Math.max(0, n - 1)) }
    else if (ev.key === 'Enter') { ev.preventDefault(); const e = shown[idx]; if (e) run(e) }
    else if (ev.key === 'Escape') { ev.preventDefault(); onClose() }
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/45 p-4 backdrop-blur-sm"
      style={{ paddingTop: '20vh' }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div role="dialog" aria-modal="true" aria-label={lang === 'ar' ? 'لوحة الأوامر' : 'Command palette'} className="pop rise flex w-full max-w-[560px] flex-col overflow-hidden r-4">
        <div className="flex items-center gap-2 border-b border-hair px-3">
          <Search size={15} className="shrink-0 text-faint" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => { setQ(e.target.value); setAct(0) }}
            onKeyDown={onKey}
            role="combobox"
            aria-expanded
            aria-controls="cp-list"
            aria-activedescendant={idx >= 0 ? `cp-opt-${idx}` : undefined}
            aria-label={lang === 'ar' ? 'ابحث عن أمر أو جلسة' : 'Search for a command or session'}
            autoComplete="off"
            placeholder={lang === 'ar' ? 'ابحث عن أمر أو مهارة أو جلسة…' : 'Search for a command, skill, or session…'}
            className="w-full bg-transparent py-2.5 t-md outline-none placeholder:text-faint"
          />
          <kbd className="kbd">Ctrl K</kbd>
        </div>

        <div ref={listRef} id="cp-list" role="listbox" aria-label={lang === 'ar' ? 'الأوامر والجلسات' : 'Commands and sessions'} className="max-h-[min(60vh,380px)] overflow-auto p-1.5">
          {shown.length === 0 && <p className="px-3 py-6 text-center t-sm text-mute">{lang === 'ar' ? 'لا نتائج مطابقة' : 'No matching results'}</p>}
          {getGroups(lang).map(({ k, name }) => {
            const items = shown.map((e, i) => ({ e, i })).filter(({ e }) => e.g === k)
            if (!items.length) return null
            return (
              <div key={k} role="group" aria-label={name}>
                <p className="px-3 pb-1 pt-2 t-2xs text-faint">{name}</p>
                {items.map(({ e, i }) => {
                  const on = i === idx
                  const tv = e.id.startsWith('tab-') ? (e.id.slice(4) as typeof tab) : null
                  return (
                    <button
                      key={e.id}
                      id={`cp-opt-${i}`}
                      data-i={i}
                      role="option"
                      aria-selected={on}
                      tabIndex={-1}
                      onMouseEnter={() => setAct(i)}
                      onClick={() => run(e)}
                      className="row-hover mb-1 flex w-full items-center gap-2.5 r-4 px-3 py-2 text-start"
                    >
                      <span className="shrink-0 text-faint">{e.icon}</span>
                      <span className="min-w-0 flex-1 truncate t-sm font-medium">{e.label}</span>
                      {e.hint && <span className="num t-2xs text-faint">{e.hint}</span>}
                      {tv && tab === tv && <span className="badge" data-tone="mute">{lang === 'ar' ? 'الحالي' : 'Current'}</span>}
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>

        <footer className="flex items-center gap-1.5 border-t border-hair px-3 py-2 t-2xs text-faint">
          <span className="kbd">↑</span><span className="kbd">↓</span><span className="me-2">{lang === 'ar' ? 'تنقّل' : 'Navigate'}</span>
          <span className="kbd">Enter</span><span className="me-2">{lang === 'ar' ? 'تشغيل' : 'Run'}</span>
          <span className="kbd">Esc</span><span>{lang === 'ar' ? 'إغلاق' : 'Close'}</span>
          <span className="flex-1" />
          <span className="num">{results(shown.length, lang)}</span>
        </footer>
      </div>
    </div>
  )
}
