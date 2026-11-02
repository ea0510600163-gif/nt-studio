import { FolderOpen, MessageSquarePlus, Plus, RotateCcw, Search, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useStore } from '@/lib/store'
import { useLang } from '@/lib/i18n'
import { confirmAction } from '@/components/ConfirmDialog'
import { errText } from '@/components/settingsShared'
import Modal from './Modal'

export default function ProjectsDrawer() {
  const projects = useStore((s) => s.projects)
  const project = useStore((s) => s.project)
  const setOverlay = useStore((s) => s.setOverlay)
  const openProject = useStore((s) => s.openProject)
  const openNewChatFor = useStore((s) => s.openNewChatFor)
  const newSession = useStore((s) => s.newSession)
  const refreshProjects = useStore((s) => s.refreshProjects)
  const notify = useStore((s) => s.notify)
  const { lang } = useLang()
  const [msg, setMsg] = useState('')
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(() => projects.length === 0)
  const [busy, setBusy] = useState('')
  type Row = (typeof projects)[number]

  useEffect(() => {
    let alive = true
    void refreshProjects().finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [refreshProjects])

  const undo = (p: Row) => {
    void (async () => {
      const ok = await confirmAction({
        title: lang === 'ar' ? 'التراجع إلى آخر نقطة استرجاع' : 'Revert to the last restore point',
        message: lang === 'ar' ? `سيُلغى ما تغيّر في «${p.name}» بعد آخر نقطة استرجاع. لا يمكن الرجوع عن هذا الإجراء.` : `Changes in "${p.name}" after the last restore point will be discarded. This action cannot be undone.`,
        confirmLabel: lang === 'ar' ? 'تراجع' : 'Revert',
        tone: 'coral'
      })
      if (!ok) return
      setBusy(p.id)
      try {
        setMsg(await window.nt.projects.undo(p.id))
      } catch (e) {
        notify(lang === 'ar' ? `تعذّر التراجع: ${errText(e)}` : `Could not revert: ${errText(e)}`, 'error')
      } finally {
        setBusy('')
      }
    })()
  }

  const reveal = (p: Row) => {
    setBusy(p.id)
    void window.nt.projects.reveal(p.id).catch((e) => notify(lang === 'ar' ? `تعذّر فتح المجلد: ${errText(e)}` : `Could not open folder: ${errText(e)}`, 'error')).finally(() => setBusy(''))
  }

  const remove = (p: Row) => {
    void (async () => {
      const ok = await confirmAction({
        title: lang === 'ar' ? 'إزالة المشروع من البرنامج' : 'Remove project from the app',
        message: lang === 'ar' ? `سيُزال «${p.name}» من البرنامج مع محادثاته. مجلده (${p.dir}) يبقى على الجهاز دون مساس.` : `"${p.name}" will be removed from the app along with its chats. Its folder (${p.dir}) stays on the device untouched.`,
        confirmLabel: lang === 'ar' ? 'إزالة من البرنامج' : 'Remove from app',
        tone: 'coral'
      })
      if (!ok) return
      setBusy(p.id)
      try {
        const res = await window.nt.projects.delete(p.id)
        notify(res.sessions ? (lang === 'ar' ? `أُزيل المشروع من البرنامج، وأُزيلت معه ${res.sessions} محادثات` : `Project removed from the app, along with ${res.sessions} chats`) : (lang === 'ar' ? 'أُزيل المشروع من البرنامج' : 'Project removed from the app'), 'info')
        await refreshProjects()
      } catch (e) {
        notify(lang === 'ar' ? `تعذّر الحذف: ${errText(e)}` : `Could not delete: ${errText(e)}`, 'error')
      } finally {
        setBusy('')
      }
    })()
  }

  const removeAll = () => {
    void (async () => {
      const ok = await confirmAction({
        title: lang === 'ar' ? 'حذف كل المشاريع' : 'Delete all projects',
        message: lang === 'ar' ? `سيُزال كل المشاريع (${projects.length}) من البرنامج مع محادثاتها. مجلداتها تبقى على الجهاز دون مساس.` : `All projects (${projects.length}) will be removed from the app along with their chats. Their folders stay on the device untouched.`,
        confirmLabel: lang === 'ar' ? 'إزالة الكل' : 'Remove all',
        tone: 'coral'
      })
      if (!ok) return
      setBusy('all')
      try {
        const res = await window.nt.projects.deleteAll()
        notify(res.removed ? res.removed === 1 ? (lang === 'ar' ? 'حُذف مشروع واحد' : 'One project deleted') : (lang === 'ar' ? `حُذفت ${res.removed} مشاريع` : `${res.removed} projects deleted`) : (lang === 'ar' ? 'لا مشاريع محفوظة للحذف' : 'No saved projects to delete'), res.failed.length ? 'error' : 'info')
        if (res.failed.length) setMsg(lang === 'ar' ? `تعذّر حذف ${res.failed.length}: ${res.failed.join(' | ')}` : `Could not delete ${res.failed.length}: ${res.failed.join(' | ')}`)
        await refreshProjects()
      } catch (e) {
        notify(lang === 'ar' ? `تعذّر الحذف: ${errText(e)}` : `Could not delete: ${errText(e)}`, 'error')
      } finally {
        setBusy('')
      }
    })()
  }

  const needle = q.trim().toLowerCase()
  const rows = needle ? projects.filter((p) => `${p.name} ${p.description} ${p.slug} ${p.stack}`.toLowerCase().includes(needle)) : projects
  const showSkeleton = loading && projects.length === 0

  return (
    <Modal title={lang === 'ar' ? 'المشاريع' : 'Projects'} onClose={() => setOverlay(null)}>
      <div className="space-y-3">
        <button className="btn btn-brass w-full justify-center" onClick={() => void newSession()}><Plus size={15} /> {lang === 'ar' ? 'محادثة جديدة' : 'New chat'}</button>
        <p className="t-sm text-mute">{lang === 'ar' ? 'محادثة بلا مشروع. يُنشئ الوكيل مجلد المشروع تلقائياً عند أول طلب بناء.' : 'A chat with no project. The agent creates the project folder automatically on the first build request.'}</p>
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute inset-y-0 start-3 my-auto text-faint" aria-hidden />
          <input className="field" style={{ paddingInlineStart: 'var(--sp-8)' }} value={q} onChange={(e) => setQ(e.target.value)} placeholder={lang === 'ar' ? 'ابحث بالاسم أو الوصف أو التقنية…' : 'Search by name, description, or stack…'} aria-label={lang === 'ar' ? 'بحث في المشاريع' : 'Search projects'} />
        </div>
        {needle && !showSkeleton && <p className="num t-2xs text-faint">{rows.length} {lang === 'ar' ? 'من' : 'of'} {projects.length}</p>}
        {!showSkeleton && projects.length > 0 && (
          <div className="flex items-center justify-between">
            <p className="num t-2xs text-faint">{projects.length} {lang === 'ar' ? (projects.length === 1 ? 'مشروع' : 'مشاريع') : (projects.length === 1 ? 'project' : 'projects')}</p>
            <button
              className="btn btn-danger !h-7 px-2.5 t-2xs"
              disabled={busy === 'all'}
              onClick={removeAll}
            >
              <Trash2 size={12} /> {lang === 'ar' ? 'إزالة كل المشاريع' : 'Remove all projects'}
            </button>
          </div>
        )}

        {showSkeleton ? (
          <ul className="space-y-2">
            {[0, 1, 2].map((i) => (
              <li key={i} className="row-hover p-3.5">
                <div className="skeleton h-3.5 w-1/3" />
                <div className="skeleton mt-2 h-2.5 w-2/3" />
                <div className="skeleton mt-2 h-2 w-1/2" />
              </li>
            ))}
          </ul>
        ) : rows.length === 0 ? (
          <p className="py-8 text-center t-md text-mute">
            {needle ? (lang === 'ar' ? `لا نتائج تطابق «${q.trim()}».` : `No results matching "${q.trim()}".`) : (lang === 'ar' ? 'لا مشاريع بعد. اكتب أول طلب وسيُنشأ مجلده تلقائياً.' : 'No projects yet. Write your first request and its folder will be created automatically.')}
          </p>
        ) : (
          <ul className="space-y-2" aria-busy={loading}>
            {rows.map((p) => (
              <li key={p.id} className="row-hover flex items-start gap-3 p-3.5" data-active={project?.id === p.id}>
                <button className="min-w-0 flex-1 text-start" onClick={() => void openProject(p.id)}>
                  <span className="flex items-center gap-2">
                    <span className="truncate font-display t-base font-bold">{p.name}</span>
                    <span className="badge" data-tone={p.sessionId ? 'jade' : 'mute'}>{p.sessionId ? (lang === 'ar' ? 'محادثة' : 'Chat') : (lang === 'ar' ? 'بلا محادثة' : 'No chat')}</span>
                  </span>
                  <span className="mt-0.5 line-clamp-2 block t-sm text-mute">{p.description}</span>
                  <span className="mono mt-1.5 block truncate t-2xs text-faint">{p.dir}</span>
                </button>
                <div className="flex shrink-0 items-center gap-1">
                  <button className="icon-btn" disabled={busy === p.id} title={lang === 'ar' ? 'شات جديد على هذا المشروع' : 'New chat on this project'} onClick={() => void openNewChatFor(p.id)}><MessageSquarePlus size={15} /></button>
                  <button className="icon-btn" disabled={busy === p.id} title={lang === 'ar' ? 'فتح المجلد' : 'Open folder'} onClick={() => reveal(p)}><FolderOpen size={15} /></button>
                  <button className="icon-btn" disabled={busy === p.id} title={lang === 'ar' ? 'تراجع إلى آخر نقطة استرجاع' : 'Revert to the last restore point'} onClick={() => undo(p)}><RotateCcw size={15} /></button>
                  <button className="icon-btn hover:!text-coral" disabled={busy === p.id} title={lang === 'ar' ? 'إزالة المشروع من البرنامج' : 'Remove project from the app'} onClick={() => remove(p)}><Trash2 size={15} /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {msg && <p className="t-md text-jade">{msg}</p>}
      </div>
    </Modal>
  )
}
