import type { FileDiff, ModelInfo, Phase, ProjectInfo, Settings, TodoItem } from '@shared/types'
import type { ImageData } from '../providers/types'
import type { GitOutcome } from '../workspace/projects'

export interface ToolResult {
  content: string
  isError?: boolean
  images?: ImageData[]
  diff?: FileDiff
}

export interface ToolContext {
  sessionId: string
  callId?: string
  signal: AbortSignal
  vision: boolean
  project(): ProjectInfo | null
  cwd(): string
  model(): ModelInfo
  bind(p: ProjectInfo): void
  ask(question: string, options?: string[]): Promise<string>
  plan(): TodoItem[]
  setPlan(items: TodoItem[]): void
  setPhase(p: Phase, label?: string): void
  settings(): Settings
}

export interface Tool {
  name: string
  description: string
  schema: Record<string, unknown>
  parallel?: boolean
  phase?: Phase
  run(input: any, ctx: ToolContext): Promise<ToolResult>
}

export const ok = (content: string, images?: ImageData[], diff?: FileDiff): ToolResult => ({ content, images, diff })
export const fail = (content: string): ToolResult => ({ content, isError: true })
export const gitResult = (r: GitOutcome): ToolResult => (r.code === 0 ? ok(r.text) : fail(r.text))

type Prop = { type: string; description?: string; enum?: string[]; items?: unknown; properties?: unknown; minimum?: number; maximum?: number; minItems?: number; maxItems?: number; minLength?: number; maxLength?: number }

export function schema(props: Record<string, Prop>, required: string[] = []) {
  return { type: 'object', properties: props, required, additionalProperties: false }
}

type SchemaProp = {
  type?: string | string[]
  description?: string
  enum?: unknown[]
  items?: SchemaProp
  properties?: Record<string, SchemaProp>
  required?: string[]
  additionalProperties?: boolean
  minimum?: number
  maximum?: number
  minItems?: number
  maxItems?: number
  minLength?: number
  maxLength?: number
}

type Issue = { path: string; line: string }

const kindOf = (v: unknown): string => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v)
const isObject = (v: unknown): v is Record<string, unknown> => kindOf(v) === 'object'
const rootOf = (path: string) => path.split(/[.[]/, 1)[0]
const NUMERIC_STRING = (v: unknown): boolean => typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v))
const typeMatches = (v: unknown, t: string) =>
  t === 'integer'
    ? (typeof v === 'number' || NUMERIC_STRING(v)) && Number.isInteger(Number(v))
    : t === 'number'
      ? typeof v === 'number' || NUMERIC_STRING(v)
      : kindOf(v) === t

const propType = (p: SchemaProp | undefined): string => {
  const t = p?.type
  return Array.isArray(t) ? t.join('|') : (t ?? 'any')
}

function exampleValue(p: unknown, depth = 0): unknown {
  if (depth > 3) return '…'
  const sp = (p ?? {}) as SchemaProp
  const t = Array.isArray(sp.type) ? sp.type[0] : sp.type
  if (t === 'array') {
    const el = sp.items ? exampleValue(sp.items, depth + 1) : ''
    return el === '' ? [] : [el]
  }
  if (t === 'object' || (sp.properties && !t)) {
    const props = (sp.properties ?? {}) as Record<string, unknown>
    return Object.fromEntries(Object.entries(props).map(([k, v]) => [k, exampleValue(v, depth + 1)]))
  }
  if (t === 'number' || t === 'integer') return 0
  if (t === 'boolean') return false
  if (Array.isArray(sp.enum) && sp.enum.length) return sp.enum[0]
  return '<نص>'
}

function valueIssues(path: string, v: unknown, p: SchemaProp): Issue[] {
  const at = (text: string): Issue[] => [{ path, line: `- ${path}: ${text}` }]
  const types: string[] = p.type === undefined ? [] : Array.isArray(p.type) ? p.type : [p.type]
  if (types.length && !types.some((t) => typeMatches(v, t)))
    return at(`يجب أن يكون ${types.join('|')} لا ${kindOf(v)}، مثال: ${JSON.stringify(exampleValue(p))}`)
  if (p.enum && !p.enum.includes(v))
    return at(`القيمة ${JSON.stringify(v)} غير مسموحة، المسموح: ${p.enum.map((e) => JSON.stringify(e)).join(' | ')}`)
  if (typeof v === 'number' || NUMERIC_STRING(v)) {
    const n = Number(v)
    if (p.minimum !== undefined && n < p.minimum) return at(`القيمة ${n} أصغر من الحد الأدنى ${p.minimum}`)
    if (p.maximum !== undefined && n > p.maximum) return at(`القيمة ${n} أكبر من الحد الأقصى ${p.maximum}`)
  }
  if (Array.isArray(v)) {
    if (p.minItems !== undefined && v.length < p.minItems) return at(`القائمة أقصر من الحد الأدنى ${p.minItems} عنصراً`)
    if (p.maxItems !== undefined && v.length > p.maxItems) return at(`القائمة أطول من الحد الأقصى ${p.maxItems} عنصراً`)
  }
  if (typeof v === 'string') {
    if (p.minLength !== undefined && v.length < p.minLength) return at(`النص أقصر من الحد الأدنى ${p.minLength} حرفاً`)
    if (p.maxLength !== undefined && v.length > p.maxLength) return at(`النص أطول من الحد الأقصى ${p.maxLength} حرفاً`)
  }
  const items = p.items
  if (Array.isArray(v) && items) return v.flatMap((el, k) => valueIssues(`${path}[${k}]`, el, items))
  if (isObject(v)) return objectIssues(path, v, p)
  return []
}

function objectIssues(prefix: string, src: Record<string, unknown>, s: SchemaProp): Issue[] {
  const props: Record<string, SchemaProp> = s.properties ?? {}
  const known = Object.keys(props)
  const at = (k: string) => (prefix ? `${prefix}.${k}` : k)
  const issues: Issue[] = []
  for (const k of s.required ?? []) {
    const p: SchemaProp | undefined = props[k]
    const desc = p?.description ? ` — ${p.description.split('\n')[0]}` : ''
    const v = src[k]
    if (v === undefined || v === null) {
      issues.push({ path: at(k), line: `- ${at(k)}: ${propType(p)}${desc}` })
      continue
    }
    const types = p?.type === undefined ? [] : Array.isArray(p.type) ? p.type : [p.type]
    if (typeof v === 'string' && v.trim() === '' && (types.length === 0 || types.includes('string')))
      issues.push({ path: at(k), line: `- ${at(k)}: قيمة فارغة لـ ${propType(p)}${desc}` })
  }
  for (const k of known) {
    const v = src[k]
    if (v !== undefined && v !== null) issues.push(...valueIssues(at(k), v, props[k]))
  }
  if (s.additionalProperties === false)
    for (const k of Object.keys(src))
      if (!known.includes(k)) issues.push({ path: at(k), line: `- ${at(k)}: حقل غير معروف، المسموح: ${known.join(', ')}` })
  return issues
}

export function toolValidationError(tool: Pick<Tool, 'name' | 'schema'>, input: unknown): string | null {
  const s = tool.schema as SchemaProp
  const props: Record<string, SchemaProp> = s.properties ?? {}
  const src = input ?? {}
  const issues = isObject(src) ? objectIssues('', src, s) : [{ path: '', line: `- المعطيات: يجب أن تكون كائن JSON لا ${kindOf(src)}` }]
  if (!issues.length) return null
  const known = Object.keys(props)
  const roots = isObject(src) ? issues.map((i) => rootOf(i.path)) : (s.required ?? [])
  const keys = [...new Set([...roots, ...(s.required ?? [])])].filter((k) => known.includes(k))
  const example = Object.fromEntries(keys.map((k) => [k, exampleValue(props[k])]))
  return [
    `نداء ناقص أو غير صالح: الأداة «${tool.name}» تتطلّب معطيات صحيحة:`,
    ...issues.map((i) => i.line),
    `الشكل الصحيح: {"name":"${tool.name}","arguments":${JSON.stringify(example)}}`,
    'النداء نفسه بلا تصحيح هذه المشكلات لن يُنفَّذ.'
  ].join('\n')
}

function coerceValue(v: unknown, p: SchemaProp | undefined): unknown {
  if (!p || v === null || v === undefined) return v
  const types = p.type === undefined ? [] : Array.isArray(p.type) ? p.type : [p.type]
  if (NUMERIC_STRING(v) && (types.includes('number') || types.includes('integer'))) return Number(v)
  if (Array.isArray(v) && p.items) return v.map((el) => coerceValue(el, p.items))
  if (isObject(v) && p.properties) {
    const out: Record<string, unknown> = {}
    for (const [k, val] of Object.entries(v)) out[k] = k in p.properties ? coerceValue(val, p.properties[k]) : val
    return out
  }
  return v
}

export function coerceToolArgs(tool: Pick<Tool, 'schema'>, input: unknown): unknown {
  if (!isObject(input)) return input
  const props = ((tool.schema as SchemaProp).properties ?? {}) as Record<string, SchemaProp>
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(input)) out[k] = k in props ? coerceValue(v, props[k]) : v
  return out
}
