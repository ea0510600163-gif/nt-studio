import { AlertTriangle, Bot, Check, ChevronDown, CircleAlert, Copy, Info, LoaderCircle, RefreshCw, Sparkles } from 'lucide-react'
import { Fragment, memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ChatItem } from '@shared/types'
import { Md } from '@/lib/md'
import { flowOf, formatDuration, type Block } from '@/lib/groups'
import { useStore } from '@/lib/store'
import ExecutionFlow from '@/components/ExecutionFlow'
import ThinkPill from '@/components/ThinkPill'
import { CATS, toolMeta } from '@/lib/toolMeta'
import { L, useLang } from '@/lib/i18n'
import { splitSkillBlock } from '@/lib/skillBlock'

const ACTIVE_CHIP = 'active:scale-[0.98]'

function AskCard({ item }: { item: Extract<ChatItem, { kind: 'ask' }> }) {
  const { lang } = useLang()
  const answer = useStore((s) => s.answer)
  const [text, setText] = useState('')
  const bead = item.answered == null ? 'running' : 'ok'
  return (
    <div className="relative rise r-5 border border-brass/50 bg-brass/5 p-3.5">
      <span className="bead" data-s={bead} />
      <p className="mb-2.5 whitespace-pre-wrap font-medium">{item.question}</p>
      {item.answered != null ? (
        <p className="text-mute">{L(lang, 'إجابتك: ', 'Your answer: ')}<span className="text-ink">{item.answered || '—'}</span></p>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {item.options?.map((o, idx) => <button key={`${o}-${idx}`} className={`chip ${ACTIVE_CHIP}`} onClick={() => void answer(item.id, o)}>{o}</button>)}
          </div>
          <div className="flex gap-2">
            <input className="field" placeholder={L(lang, 'أو اكتب إجابتك…', 'Or type your answer…')} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && text.trim() && void answer(item.id, text.trim())} />
            <button className="btn btn-brass" disabled={!text.trim()} onClick={() => void answer(item.id, text.trim())}>{L(lang, 'إرسال', 'Send')}</button>
          </div>
        </div>
      )}
    </div>
  )
}

export function PendingAgent() {
  const { lang } = useLang()
  return (
    <div className="pending-agent rise" role="status" aria-label={L(lang, 'الوكيل يحضّر الرد', 'Agent is preparing a reply')}>
      <span className="pending-orb"><Bot size={13} strokeWidth={1.9} /></span>
      <span className="pending-dots" aria-hidden><i /><i /><i /></span>
    </div>
  )
}

function SkillCard({ label, id, content }: { label: string; id: string; content: string }) {
  const { lang } = useLang()
  const [open, setOpen] = useState(false)
  const bodyId = `skill-${id}`
  return (
    <div className="skill-card">
      <button type="button" className="skill-card-head" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen((v) => !v)}>
        <span className="skill-card-icon"><Sparkles size={13} strokeWidth={2} /></span>
        <span className="min-w-0 flex-1">
          <span className="skill-card-tag">{L(lang, 'مهارة مفعّلة', 'Active skill')}</span>
          <span className="skill-card-title">{label}</span>
        </span>
        <ChevronDown size={14} className="skill-card-chev" />
      </button>
      {open && <div id={bodyId} className="skill-card-body"><Md text={content} rtl={lang === 'ar'} /></div>}
    </div>
  )
}

function UserText({ text }: { text: string }) {
  const { lang } = useLang()
  const [open, setOpen] = useState(false)
  const [clamped, setClamped] = useState(false)
  const ref = useRef<HTMLParagraphElement>(null)
  useLayoutEffect(() => {
    if (open) return
    const el = ref.current
    if (!el) return
    const measure = () => setClamped(el.scrollHeight > el.clientHeight + 1)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [open, text])
  return (
    <>
      <p ref={ref} dir="auto" className="message-user-text" data-clamped={!open}>
        {text}
      </p>
      {clamped && (
        <button type="button" className="message-more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? L(lang, 'عرض أقل', 'Show less') : L(lang, 'عرض المزيد', 'Show more')}
          <ChevronDown size={11} />
        </button>
      )}
    </>
  )
}

export const MessageItem = memo(function MessageItem({ item, streaming, plain, regenerable }: { item: ChatItem; streaming: boolean; plain?: boolean; regenerable?: boolean }) {
  const { lang } = useLang()
  const [copied, setCopied] = useState(false)
  const regenerate = useStore((s) => s.regenerate)
  const running = useStore((s) => s.running)
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(true) }
    catch { useStore.getState().notify(L(lang, 'تعذّر النسخ إلى الحافظة', 'Could not copy to clipboard'), 'error') }
  }
  useEffect(() => { if (!copied) return; const timer = setTimeout(() => setCopied(false), 1600); return () => clearTimeout(timer) }, [copied])
  switch (item.kind) {
    case 'user': {
      const skill = item.text ? splitSkillBlock(item.text) : null
      const shown = skill ? skill.rest : item.text
      return (
        <div className="message-user-wrap rise">
          {skill && <SkillCard label={skill.label} id={skill.id} content={skill.content} />}
          {(item.images?.length || shown) ? (
            <div className="message-user">
              {item.images?.length ? (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {item.images.map((src, i) => <img key={i} src={src} alt={L(lang, 'مرفق', 'Attachment')} className="max-h-32 r-2 border border-hair object-cover" />)}
                </div>
              ) : null}
              {shown && <UserText text={shown} />}
            </div>
          ) : null}
          <div className="message-meta">
            {item.at ? <span className="num t-2xs text-faint">{new Date(item.at).toLocaleTimeString(lang === 'ar' ? 'ar' : 'en', { hour: 'numeric', minute: '2-digit' })}</span> : null}
            <button
              type="button"
              className="message-action"
              title={copied ? L(lang, 'تم النسخ', 'Copied') : L(lang, 'نسخ الطلب', 'Copy request')}
              aria-label={copied ? L(lang, 'تم النسخ', 'Copied') : L(lang, 'نسخ الطلب', 'Copy request')}
              disabled={!shown}
              onClick={() => void copy(shown)}
            >
              {copied ? <Check size={12} /> : <Copy size={12} />}
            </button>
          </div>
        </div>
      )
    }
    case 'assistant':
      if (plain) return <div className="message-plain rise"><Md text={item.text} rtl={lang === 'ar'} /></div>
      return (
        <div className="message-assistant rise">
          <div className="message-label">
            <span>{streaming && item.streaming ? L(lang, 'يكتب الآن', 'Typing now') : L(lang, 'الوكيل', 'Agent')}</span>
            <span className="message-actions">
              <button className="message-action" title={copied ? L(lang, 'تم النسخ', 'Copied') : L(lang, 'نسخ الرد', 'Copy reply')} aria-label={copied ? L(lang, 'تم النسخ', 'Copied') : L(lang, 'نسخ الرد', 'Copy reply')} disabled={!item.text} onClick={() => void copy(item.text)}>
                {copied ? <Check size={12} /> : <Copy size={12} />}
              </button>
              {regenerable && (
                <button
                  className="message-action"
                  title={L(lang, 'إعادة توليد الرد', 'Regenerate reply')}
                  aria-label={L(lang, 'إعادة توليد الرد', 'Regenerate reply')}
                  disabled={running}
                  onClick={() => void regenerate()}
                >
                  <RefreshCw size={12} />
                </button>
              )}
            </span>
          </div>
          <div className={streaming && item.streaming ? 'cursor' : ''}><Md text={item.text} /></div>
        </div>
      )
    case 'task':
    case 'tool':
      return null
    case 'ask':
      return <AskCard item={item} />
    case 'thinking':
      return <ThinkPill item={item} />
    case 'notice': {
      const c = item.level === 'error' ? 'text-coral border-coral/35 bg-coral/8' : item.level === 'warn' ? 'text-brass-hi border-brass/35 bg-brass/8' : 'text-mute border-hair/60 bg-bg/50'
      const I = item.level === 'error' ? CircleAlert : item.level === 'warn' ? AlertTriangle : Info
      return (
        <div className={`relative rise flex items-start gap-2 rounded-lg border px-2.5 py-1.5 t-xs ${c}`}>
          <I size={13} className="mt-0.5 shrink-0" />
          <span className="whitespace-pre-wrap">{item.text}</span>
        </div>
      )
    }
  }
})

export const TurnBlock = memo(function TurnBlock({ block, running, regenerableId }: { block: Extract<Block, { type: 'turn' }>; running: boolean; regenerableId: string | null }) {
  const { lang } = useLang()
  const [open, setOpen] = useState(false)
  const flow = useMemo(() => flowOf(block.work), [block.work])
  const tools = flow.reduce((n, e) => n + (e.type === 'row' && e.row.type === 'tool' ? 1 : 0), 0)
  const hasExec = flow.some((e) => e.type !== 'item')
  const usedTools = useMemo(() => {
    const names = new Set<string>()
    for (const e of flow) if (e.type === 'row' && e.row.type === 'tool') names.add(e.row.item.name)
    return [...names].slice(0, 5).map((name) => toolMeta(name, {}))
  }, [flow])
  useEffect(() => { if (!block.live) setOpen(false) }, [block.live])
  const itemNode = (item: ChatItem, plain: boolean) => (
    <MessageItem item={item} plain={plain} streaming={running} regenerable={item.kind === 'assistant' && item.id === regenerableId} />
  )
  const tail = block.tail ? itemNode(block.tail, false) : null

  if (!hasExec) {
    return (
      <div className="turn">
        {flow.map((e) => (e.type === 'item' ? <Fragment key={e.item.id}>{itemNode(e.item, false)}</Fragment> : null))}
        {tail}
      </div>
    )
  }
  if (tools === 0) {
    return (
      <div className="turn">
        <ExecutionFlow entries={flow} live={block.live} renderItem={(item) => itemNode(item, true)} />
        {tail}
      </div>
    )
  }
  const bodyId = `turn-${block.id}`
  const expanded = block.live || open
  return (
    <div className="turn">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={expanded}
        aria-controls={bodyId}
        className="turn-head flex w-fit max-w-full items-center gap-3 text-start"
      >
        <span className="flex min-w-0 items-baseline gap-2">
          {block.live ? (
            <>
              <LoaderCircle size={16} className="spin shrink-0 text-brass-hi" />
              <span className="t-base font-semibold text-brass-hi">{L(lang, 'سير التنفيذ النشط', 'Active execution flow')}</span>
            </>
          ) : (
            <>
              <span className="turn-tag mono t-3xl tracking-wide" dir="ltr">work</span>
              <span className="turn-tag t-xs"><span className="num">{tools}</span> {tools === 1 ? L(lang, 'أداة', 'tool') : L(lang, 'أدوات', 'tools')}</span>
              <span className="turn-tag turn-icons t-xs flex items-center gap-1">
                {usedTools.map((m, i) => {
                  const Icon = m.icon
                  return <Icon key={i} size={12} strokeWidth={2} style={{ color: CATS[m.cat].color }} aria-hidden />
                })}
              </span>
              <span className="turn-tag turn-time num t-2xs">{formatDuration(block.ms)}</span>
            </>
          )}
        </span>
        <ChevronDown size={16} className={`shrink-0 text-sky transition ${expanded ? 'rotate-180' : ''}`} />
      </button>
      {expanded && (
        <div id={bodyId} role="region" aria-label={L(lang, 'سجل العمل', 'Work log')} className="turn-body">
          <ExecutionFlow entries={flow} live={block.live} renderItem={(item) => itemNode(item, true)} />
        </div>
      )}
      {tail}
    </div>
  )
})
