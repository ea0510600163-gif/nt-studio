import { ArrowDown, Layers3, MessageSquarePlus, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { groupHistory, type History } from '@/lib/groups'
import { useStore } from '@/lib/store'
import ModelPicker from '@/components/ModelPicker'
import PermissionPicker from '@/components/PermissionPicker'
import Composer from '@/components/chat/Composer'
import { MessageItem, PendingAgent, TurnBlock } from '@/components/chat/items'
import { L, useLang } from '@/lib/i18n'

export default function Chat({ railOpen, onRail }: { railOpen: boolean; onRail: () => void }) {
  const { lang } = useLang()
  const items = useStore((s) => s.items)
  const running = useStore((s) => s.running)
  const mode = useStore((s) => s.mode)
  const newSession = useStore((s) => s.newSession)
  const sessionId = useStore((s) => s.sessionId)
  const [away, setAway] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const thread = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const raf = useRef(0)
  const historyCache = useRef<History | null>(null)

  const history = useMemo(() => {
    const next = groupHistory(items, running, historyCache.current)
    historyCache.current = next
    return next
  }, [items, running])
  const blocks = history.blocks

  const regenerableId = useMemo(() => {
    let lastUser = -1
    for (let k = blocks.length - 1; k >= 0; k--) {
      const b = blocks[k]
      if (b.type === 'item' && b.item.kind === 'user') { lastUser = k; break }
    }
    if (lastUser < 0) return null
    for (let k = lastUser + 1; k < blocks.length; k++) {
      const b = blocks[k]
      if (b.type === 'item') {
        if (b.item.kind === 'assistant') return b.item.id
        continue
      }
      if (b.tail && b.tail.kind === 'assistant') return b.tail.id
    }
    return null
  }, [blocks])

  const pending = useMemo(() => {
    if (!running) return false
    return !items.some((i) =>
      ((i.kind === 'assistant' || i.kind === 'thinking') && i.streaming) ||
      (i.kind === 'tool' && i.status === 'running') ||
      (i.kind === 'ask' && i.answered == null))
  }, [items, running])

  const toBottom = useCallback(() => {
    const el = box.current
    if (!el || !stick.current) return
    el.scrollTop = el.scrollHeight
  }, [])

  useLayoutEffect(() => {
    stick.current = true
    setAway(false)
    if (box.current) box.current.scrollTop = box.current.scrollHeight
  }, [sessionId])

  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      if (!stick.current || raf.current) return
      raf.current = requestAnimationFrame(() => {
        raf.current = 0
        toBottom()
      })
    })
    ro.observe(el)
    if (thread.current) ro.observe(thread.current)
    return () => {
      ro.disconnect()
      if (raf.current) cancelAnimationFrame(raf.current)
      raf.current = 0
    }
  }, [toBottom, items.length === 0])

  useEffect(() => {
    if (!stick.current) return
    toBottom()
  }, [items.length, toBottom])

  return (
    <section className="chat-workspace">
      <header className="chat-header">
        <button
          type="button"
          className="icon-btn me-2"
          data-active={railOpen}
          aria-pressed={railOpen}
          aria-label={railOpen ? L(lang, 'إخفاء الشريط الجانبي', 'Hide sidebar') : L(lang, 'إظهار الشريط الجانبي', 'Show sidebar')}
          title={railOpen ? L(lang, 'إخفاء الشريط الجانبي واستعادة المساحة', 'Hide the sidebar and reclaim space') : L(lang, 'إظهار الشريط الجانبي', 'Show the sidebar')}
          onClick={onRail}
        >
          {railOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
        </button>
        <button
          type="button"
          className="new-chat me-2"
          disabled={running}
          aria-label={mode === 'agent' ? L(lang, 'شات وكيل جديد', 'New agent chat') : L(lang, 'محادثة جديدة', 'New chat')}
          title={mode === 'agent' ? L(lang, 'شات وكيل جديد', 'New agent chat') : L(lang, 'محادثة جديدة', 'New chat')}
          onClick={() => void newSession().catch(() => useStore.getState().notify(L(lang, 'تعذّر فتح المحادثة', 'Could not open the conversation'), 'error'))}
        >
          <MessageSquarePlus size={14} />
        </button>
        <span className="flex-1" />
        <div className="flex items-center gap-2">
          <PermissionPicker />
          <ModelPicker />
        </div>
      </header>
      <div
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget
          const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 64
          stick.current = isNearBottom
          setAway(!isNearBottom)
        }}
        className="chat-scroll grid-bg"
      >
        {items.length > 0 && (
          <div ref={thread} className="thread mt-2" role="log" aria-label={L(lang, 'رسائل المحادثة', 'Conversation messages')} aria-live="off">
            {blocks.map((b) =>
              b.type === 'turn' ? (
                <TurnBlock key={b.id} block={b} running={running} regenerableId={regenerableId} />
              ) : (
                <MessageItem
                  key={b.item.id}
                  item={b.item}
                  streaming={b.item.kind === 'assistant' ? running : false}
                  regenerable={b.item.kind === 'assistant' && b.item.id === regenerableId}
                />
              )
            )}
            {pending && <PendingAgent />}
          </div>
        )}
        {items.length === 0 && (
          <div className="chat-empty">
            <div className="chat-empty-mark ai-ring"><Layers3 size={26} strokeWidth={1.2} /></div>
          </div>
        )}
      </div>
      {away && (
        <button
          className="back-to-latest"
          onClick={() => {
            stick.current = true
            setAway(false)
            toBottom()
          }}
        >
          <ArrowDown size={14} />{L(lang, 'العودة إلى آخر رسالة', 'Back to latest message')}
        </button>
      )}
      <Composer sessionId={sessionId} />
    </section>
  )
}
