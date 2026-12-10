import { CreditCard, FolderKanban, History, MessageSquare, Moon, Plug, Settings2, Sparkles, Sun, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import AccountChip from './AccountChip'
import { confirmAction, trapDialogFocus } from './ConfirmDialog'
import { useLang } from '@/lib/i18n'
import { useOverlayHold } from '@/lib/overlay'
import { useStore } from '@/lib/store'
import { useTheme } from '@/lib/theme'

export type WorkspaceLayout = 'split' | 'chat' | 'stage'

export default function WorkspaceRail({ onLayout }: {
  onLayout: (layout: WorkspaceLayout) => void
}) {
  const sessions = useStore((s) => s.sessions)
  const sessionId = useStore((s) => s.sessionId)
  const mode = useStore((s) => s.mode)
  const shown = sessions.filter((s) => (s.mode ?? 'studio') === mode)
  const running = useStore((s) => s.running)
  const [busy, setBusy] = useState(false)
  const history = useStore((s) => s.overlay === 'sessions')
  useOverlayHold(history)
  const setOverlay = useStore((s) => s.setOverlay)
  const openSettingsTab = useStore((s) => s.openSettingsTab)
  const setHistory = (open: boolean) => setOverlay(open ? 'sessions' : null)
  const historyPanel = useRef<HTMLElement>(null)
  const { effective, toggle } = useTheme()
  const { lang } = useLang()

  useEffect(() => {
    if (!history) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    historyPanel.current?.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); setOverlay(null) }
      if (e.key === 'Tab') trapDialogFocus(historyPanel.current, e)
    }
    window.addEventListener('keydown', key)
    return () => { window.removeEventListener('keydown', key); previous?.focus() }
  }, [history, setOverlay])

  const act = async (action: () => Promise<void>) => {
    if (busy || running) return
    setBusy(true)
    try { await action(); setHistory(false); onLayout('split') }
    catch (e) { useStore.getState().notify(lang === 'ar' ? `تعذّر فتح المحادثة: ${e instanceof Error ? e.message : String(e)}` : `Could not open the chat: ${e instanceof Error ? e.message : String(e)}`, 'error') }
    finally { setBusy(false) }
  }

  const wipe = async () => {
    const ok = await confirmAction({
      title: lang === 'ar' ? 'حذف كل الشاتات' : 'Delete all chats',
      message: lang === 'ar' ? 'سيُحذف سجل كل المحادثات دفعة واحدة — ما عدا الشات الجاري تنفيذه، ويُفتح شات جديد عِوضاً عن المحذوف المفتوح. لا يمكن التراجع عن الحذف.' : 'All chat history will be deleted at once — except the chat currently running, and a new chat will open in place of the deleted open one. Deletion cannot be undone.',
      confirmLabel: lang === 'ar' ? 'حذف الكل' : 'Delete all',
      tone: 'coral'
    })
    if (!ok) return
    await act(async () => {
      const n = await useStore.getState().deleteAllChats()
      useStore.getState().notify(
        lang === 'ar'
          ? n === 0 ? 'لا محادثات محفوظة للحذف' : n === 1 ? 'حُذفت محادثة واحدة' : n === 2 ? 'حُذفت محادثتان' : n <= 10 ? `حُذفت ${n} محادثات` : `حُذفت ${n} محادثة`
          : n === 0 ? 'No saved chats to delete' : n === 1 ? 'Deleted 1 chat' : `Deleted ${n} chats`,
        'info'
      )
    })
  }

  return (
    <aside className="workspace-rail" aria-label={lang === 'ar' ? 'التنقل الرئيسي' : 'Main navigation'}>
      <div className="rail-spacer" />
      <button className="rail-action" aria-label={lang === 'ar' ? 'المشاريع' : 'Projects'} title={lang === 'ar' ? 'المشاريع' : 'Projects'} onClick={() => setOverlay('projects')}><FolderKanban size={18} /><span>{lang === 'ar' ? 'المشاريع' : 'Projects'}</span></button>
      <button className="rail-action" aria-label={lang === 'ar' ? 'المهارات' : 'Skills'} title={lang === 'ar' ? 'المهارات والبرومنت' : 'Skills & prompts'} onClick={() => openSettingsTab('skills')}><Sparkles size={18} /><span>{lang === 'ar' ? 'المهارات' : 'Skills'}</span></button>
      <button className="rail-action" aria-label={lang === 'ar' ? 'التطبيقات والتكاملات' : 'Apps & integrations'} title={lang === 'ar' ? 'التطبيقات والتكاملات' : 'Apps & integrations'} onClick={() => setOverlay('integrations')}><Plug size={18} /><span>{lang === 'ar' ? 'التكاملات' : 'Integrations'}</span></button>
      <div className="rail-history-wrap">
        <button className="rail-action" data-active={history} aria-label={lang === 'ar' ? 'المحادثات المحفوظة' : 'Saved chats'} aria-expanded={history} onClick={() => { setHistory(!history); if (!history) void useStore.getState().refreshSessions().catch(() => useStore.getState().notify(lang === 'ar' ? 'تعذّر تحديث المحادثات' : 'Could not refresh chats', 'error')) }}><History size={18} /><span>{lang === 'ar' ? 'السجل' : 'History'}</span></button>
      </div>
      <button className="rail-action" aria-label={lang === 'ar' ? 'الاشتراك' : 'Subscription'} title={lang === 'ar' ? 'الاشتراك والرصيد' : 'Subscription & credits'} onClick={() => { void window.nt.account.openCheckout(null).catch(() => {}) }}><CreditCard size={18} /><span>{lang === 'ar' ? 'الاشتراك' : 'Subscription'}</span></button>
      <button className="rail-action" aria-label={effective === 'dark' ? (lang === 'ar' ? 'الوضع النهاري' : 'Light mode') : (lang === 'ar' ? 'الوضع الليلي' : 'Dark mode')} title={effective === 'dark' ? (lang === 'ar' ? 'الوضع النهاري' : 'Light mode') : (lang === 'ar' ? 'الوضع الليلي' : 'Dark mode')} onClick={toggle}>{effective === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
      <button className="rail-action" aria-label={lang === 'ar' ? 'الإعدادات' : 'Settings'} title={lang === 'ar' ? 'الإعدادات' : 'Settings'} onClick={() => openSettingsTab('providers')}><Settings2 size={18} /></button>
      <AccountChip rail />
      {history && (
        <div className="history-backdrop" onClick={() => setHistory(false)} onKeyDown={(e) => { if (e.key === 'Escape') setHistory(false) }}>
          <section ref={historyPanel} tabIndex={-1} role="dialog" aria-modal="true" className="history-panel pop rise" aria-label={lang === 'ar' ? 'المحادثات المحفوظة' : 'Saved chats'} onClick={(e) => e.stopPropagation()}>
            <header><strong>{mode === 'agent' ? (lang === 'ar' ? 'مهام إيجنت الكمبيوتر' : 'Computer agent tasks') : (lang === 'ar' ? 'محادثاتك' : 'Your chats')}</strong><button className="btn btn-ghost" onClick={() => setHistory(false)}>{lang === 'ar' ? 'إغلاق' : 'Close'}</button></header>
            <p className="text-mute t-xs">{running ? (lang === 'ar' ? 'أوقف التنفيذ قبل تبديل المحادثة.' : 'Stop execution before switching chats.') : mode === 'agent' ? (lang === 'ar' ? 'سجل جلسات التحكم الكامل بسطح المكتب.' : 'Full desktop-control session history.') : (lang === 'ar' ? 'تابع العمل من حيث توقفت.' : 'Pick up where you left off.')}</p>
            <div className="history-list flex-1 min-h-0">
              {!shown.length && <p className="text-mute">{mode === 'agent' ? (lang === 'ar' ? 'لا شاتات وكيل بعد.' : 'No agent chats yet.') : (lang === 'ar' ? 'لا محادثات محفوظة بعد.' : 'No saved chats yet.')}</p>}
              {shown.map((s) => <button key={s.id} className="history-item" data-active={s.id === sessionId} disabled={busy || running} onClick={() => void act(() => useStore.getState().loadSession(s.id))}><MessageSquare size={16} /><span>{s.title || (lang === 'ar' ? 'محادثة بلا عنوان' : 'Untitled chat')}</span>{s.running && <span className="status-dot" />}</button>)}
            </div>
            <button className="btn btn-danger mt-2 w-full justify-center" disabled={busy || running} onClick={() => void wipe()}>
              <Trash2 size={14} /> {lang === 'ar' ? 'حذف كل الشاتات' : 'Delete all chats'}
            </button>
          </section>
        </div>
      )}
    </aside>
  )
}
