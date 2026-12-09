import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'fs'
import { basename, join } from 'path'
import type { SkillInfo } from '@shared/types'
import { log } from '../logger'
import { errMsg } from '../util/index'

export type Skill = SkillInfo

const ID_RE = /^[a-z0-9][a-z0-9._-]*$/i
const SKILL_READ_CAP = 512 * 1024

function readSkillHead(file: string): string {
  const fd = openSync(file, 'r')
  try {
    const buf = Buffer.alloc(SKILL_READ_CAP)
    return buf.subarray(0, readSync(fd, buf, 0, buf.length, 0)).toString('utf8')
  } finally {
    closeSync(fd)
  }
}

function writeSkillAtomic(dir: string, id: string, content: string): void {
  const target = join(dir, `${id}.md`)
  const tmp = `${target}.tmp-${process.pid}`
  writeFileSync(tmp, content, 'utf8')
  renameSync(tmp, target)
}

function sanitizeSkillId(raw: string): string {
  const clean = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return clean || `skill-${Date.now().toString(36)}`
}

function parseSkill(id: string, raw: string): Skill {
  const text = String(raw ?? '')
  const label = /^#\s+(.+)$/m.exec(text)?.[1]?.trim() || id
  const labelAr = /^#ar:?\s+(.+)$/m.exec(text)?.[1]?.trim()
  const quoted = /^>\s+(.+)$/m.exec(text)?.[1]?.trim()
  const quotedAr = /^>ar:?\s+(.+)$/m.exec(text)?.[1]?.trim()
  const firstLine = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith('#') && !l.startsWith('>'))
  const description = (quoted || firstLine || '').slice(0, 160)
  const skill: Skill = {
    id,
    label,
    description,
    content: text,
    isDefault: id in DEFAULT_SKILL_FILES
  }
  if (labelAr) skill.labelAr = labelAr
  if (quotedAr) skill.descriptionAr = quotedAr.slice(0, 160)
  return skill
}

function stripSkillHead(body: string): string {
  const lines = String(body ?? '').replace(/\r/g, '').split('\n')
  let i = 0
  while (i < lines.length && (/^\s*(#ar:?|#|>ar:?|>)(\s|$)/.test(lines[i]) || !lines[i].trim())) i++
  return lines.slice(i).join('\n').trim()
}

function formatSkillMarkdown(input: { label: string; labelAr?: string; description: string; descriptionAr?: string; content: string }): string {
  const body = stripSkillHead(input.content)
  const title = String(input.label ?? '').trim() || 'Custom Skill'
  const titleAr = String(input.labelAr ?? '').trim()
  const desc = String(input.description ?? '').trim()
  const descAr = String(input.descriptionAr ?? '').trim()
  const head = [`# ${title}`, ...(titleAr ? [`#ar ${titleAr}`] : []), ...(desc ? [`> ${desc}`] : []), ...(descAr ? [`>ar ${descAr}`] : [])].join('\n')
  return `${head}\n\n${body}\n`
}

export function ensureSkillsDir(dir: string, seed: Record<string, string> = DEFAULT_SKILL_FILES): string {
  mkdirSync(dir, { recursive: true })
  const LEGACY_DEFAULTS = ['landing-rtl.md', 'dashboard-react.md', 'game-canvas.md', 'api-node.md', 'python-tool.md']
  for (const legacy of LEGACY_DEFAULTS) {
    try {
      const p = join(dir, legacy)
      const low = legacy.toLowerCase()
      if (existsSync(p) && seed[low.replace(/\.md$/, '')] === undefined) unlinkSync(p)
    } catch (e) {
      log.warn('تعذّر تنظيف مهارة قديمة', errMsg(e))
    }
  }
  let files: string[] = []
  try {
    files = readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.md'))
  } catch (e) {
    log.warn('تعذّرت قراءة مجلد المهارات', errMsg(e))
    files = []
  }
  if (!files.length) {
    for (const [id, content] of Object.entries(seed)) {
      try {
        writeFileSync(join(dir, `${id}.md`), content, 'utf8')
      } catch (e) {
        log.warn('تعذّرت كتابة مهارة افتراضية', errMsg(e))
      }
    }
  } else if (!files.some((f) => f.toLowerCase() === 'skill-creator.md') && seed['skill-creator']) {
    try {
      writeFileSync(join(dir, 'skill-creator.md'), seed['skill-creator'], 'utf8')
    } catch (e) {
      log.warn('تعذّرت كتابة مهارة صانع المهارات', errMsg(e))
    }
  }
  return dir
}

export function listSkills(dir: string): Skill[] {
  let files: string[] = []
  try {
    files = readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.md'))
  } catch (e) {
    log.warn('تعذّرت قراءة مجلد المهارات', errMsg(e))
    return []
  }
  const out: Skill[] = []
  for (const f of files.sort()) {
    const id = f.replace(/\.md$/i, '')
    if (!ID_RE.test(id)) continue
    try {
      out.push(parseSkill(id, readSkillHead(join(dir, f))))
    } catch (e) {
      log.warn(`تجاوز ملف مهارة تالف: ${f}`, errMsg(e))
    }
  }
  return out.sort((a, b) => {
    if (a.id === 'skill-creator') return -1
    if (b.id === 'skill-creator') return 1
    return a.id.localeCompare(b.id)
  })
}

export function getSkill(dir: string, id: string): Skill | undefined {
  const key = String(id ?? '').trim()
  if (!ID_RE.test(key)) return undefined
  const file = join(dir, `${key}.md`)
  if (!existsSync(file)) return undefined
  try {
    return parseSkill(key, readSkillHead(file))
  } catch (e) {
    log.warn(`تعذّرت قراءة المهارة ${key}`, errMsg(e))
    return undefined
  }
}

export function saveSkill(dir: string, input: { id: string; label?: string; labelAr?: string; description?: string; descriptionAr?: string; content: string }): Skill {
  mkdirSync(dir, { recursive: true })
  const id = sanitizeSkillId(input.id || input.label || 'custom-skill')
  const md = formatSkillMarkdown({
    label: input.label || id,
    labelAr: input.labelAr || '',
    description: input.description || '',
    descriptionAr: input.descriptionAr || '',
    content: input.content
  })
  writeSkillAtomic(dir, id, md)
  return parseSkill(id, md)
}

export function importSkillFile(dir: string, file: string): Skill {
  mkdirSync(dir, { recursive: true })
  const raw = readFileSync(file, 'utf8').replace(/\r/g, '')
  const base = sanitizeSkillId(basename(file).replace(/\.(md|markdown|txt)$/i, ''))
  let id = base
  for (let n = 2; existsSync(join(dir, `${id}.md`)); n++) id = `${base.slice(0, 52)}-${n}`
  writeSkillAtomic(dir, id, raw.endsWith('\n') ? raw : raw + '\n')
  return parseSkill(id, raw)
}

export function deleteSkill(dir: string, id: string): boolean {
  const key = String(id ?? '').trim()
  if (!ID_RE.test(key)) return false
  const file = join(dir, `${key}.md`)
  if (!existsSync(file)) return false
  try {
    unlinkSync(file)
    return true
  } catch (e) {
    log.warn(`تعذّر حذف المهارة ${key}`, errMsg(e))
    return false
  }
}

export const DEFAULT_SKILL_FILES: Record<string, string> = {
  'skill-creator': `# Skill Creator
#ar صانع المهارات
> Create or update reusable skills. Use when the user asks for a new skill, playbook, or domain guide — or to edit an existing one.
>ar أنشئ مهارات قابلة لإعادة الاستخدام أو حدّثها عندما يطلب المستخدم مهارة جديدة أو دليل عمل.

- Trigger: user wants a new reusable skill, or says "create / convert / edit / update skill". Do not trigger for one-off tasks — skills are reusable guides, never single answers.
- Scope: one skill per run. For multiple skills, repeat the full process serially — validate each one before starting the next. Never invent capabilities the app does not have.

- Language: guide body is English only; display metadata is bilingual — {id, label, description} in English plus optional {labelAr, descriptionAr} shown in the Arabic UI. Ask the user for Arabic names when the UI language is Arabic; never translate blindly.

- Naming:
  - \`id\`: English kebab-case, max 60 chars, verb-noun form (e.g. \`pdf-merge\`, \`api-tester\`, \`rtl-landing\`). Never rename an existing \`id\`.
  - \`label\`: 2–4 word professional English title, Title Case, no hype words ("ultimate", "super", "best").
  - \`labelAr\`: short Arabic title shown in the Arabic UI.
  - \`description\`: one line, third-person, English — state WHEN the skill applies, not what it is (e.g. "Use when the app must merge PDFs or extract form fields."). Start with "Use when".
  - \`descriptionAr\`: same rule in Arabic, starting with "يُستخدم عندما".

- Workflow:
  1. Clarify first: ask what the skill must do, 2–3 trigger phrases, and one concrete example. Maximum 3 questions, most important first — never overwhelm in one message. Do not write content before answers arrive.
  2. Plan: list the reusable contents the skill needs (procedures, reference material, templates, quality gates). Separate core knowledge (goes in body) from project-specific detail (stays out — reference \`read_file\` / \`list_dir\` instead).
  3. Draft the body: Purpose (2 lines max), When to use (trigger bullets), Steps (numbered, imperative verb-first: "Run…", "Verify…", "Save…"), Tools (only real NT Studio tools with exact names), Quality gates (verifiable checks). Short bullets, no paragraphs, no filler, no second person.
  4. Verify every tool name and path before saving — a skill referencing a nonexistent tool is a failed skill. Re-read the draft once for dead steps, duplicated info, placeholders, TODOs, and fake data; delete all of them.
  5. Save: call \`skill_save\` with \`{id, label, description, content}\` plus \`labelAr\` / \`descriptionAr\` when the user gives Arabic names, then confirm via \`skill_list\` and show the user the saved summary.
  6. Iterate: after real use, note where the agent struggled and update the content — test again.

- Content rules:
  - Markdown only: start with \`# {label}\` title (optional \`#ar {labelAr}\` next line), then \`> {description}\` quote line (optional \`>ar {descriptionAr}\` next line).
  - Fixed sections in this order: Purpose, When to use, Steps, Tools, Quality gates. No extra sections.
  - Reference only real NT Studio tools: \`read_file\`, \`write_file\`, \`edit_file\`, \`list_dir\`, \`glob\`, \`grep\`, \`run_command\`, \`preview_open\`, \`visual_check\`, \`browser_snapshot\`, \`computer\`, \`web_search\`, \`web_fetch\`, \`skill_read\`, \`skill_list\`. Never invent tool names or parameters.
  - Keep the body under 800 words. Concrete commands and paths beat abstract advice. Every step must be executable on first use with no missing context.

- Anti-patterns (reject these in every draft):
  - Vague steps ("optimize the code", "handle errors properly") with no concrete action.
  - Asking the user for information the agent can read itself via \`read_file\`, \`list_dir\`, or \`glob\`.
  - Duplicating the same instruction in two sections.
  - Promising results ("guaranteed pixel-perfect") instead of verifiable checks.

- Edit existing skill:
  - Read the current file first via \`skill_read\` before changing anything.
  - Change only what the user asked — keep style and structure consistent.
  - Never rename the \`id\`: renaming requires creating a new skill.

- Quality gate (all must hold before saving):
  - A new agent reading only this skill can perform the task with zero follow-up questions.
  - Every tool name and file path in the body is real and correctly spelled.
  - Title, description, and body agree with each other — no contradictions.
  - No placeholders, no TODOs, no fake data, no hype words.`
}
