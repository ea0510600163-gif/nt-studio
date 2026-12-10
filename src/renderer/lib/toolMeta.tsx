import {
  BookOpen, Bot, Brain, Camera, CircleAlert, CircleHelp, Code2, Compass, Cpu, Eye, FilePen, FilePlus2, FileSearch, FolderOpen, FolderPlus, GitCommitHorizontal,
  Globe, Keyboard, ListChecks, MousePointerClick, Move, Paperclip, Play, Search, ShieldCheck, Sparkles, SquareTerminal, Square, Trash2, Wand2, Zap, type LucideIcon
} from 'lucide-react'

import type { Lang, ToolCat } from '@shared/types'
import { storedLang } from './lang'

export type { Lang }

const langOf = (l?: Lang | string | null): Lang => {
  if (l === 'en' || l === 'ar') return l
  return storedLang()
}

export const CATS: Record<ToolCat, { name: string; en: string; icon: LucideIcon; color: string }> = {
  read: { name: 'قراءة', en: 'Read', icon: BookOpen, color: 'var(--cat-read)' },
  edit: { name: 'تعديل', en: 'Edit', icon: FilePen, color: 'var(--cat-edit)' },
  search: { name: 'Grep', en: 'Search', icon: Search, color: 'var(--cat-search)' },
  shell: { name: 'Shell', en: 'Shell', icon: SquareTerminal, color: 'var(--cat-shell)' },
  preview: { name: 'المعاينة', en: 'Preview', icon: Eye, color: 'var(--cat-preview)' },
  web: { name: 'ويب', en: 'Web', icon: Globe, color: 'var(--cat-web)' },
  plan: { name: 'الخطة', en: 'Plan', icon: ListChecks, color: 'var(--cat-plan)' },
  project: { name: 'المشروع', en: 'Project', icon: FolderOpen, color: 'var(--cat-project)' },
  memory: { name: 'الذاكرة', en: 'Memory', icon: Brain, color: 'var(--cat-memory)' },
  system: { name: 'النظام', en: 'System', icon: Cpu, color: 'var(--cat-system)' },
  agent: { name: 'وكيل ذكي', en: 'Agent', icon: Bot, color: 'var(--color-brass-hi)' },
  note: { name: 'ملاحظة', en: 'Note', icon: Sparkles, color: 'var(--color-faint)' },
  other: { name: 'أخرى', en: 'Other', icon: Wand2, color: 'var(--color-faint)' }
}

const s = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v))
const short = (v: string, n = 70) => (v.length > n ? v.slice(0, n) + '…' : v)

interface Meta {
  label: string
  en: string
  icon: LucideIcon
  arg?: (i: any, lang: Lang) => string
}

const META: Record<string, Meta> = {
  __invalid_call: { label: 'استدعاء غير صالح', en: 'Invalid call', icon: CircleAlert },
  create_project: { label: 'إنشاء مشروع', en: 'Create project', icon: FolderPlus, arg: (i) => s(i.name) },
  open_project: { label: 'فتح مشروع', en: 'Open project', icon: FolderOpen, arg: (i) => s(i.slug) },
  list_projects: { label: 'قائمة المشاريع', en: 'Projects list', icon: FolderOpen },
  todo_write: { label: 'تحديث الخطة', en: 'Update plan', icon: ListChecks, arg: (i, lang) => `${(i.items ?? []).length}${lang === 'en' ? ' items' : ' بنود'}` },
  checkpoint: { label: 'نقطة استرجاع', en: 'Checkpoint', icon: GitCommitHorizontal, arg: (i) => s(i.message) },
  memory_read: { label: 'قراءة الذاكرة', en: 'Read memory', icon: Brain, arg: (i) => s(i.scope) },
  memory_write: { label: 'حفظ في الذاكرة', en: 'Save memory', icon: Brain, arg: (i) => s(i.key) },
  memory: { label: 'ذاكرة دائمة', en: 'Persistent memory', icon: Brain, arg: (i) => s(i.action) },
  publish_site: { label: 'نشر الموقع', en: 'Publish site', icon: Globe, arg: (i) => s(i.repo) },
  ask_user: { label: 'سؤال للمستخدم', en: 'User question', icon: CircleHelp },
  run_command: { label: 'أمر', en: 'Command', icon: SquareTerminal, arg: (i) => short(s(i.command), 90) },
  read_process_output: { label: 'قراءة مخرجات عملية', en: 'Read process output', icon: SquareTerminal, arg: (i) => s(i.id) },
  send_process_input: { label: 'إدخال لعملية', en: 'Send process input', icon: Keyboard, arg: (i) => short(s(i.input), 40) },
  stop_process: { label: 'إيقاف عملية', en: 'Stop process', icon: Square, arg: (i) => s(i.id) },
  list_processes: { label: 'العمليات', en: 'Processes', icon: Cpu },
  read_file: { label: 'قراءة', en: 'Read', icon: Code2, arg: (i, lang) => (Array.isArray(i.paths) ? `${i.paths.length}${lang === 'en' ? ' files' : ' ملفات'}` : s(i.path)) },
  verify_file: { label: 'إثبات ملف', en: 'Verify file', icon: ShieldCheck, arg: (i) => s(i.path) },
  write_file: { label: 'كتابة', en: 'Write', icon: FilePlus2, arg: (i) => s(i.path) },
  edit_file: { label: 'تعديل', en: 'Edit', icon: FilePen, arg: (i) => s(i.path) },
  delete_path: { label: 'حذف', en: 'Delete', icon: Trash2, arg: (i) => s(i.path) },
  move_path: { label: 'نقل', en: 'Move', icon: Move, arg: (i) => `${s(i.from)} ← ${s(i.to)}` },
  make_dir: { label: 'مجلد', en: 'New folder', icon: FolderPlus, arg: (i) => s(i.path) },
  list_dir: { label: 'استعراض', en: 'Browse', icon: FolderOpen, arg: (i) => s(i.path ?? '.') },
  glob: { label: 'بحث عن ملفات', en: 'Find files', icon: FileSearch, arg: (i) => s(i.pattern) },
  grep: { label: 'بحث في المحتوى', en: 'Search content', icon: Search, arg: (i) => s(i.pattern) },
  system_info: { label: 'فحص النظام', en: 'System info', icon: Cpu, arg: (i) => s(i.section) },
  free_port: { label: 'منفذ حر', en: 'Free port', icon: Cpu },
  web_search: { label: 'بحث في الويب', en: 'Web search', icon: Globe, arg: (i) => s(i.query) },
  web_fetch: { label: 'جلب صفحة', en: 'Fetch page', icon: Globe, arg: (i) => short(s(i.url), 60) },
  web_open: { label: 'فتح موقع', en: 'Open site', icon: Globe, arg: (i) => short(s(i.target), 60) },
  browser_nav: { label: 'تنقل رجوع/تقدم', en: 'Back/forward navigation', icon: Play, arg: (i, lang) => (i.dir === 'back' ? (lang === 'en' ? 'Back' : 'رجوع') : i.dir === 'forward' ? (lang === 'en' ? 'Forward' : 'تقدم') : s(i.dir)) },
  preview_open: { label: 'فتح المعاينة', en: 'Open preview', icon: Play, arg: (i) => (i.port ? `localhost:${i.port}` : s(i.url ?? i.path)) },
  preview_reload: { label: 'إعادة تحميل', en: 'Reload', icon: Play },
  preview_close: { label: 'إغلاق المعاينة', en: 'Close preview', icon: Eye },
  browser_screenshot: { label: 'لقطة شاشة', en: 'Screenshot', icon: Camera },
  browser_snapshot: { label: 'قراءة الصفحة', en: 'Read page', icon: Eye },
  browser_click: { label: 'نقر', en: 'Click', icon: MousePointerClick, arg: (i) => (i.text ? s(i.text) : i.ref != null ? `#${i.ref}` : s(i.selector ?? `${i.x},${i.y}`)) },
  browser_type: { label: 'كتابة في حقل', en: 'Type in field', icon: Keyboard, arg: (i) => short(s(i.value), 40) },
  browser_press: { label: 'ضغط مفتاح', en: 'Press key', icon: Keyboard, arg: (i) => s(i.key) },
  browser_scroll: { label: 'تمرير', en: 'Scroll', icon: Eye },
  browser_wait: { label: 'انتظار', en: 'Wait', icon: Eye },
  browser_console: { label: 'قراءة Console', en: 'Read console', icon: SquareTerminal },
  browser_resize: { label: 'تغيير الحجم', en: 'Resize', icon: Eye, arg: (i) => s(i.device) },
  browser_eval: { label: 'تنفيذ JS', en: 'Run JS', icon: Wand2, arg: (i) => short(s(i.js), 60) },
  browser_audit: { label: 'فحص شامل للصفحة', en: 'Full page audit', icon: Eye },
  browser_upload: { label: 'رفع ملف', en: 'Upload file', icon: Paperclip, arg: (i) => short(s(i.paths), 60) },
  visual_check: { label: 'فحص بصري شامل', en: 'Full visual check', icon: Camera },
  skill_read: { label: 'قراءة مهارة', en: 'Read skill', icon: Sparkles, arg: (i) => s(i.id) },
  skill_list: { label: 'فهرس المهارات', en: 'Skills index', icon: Sparkles },
  skill_save: { label: 'حفظ مهارة', en: 'Save skill', icon: Sparkles, arg: (i) => s(i.label || i.id) },
  skill_delete: { label: 'حذف مهارة', en: 'Delete skill', icon: Trash2, arg: (i) => s(i.id) },
  worktree_create: { label: 'نسخة عمل معزولة', en: 'Isolated worktree', icon: GitCommitHorizontal, arg: (i) => s(i.branch) },
  worktree_list: { label: 'نسخ العمل', en: 'Worktrees', icon: GitCommitHorizontal },
  worktree_remove: { label: 'إزالة نسخة عمل', en: 'Remove worktree', icon: Trash2, arg: (i) => s(i.path) },
  spawn_agent: {
    label: 'تشغيل وكيل',
    en: 'Run agent',
    icon: Bot,
    arg: (i, lang) => `${i.agent === 'execute' ? (lang === 'en' ? 'Execute agent' : 'وكيل تنفيذ') : (lang === 'en' ? 'Explore agent' : 'وكيل استكشاف')} · ${short(s(i.title || i.prompt), 60)}`
  },
  computer: {
    label: 'تحكم بسطح المكتب',
    en: 'Desktop control',
    icon: MousePointerClick,
    arg: (i, lang) => {
      const act = s(i.action)
      const cx = Array.isArray(i.coordinate) ? i.coordinate[0] : i.x
      const cy = Array.isArray(i.coordinate) ? i.coordinate[1] : i.y
      const pos = cx != null && cy != null ? `(${cx}, ${cy})` : ''
      const tgt = i.target ? `«${short(s(i.target), 28)}» ` : ''
      if (lang === 'en') {
        const map: Record<string, string> = {
          screenshot: 'desktop screenshot',
          inspect_ui: 'Scan interactive elements (UIA)',
          invoke_element: `Invoke ${tgt}${pos} (UIA, no cursor)`,
          set_value: `Set value ${tgt}${pos}: "${short(s(i.value ?? i.text), 30)}" (UIA)`,
          wait_for: `Wait for ${tgt}${s(i.condition || 'exists')}`,
          left_click: `Left click ${tgt}${pos}${i.text ? ` + type "${short(s(i.text), 24)}"` : ''}`,
          double_click: `Double click ${tgt}${pos}`,
          triple_click: `Triple click ${tgt}${pos}`,
          right_click: `Right click ${tgt}${pos}`,
          middle_click: `Middle click ${tgt}${pos}`,
          repeat_click: `Repeat click ×${s(i.repeat ?? i.amount ?? 3)} ${tgt}${pos}`,
          move_sequence: `Robot tour through ${Array.isArray(i.path) ? i.path.length : 0} points`,
          click_sequence: `Click ${Array.isArray(i.path) ? i.path.length : 0} points in sequence`,
          zoom: Array.isArray(i.regions) && i.regions.length >= 2 ? `Multi-region zoom ×${i.regions.length}` : 'Zoom region',
          mouse_move: `Move mouse ${tgt}${pos}`,
          left_click_drag: `Drag and drop to ${pos}`,
          type: `Type ${tgt}${pos}: "${short(s(i.text), 35)}"`,
          key: `Key: ${s(i.key || i.text)}${i.key && i.text && i.text !== i.key ? ` + type "${short(s(i.text), 24)}"` : ''}`,
          hold_key: `Hold key: ${s(i.key || i.text)}`,
          scroll: `Scroll ${s(i.direction || 'down')}`,
          wait: `Wait ${s(i.duration ?? 1)}s`,
          cursor_position: 'Read cursor position',
          clipboard_read: 'Read clipboard',
          clipboard_write: `Copy to clipboard: "${short(s(i.text), 30)}"`,
          batch: `Command chain (${Array.isArray(i.steps) ? i.steps.length : 0} steps)`,
          open_app: `Open app: ${s(i.app)}`,
          open_url: `Open URL: ${short(s(i.url), 40)}`,
          focus_window: `Focus: ${s(i.window_title || i.app)}`,
          list_windows: 'Open windows list',
          minimize_studio: 'Minimize studio for direct work',
          restore_studio: 'Show studio window'
        }
        return map[act] ?? `${act} ${tgt}${pos}`.trim()
      }
      const map: Record<string, string> = {
        screenshot: 'لقطة شاشة لسطح المكتب',
        inspect_ui: 'مسح العناصر التفاعلية (UIA)',
        invoke_element: `تفعيل ${tgt}${pos} مباشرة (UIA)`,
        set_value: `تعيين قيمة ${tgt}${pos}: «${short(s(i.value ?? i.text), 30)}»`,
        wait_for: `انتظار ${tgt}${s(i.condition || 'exists')}`,
        left_click: `نقر أيسر ${tgt}${pos}${i.text ? ` + كتابة «${short(s(i.text), 24)}»` : ''}`,
        double_click: `نقر مزدوج ${tgt}${pos}`,
        triple_click: `نقر ثلاثي ${tgt}${pos}`,
        right_click: `نقر أيمن ${tgt}${pos}`,
        middle_click: `نقر أوسط ${tgt}${pos}`,
        repeat_click: `نقر مكرر ×${s(i.repeat ?? i.amount ?? 3)} ${tgt}${pos}`,
        move_sequence: `جولة الروبوت عبر ${Array.isArray(i.path) ? i.path.length : 0} نقاط`,
        click_sequence: `نقر ${Array.isArray(i.path) ? i.path.length : 0} نقاط بالتتابع`,
        zoom: Array.isArray(i.regions) && i.regions.length >= 2 ? `تكبير متعدد المناطق ×${i.regions.length}` : 'تكبير منطقة',
        mouse_move: `تحريك الماوس ${tgt}${pos}`,
        left_click_drag: `سحب وإفلات إلى ${pos}`,
        type: `كتابة ${tgt}${pos}: «${short(s(i.text), 35)}»`,
        key: `مفتاح: ${s(i.key || i.text)}${i.key && i.text && i.text !== i.key ? ` + كتابة «${short(s(i.text), 24)}»` : ''}`,
        hold_key: `ضغط مطوّل: ${s(i.key || i.text)}`,
        scroll: `تمرير ${s(i.direction || 'down')}`,
        wait: `انتظار ${s(i.duration ?? 1)}ث`,
        cursor_position: 'قراءة موقع المؤشر',
        clipboard_read: 'قراءة الحافظة',
        clipboard_write: `نسخ للحافظة: «${short(s(i.text), 30)}»`,
        batch: `سلسلة أوامر (${Array.isArray(i.steps) ? i.steps.length : 0} خطوات)`,
        open_app: `فتح تطبيق: ${s(i.app)}`,
        open_url: `فتح رابط: ${short(s(i.url), 40)}`,
        focus_window: `التركيز على: ${s(i.window_title || i.app)}`,
        list_windows: 'قائمة النوافذ المفتوحة',
        minimize_studio: 'تصغير البرنامج للعمل المباشر',
        restore_studio: 'إظهار نافذة البرنامج'
      }
      return map[act] ?? `${act} ${tgt}${pos}`.trim()
    }
  },
  progress: {
    label: 'تحديث خطة العمل',
    en: 'Work plan update',
    icon: ListChecks,
    arg: (i, lang) => `${Array.isArray(i.done) ? i.done.length : 0}/${Array.isArray(i.plan) ? i.plan.length : 0}${lang === 'en' ? ' steps done' : ' خطوات منجزة'}`
  }
}

const CAT: Record<string, ToolCat> = {
  read_file: 'read', list_dir: 'read', list_projects: 'read', read_process_output: 'read', list_processes: 'read', skill_read: 'read', skill_list: 'read', verify_file: 'read',
  write_file: 'edit', edit_file: 'edit', delete_path: 'edit', move_path: 'edit', make_dir: 'edit', skill_save: 'edit', skill_delete: 'edit',
  grep: 'search', glob: 'search',
  run_command: 'shell', send_process_input: 'shell', stop_process: 'shell',
  web_search: 'web', web_fetch: 'web', web_open: 'web', publish_site: 'web',
  todo_write: 'plan',
  progress: 'plan',
  computer: 'agent',
  create_project: 'project', open_project: 'project', checkpoint: 'project', worktree_create: 'project', worktree_list: 'project', worktree_remove: 'project',
  memory_read: 'memory', memory_write: 'memory', memory: 'memory',
  system_info: 'system', free_port: 'system',
  spawn_agent: 'agent'
}

function toolCat(name: string): ToolCat {
  const direct = CAT[name]
  if (direct) return direct
  if (name.startsWith('preview_') || name.startsWith('browser_')) return 'preview'
  return 'other'
}

export function toolMeta(name: string, input: unknown, lang?: Lang | string | null): { label: string; icon: LucideIcon; arg: string; cat: ToolCat } {
  const l = langOf(lang)
  if (name === 'spawn_agent') {
    const raw = (input ?? {}) as Record<string, unknown>
    const isExec = raw.agent === 'execute'
    return {
      label: l === 'en' ? (isExec ? 'Execute agent' : 'Explore agent') : isExec ? 'وكيل التنفيذ' : 'وكيل الاستكشاف',
      icon: isExec ? Zap : Compass,
      arg: short(s(raw.title || raw.prompt), 65),
      cat: 'agent'
    }
  }
  const m = META[name] ?? { label: name, en: name, icon: Wand2 }
  let arg = ''
  try { arg = m.arg ? m.arg(input ?? {}, l) : '' } catch {}
  return { label: l === 'en' ? m.en : m.label, icon: m.icon, arg, cat: toolCat(name) }
}

export interface SearchSource {
  n: number
  title: string
  url: string
  domain: string
  snippet: string
}

const HEAD = /^(\d+)\.\s+(.+)$/

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url.slice(0, 48)
  }
}

export function parseSearchSources(output: string): SearchSource[] {
  const out: SearchSource[] = []
  let current: SearchSource | null = null
  for (const raw of output.split('\n')) {
    if (!raw.trim()) continue
    const head = HEAD.exec(raw)
    if (head) {
      current = { n: Number(head[1]), title: head[2].trim(), url: '', domain: '', snippet: '' }
      out.push(current)
      continue
    }
    if (!current) continue
    const line = raw.trim()
    if (!current.url && /^https?:\/\//i.test(line)) {
      current.url = line
      current.domain = domainOf(line)
      continue
    }
    if (!current.snippet) current.snippet = line
  }
  return out.filter((s) => s.url)
}
