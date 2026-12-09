import { existsSync } from 'node:fs'
import { delimiter } from 'node:path'
import { inferModel } from '../../shared/models'
import type { ModelInfo } from '../../shared/types'

export const CLINE_TOOL_AGENT_ID = 'cline:tool'
export const CLINE_TOOL_PROVIDER_ID = 'local_cline_tool'
export const CLINE_TOOL_NAME = 'Cline'

export function resolveToolCmd(name: string): string | null {
  const exts = process.platform === 'win32' ? ['.cmd', '.exe', '.ps1', '.bat'] : ['']
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    if (!dir) continue
    for (const ext of exts) {
      const candidate = process.platform === 'win32' ? `${dir.replace(/[\\/]+$/, '')}\\${name}${ext}` : `${dir.replace(/\/+$/, '')}/${name}${ext}`
      try {
        if (existsSync(candidate)) return candidate
      } catch {}
    }
  }
  return null
}

type Rec = Record<string, unknown>
const rec = (v: unknown): Rec => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : {})

export function parseClineModels(text: string): string[] {
  try {
    const root = rec(JSON.parse(text))
    const providers = rec(root.providers)
    const ordered: string[] = []
    const push = (id: string) => {
      if (id && !ordered.includes(id)) ordered.push(id)
    }
    const lastUsed = typeof root.lastUsedProvider === 'string' ? root.lastUsedProvider : ''
    const entries = Object.entries(providers)
    entries.sort(([a], [b]) => (a === lastUsed ? -1 : b === lastUsed ? 1 : 0))
    for (const [, value] of entries) {
      const settings = rec(rec(value).settings)
      if (typeof settings.model === 'string') push(settings.model.trim())
    }
    return ordered
  } catch {
    return []
  }
}

export type ClineEvent =
  | { kind: 'text'; text: string }
  | { kind: 'thinking'; text: string }
  | { kind: 'result'; text: string }
  | { kind: 'error'; text: string }
  | { kind: 'ignore' }

export function parseClineLine(line: string): ClineEvent {
  const trimmed = line.trim()
  if (!trimmed.startsWith('{')) return { kind: 'ignore' }
  let parsed: Rec
  try {
    parsed = rec(JSON.parse(trimmed))
  } catch {
    return { kind: 'ignore' }
  }
  if (parsed.type === 'run_result') {
    return { kind: 'result', text: typeof parsed.text === 'string' ? parsed.text : '' }
  }
  if (parsed.type === 'error') {
    return { kind: 'error', text: typeof parsed.message === 'string' ? parsed.message : 'خطأ من Cline' }
  }
  if (parsed.type === 'agent_event') {
    const event = rec(parsed.event)
    const text = typeof event.text === 'string' ? event.text : typeof event.delta === 'string' ? event.delta : typeof event.content === 'string' ? event.content : ''
    if (!text) return { kind: 'ignore' }
    if (event.type === 'content_update' || event.type === 'content_start') return { kind: 'text', text }
    if (event.type === 'reasoning' || event.type === 'thinking') return { kind: 'thinking', text }
    return { kind: 'ignore' }
  }
  return { kind: 'ignore' }
}

export function clineModelInfo(id: string): ModelInfo {
  const inferred = inferModel(id)
  return { id, tools: true, vision: inferred.vision, contextWindow: inferred.contextWindow, maxOutput: inferred.maxOutput, origin: 'catalog' }
}
