import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync, appendFileSync } from 'fs'
import { readdir, readFile, stat } from 'fs/promises'
import { basename, join, relative } from 'path'
import type { ProjectInfo } from '@shared/types'
import { db } from '../store/db'
import { getSettings } from '../store/providers'
import { redact } from '../logger'
import { commitMessageArgs, exec, safeCommitMessage, slugify, uid, type ExecResult } from '../util/index'

export interface GitOutcome { code: number; text: string }

const gitFailure = (prefix: string, r: ExecResult): GitOutcome => ({
  code: r.code,
  text: `${prefix}: ${redact((r.stderr || r.stdout).trim()).slice(0, 300)}`
})

const GIT_ID = ['-c', 'user.name=NT Studio', '-c', 'user.email=agent@nt.local']

const AGENT_CACHE_TTL_MS = 3000

interface AgentFileEntry { text: string; mtimeMs: number; at: number }
const agentFileCache = new Map<string, AgentFileEntry>()

export function ensureRoot(): string {
  const root = getSettings().workspaceRoot
  mkdirSync(root, { recursive: true })
  return root
}

export const listProjects = (): ProjectInfo[] =>
  db().all<ProjectInfo>('projects').sort((a, b) => b.updatedAt - a.updatedAt)

let projectListCache: { list: ProjectInfo[]; at: number } | null = null

const invalidateProjectList = () => { projectListCache = null }

export function cachedProjectList(): ProjectInfo[] {
  const now = Date.now()
  if (projectListCache && now - projectListCache.at < AGENT_CACHE_TTL_MS) return projectListCache.list
  const list = listProjects()
  projectListCache = { list, at: now }
  return list
}

export const getProject = (id: string) => db().get<ProjectInfo>('projects', id)
export const findBySlug = (slug: string) => listProjects().find((p) => p.slug === slug || p.name === slug)

export function touchProject(id: string) {
  const p = getProject(id)
  if (p) db().put('projects', id, { ...p, updatedAt: Date.now() })
  invalidateProjectList()
}

export function deleteProject(id: string): { removed: boolean } {
  if (!getProject(id)) return { removed: false }
  db().del('projects', id)
  invalidateProjectList()
  return { removed: true }
}

export function importProject(dir: string): ProjectInfo {
  const known = listProjects().find((p) => p.dir === dir)
  if (known) return known
  const name = basename(dir) || dir
  mkdirSync(join(dir, '.agent'), { recursive: true })
  const now = Date.now()
  const project: ProjectInfo = { id: uid('prj_'), slug: slugify(name), name, description: '', stack: '', dir, createdAt: now, updatedAt: now }
  db().put('projects', project.id, project)
  invalidateProjectList()
  return project
}

async function hasGit(): Promise<boolean> {
  return (await exec('git', ['--version'], { shell: process.platform === 'win32' })).code === 0
}

export async function createProject(input: { name: string; slug?: string; description: string; stack: string }): Promise<{ project: ProjectInfo; git: boolean }> {
  const root = ensureRoot()
  const base = slugify(input.slug || input.name)
  let slug = base
  for (let i = 2; existsSync(join(root, slug)); i++) slug = `${base}-${i}`
  const dir = join(root, slug)
  mkdirSync(join(dir, '.agent'), { recursive: true })
  const now = Date.now()
  const project: ProjectInfo = { id: uid('prj_'), slug, name: input.name, description: input.description, stack: input.stack, dir, createdAt: now, updatedAt: now }

  writeFileSync(
    join(dir, '.agent', 'PROJECT.md'),
    `# ${input.name}\n\n## الوصف\n${input.description}\n\n## المكدس التقني\n${input.stack}\n\n## هوية التصميم\n(تُملأ قبل كتابة الواجهة: الألوان، الخطوط، فكرة التخطيط)\n\n## القرارات\n- ${new Date().toISOString().slice(0, 10)}: بدء المشروع.\n\n## طريقة التشغيل\n(تُملأ بعد أول تشغيل ناجح)\n`
  )
  writeFileSync(join(dir, '.agent', 'TODO.md'), '# المهام\n\n(لا مهام بعد)\n')
  writeFileSync(join(dir, '.agent', 'memory.json'), JSON.stringify({ facts: {} }, null, 2))
  writeFileSync(join(dir, '.agent', 'log.jsonl'), '')
  writeFileSync(join(dir, '.gitignore'), 'node_modules\ndist\nbuild\n.next\n__pycache__\n.venv\n.env\n.agent/log.jsonl\n')

  let git = false
  if (await hasGit()) {
    const sh = process.platform === 'win32'
    const a = await exec('git', ['init', '-q'], { cwd: dir, shell: sh })
    if (a.code === 0) {
      await exec('git', ['add', '-A'], { cwd: dir, shell: sh })
      await exec('git', [...GIT_ID, 'commit', '-q', '-m', safeCommitMessage('بداية المشروع')], { cwd: dir, shell: sh })
      git = true
    }
  }
  db().put('projects', project.id, project)
  invalidateProjectList()
  return { project, git }
}

export async function checkpoint(dir: string, message: string): Promise<GitOutcome> {
  if (!(await hasGit())) return { code: 1, text: 'Git غير مثبّت؛ لم تُنشأ نقطة استرجاع (ثبّته بـ winget install Git.Git)' }
  const sh = process.platform === 'win32'
  if (!existsSync(join(dir, '.git'))) {
    const init = await exec('git', ['init', '-q'], { cwd: dir, shell: sh })
    if (init.code !== 0) return gitFailure('تعذّر تهيئة Git', init)
  }
  if (!existsSync(join(dir, '.gitignore'))) {
    try {
      writeFileSync(join(dir, '.gitignore'), 'node_modules\ndist\nbuild\n.next\n__pycache__\n.venv\n.env\n.agent/log.jsonl\n')
    } catch {}
  }
  const add = await exec('git', ['add', '-A'], { cwd: dir, shell: sh })
  if (add.code !== 0) return gitFailure('تعذّر إضافة الملفات', add)
  const st = await exec('git', ['status', '--porcelain'], { cwd: dir, shell: sh })
  if (st.code !== 0) return gitFailure('تعذّر قراءة الحالة', st)
  if (!st.stdout.trim()) return { code: 0, text: 'لا تغييرات جديدة منذ آخر نقطة.' }
  const msg = commitMessageArgs(message)
  const r = await exec('git', [...GIT_ID, 'commit', '-q', ...msg.args], { cwd: dir, shell: sh })
  msg.cleanup?.()
  return r.code === 0 ? { code: 0, text: `✓ نقطة استرجاع: ${message}` } : gitFailure('تعذّر إنشاء نقطة', r)
}

export async function createWorktree(projectDir: string, branch: string): Promise<GitOutcome> {
  const sh = process.platform === 'win32'
  if (!existsSync(join(projectDir, '.git'))) return { code: 1, text: 'المشروع ليس مستودع git — لا يمكن إنشاء worktree.' }
  const slug = slugify(branch).slice(0, 30)
  const wtDir = join(projectDir, '..', `${slug}-wt`)
  if (existsSync(wtDir)) return { code: 1, text: `المجلد موجود بالفعل: ${wtDir}` }
  const r = await exec('git', ['worktree', 'add', '-b', slug, wtDir, 'HEAD'], { cwd: projectDir, shell: sh })
  if (r.code !== 0) return gitFailure('فشل إنشاء worktree', r)
  return { code: 0, text: `✓ worktree: ${wtDir} (branch: ${slug})` }
}

export async function listWorktrees(projectDir: string): Promise<GitOutcome> {
  const sh = process.platform === 'win32'
  const r = await exec('git', ['worktree', 'list', '--porcelain'], { cwd: projectDir, shell: sh })
  if (r.code !== 0) return gitFailure('لا worktrees أو ليس مستودع git', r)
  return { code: 0, text: r.stdout.trim() || 'لا worktrees.' }
}

export async function removeWorktree(projectDir: string, wtDir: string): Promise<GitOutcome> {
  const sh = process.platform === 'win32'
  const r = await exec('git', ['worktree', 'remove', wtDir, '--force'], { cwd: projectDir, shell: sh })
  return r.code === 0 ? { code: 0, text: `✓ أُزيل worktree: ${wtDir}` } : gitFailure('فشل', r)
}

async function backupWorkingTree(dir: string, sh: boolean): Promise<{ branch: string } | { error: GitOutcome }> {
  const add = await exec('git', ['add', '-A'], { cwd: dir, shell: sh })
  if (add.code !== 0) return { error: gitFailure('تعذّر تجهيز نسخة الأمان قبل التراجع', add) }
  const tree = await exec('git', ['write-tree'], { cwd: dir, shell: sh })
  if (tree.code !== 0) return { error: gitFailure('تعذّر تجهيز نسخة الأمان قبل التراجع', tree) }
  const branch = `nt-backup-${Date.now().toString(36)}`
  const commit = await exec('git', [...GIT_ID, 'commit-tree', tree.stdout.trim(), '-p', 'HEAD', '-m', `NT Studio backup before undo: ${branch}`], { cwd: dir, shell: sh })
  if (commit.code !== 0) return { error: gitFailure('تعذّر إنشاء نسخة الأمان قبل التراجع', commit) }
  const br = await exec('git', ['branch', branch, commit.stdout.trim()], { cwd: dir, shell: sh })
  if (br.code !== 0) return { error: gitFailure('تعذّر تثبيت نسخة الأمان قبل التراجع', br) }
  return { branch }
}

export async function undoLast(dir: string): Promise<GitOutcome> {
  const sh = process.platform === 'win32'
  if (!existsSync(join(dir, '.git'))) return { code: 1, text: 'لا يوجد Git في هذا المشروع.' }
  const head = await exec('git', ['rev-parse', '--verify', 'HEAD'], { cwd: dir, shell: sh })
  if (head.code !== 0) return { code: 1, text: 'لا توجد نقطة استرجاع بعد (المستودع بلا أي commit).' }
  const st = await exec('git', ['status', '--porcelain'], { cwd: dir, shell: sh })
  if (st.code !== 0) return gitFailure('تعذّر قراءة الحالة', st)
  if (st.stdout.trim()) {
    const backup = await backupWorkingTree(dir, sh)
    if ('error' in backup) return backup.error
    const reset = await exec('git', ['reset', '--hard', 'HEAD'], { cwd: dir, shell: sh })
    if (reset.code !== 0) return gitFailure('تعذّر الرجوع إلى نقطة الاسترجاع', reset)
    const clean = await exec('git', ['clean', '-fd', '-e', '.agent'], { cwd: dir, shell: sh })
    if (clean.code !== 0) return gitFailure('تعذّر تنظيف الملفات غير المتتبعة', clean)
    return { code: 0, text: `أُعيد المشروع إلى آخر نقطة استرجاع. (نسخة أمان كاملة: ${backup.branch})` }
  }
  const cnt = await exec('git', ['rev-list', '--count', 'HEAD'], { cwd: dir, shell: sh })
  if (cnt.code !== 0) return gitFailure('تعذّر عدّ النقاط', cnt)
  if (parseInt(cnt.stdout) <= 1) return { code: 1, text: 'لا توجد نقطة أقدم للرجوع إليها.' }
  const backup = `nt-backup-${Date.now().toString(36)}`
  const bb = await exec('git', ['branch', backup], { cwd: dir, shell: sh })
  if (bb.code !== 0) return gitFailure('تعذّر إنشاء نسخة أمان قبل التراجع', bb)
  const back = await exec('git', ['reset', '--hard', 'HEAD~1'], { cwd: dir, shell: sh })
  if (back.code !== 0) return gitFailure('تعذّر الرجوع إلى النقطة السابقة', back)
  return { code: 0, text: `رُجع إلى النقطة السابقة. (نسخة أمان: ${backup})` }
}

export function readAgentFile(dir: string, name: string, max = 6000): string {
  const key = `${dir}|${name}|${max}`
  const hit = agentFileCache.get(key)
  const now = Date.now()
  if (hit && now - hit.at < AGENT_CACHE_TTL_MS) {
    try {
      if (statSync(join(dir, '.agent', name)).mtimeMs === hit.mtimeMs) return hit.text
    } catch {}
  }
  try {
    const f = join(dir, '.agent', name)
    const mtimeMs = statSync(f).mtimeMs
    const t = readFileSync(f, 'utf8')
    const text = t.length > max ? t.slice(0, max) + '\n[... مقتطع ...]' : t
    agentFileCache.set(key, { text, mtimeMs, at: now })
    return text
  } catch {
    return ''
  }
}

function logToolCall(dir: string, entry: Record<string, unknown>) {
  try {
    appendFileSync(join(dir, '.agent', 'log.jsonl'), redact(JSON.stringify({ ts: new Date().toISOString(), ...entry })) + '\n')
  } catch {}
}

export function logToolCallTrimmed(dir: string, entry: Record<string, unknown>) {
  logToolCall(dir, entry)
  try {
    const f = join(dir, '.agent', 'log.jsonl')
    const st = statSync(f)
    if (st.size > 2_000_000) {
      const keep = readFileSync(f, 'utf8').split('\n').slice(-2000).join('\n')
      writeFileSync(f, keep)
    }
  } catch {}
}

export function writeTodoFile(dir: string, items: { text: string; status: string }[]): boolean {
  const mark = (s: string) => (s === 'done' ? '[x]' : s === 'doing' ? '[~]' : s === 'blocked' ? '[!]' : '[ ]')
  try {
    writeFileSync(join(dir, '.agent', 'TODO.md'), '# المهام\n\n' + items.map((i) => `- ${mark(i.status)} ${i.text}`).join('\n') + '\n')
    for (const k of [...agentFileCache.keys()]) if (k.startsWith(`${dir}|TODO.md|`)) agentFileCache.delete(k)
    return true
  } catch {
    return false
  }
}

export const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'out', '__pycache__', '.venv', 'venv', '.cache', 'coverage', '.turbo', '.agent', 'target', '.idea', '.vscode'])

export async function* walkAsync(dir: string, max = 5000, signal?: AbortSignal): AsyncGenerator<string> {
  let n = 0
  const queue = [dir]
  while (queue.length) {
    if (signal?.aborted) return
    const d = queue.shift()!
    let ents: import('fs').Dirent[]
    try { ents = await readdir(d, { withFileTypes: true }) } catch { continue }
    ents.sort((a, b) => a.name.localeCompare(b.name))
    for (const e of ents) {
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) queue.push(join(d, e.name))
      } else if (++n <= max) yield join(d, e.name)
      else return
    }
  }
}

const CODE_EXT = /\.(tsx?|jsx?|mjs|cjs|py|vue|svelte|go|rs|css|html)$/i

const SYMBOL_RE = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?|class|interface|type|enum|def)\s+([A-Za-z_$][\w$]*)|^export\s+(?:const|let)\s+([A-Za-z_$][\w$]*)/gm
const SYMBOL_CAP = 4000
const symbolCache = new Map<string, { mtimeMs: number; size: number; syms: string[] }>()

async function symbolsOf(f: string, mtimeMs: number, size: number): Promise<string[]> {
  const hit = symbolCache.get(f)
  if (hit && hit.mtimeMs === mtimeMs && hit.size === size) return hit.syms
  const src = await readFile(f, 'utf8')
  const syms: string[] = []
  let m: RegExpExecArray | null
  SYMBOL_RE.lastIndex = 0
  while ((m = SYMBOL_RE.exec(src)) && syms.length < 12) syms.push(m[1] || m[2])
  if (symbolCache.size >= SYMBOL_CAP) symbolCache.clear()
  symbolCache.set(f, { mtimeMs, size, syms })
  return syms
}

let repoCache: { dir: string; budget: number; map: string; at: number; rootMtimeMs: number } | null = null
let repoDirty = true

export const invalidateRepoMap = () => { repoDirty = true; agentFileCache.clear(); projectListCache = null }

export async function repoMapAsync(dir: string, budget = 5000): Promise<string> {
  if (!existsSync(dir)) return ''
  const now = Date.now()
  if (!repoDirty && repoCache && repoCache.dir === dir && repoCache.budget === budget && now - repoCache.at < AGENT_CACHE_TTL_MS) {
    try {
      if (statSync(dir).mtimeMs === repoCache.rootMtimeMs) return repoCache.map
    } catch {}
  }
  const map = await buildRepoMapAsync(dir, budget)
  let rootMtimeMs = 0
  try { rootMtimeMs = statSync(dir).mtimeMs } catch {}
  repoCache = { dir, budget, map, at: now, rootMtimeMs }
  repoDirty = false
  return map
}

async function buildRepoMapAsync(dir: string, budget: number): Promise<string> {
  const lines: string[] = []
  let used = 0
  for await (const f of walkAsync(dir, 400)) {
    const rel = relative(dir, f).replace(/\\/g, '/')
    let line = rel
    try {
      const st = await stat(f)
      if (CODE_EXT.test(f) && st.size < 200_000 && !/\.(css|html)$/i.test(f)) {
        const syms = await symbolsOf(f, st.mtimeMs, st.size)
        if (syms.length) line += `  ‹${syms.join(', ')}›`
      }
    } catch {}
    if (used + line.length > budget) { lines.push('… (باقي الملفات مقتطع، استخدم glob/list_dir)'); break }
    lines.push(line)
    used += line.length + 1
  }
  return lines.join('\n')
}
