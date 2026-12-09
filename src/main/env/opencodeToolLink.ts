import { inferModel } from '../../shared/models'
import { existsSync } from 'node:fs'
import { delimiter } from 'node:path'
import type { ModelInfo } from '../../shared/types'

export const OPENCODE_TOOL_AGENT_ID = 'opencode:tool'
export const OPENCODE_TOOL_PROVIDER_ID = 'local_opencode_tool'
export const OPENCODE_TOOL_NAME = 'OpenCode'

export function parseOpencodeModelLines(text: string): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim()
    const match = line.match(/^(opencode|deepseek)\/(.+)$/)
    if (!match) continue
    const id = `${match[1]}/${match[2].trim()}`
    if (seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

export function buildModelSwitchBody(fullId: string): { model: { id: string; providerID: string } } {
  const { providerID, modelID } = splitToolModel(fullId)
  return { model: { id: modelID, providerID } }
}

export function splitToolModel(fullId: string): { providerID: string; modelID: string } {
  const slash = fullId.indexOf('/')
  if (slash <= 0) return { providerID: 'opencode', modelID: fullId }
  return { providerID: fullId.slice(0, slash), modelID: fullId.slice(slash + 1) }
}

export function isFreeToolModel(fullId: string): boolean {
  const { modelID } = splitToolModel(fullId)
  return /-free$/i.test(modelID) || modelID === 'big-pickle'
}

export function toolModelInfo(fullId: string): ModelInfo {
  const { modelID } = splitToolModel(fullId)
  const inferred = inferModel(modelID)
  return {
    id: fullId,
    tools: true,
    vision: inferred.vision,
    contextWindow: inferred.contextWindow,
    maxOutput: inferred.maxOutput,
    origin: 'catalog',
    cost: isFreeToolModel(fullId) ? { input: 0, output: 0 } : undefined
  }
}

export function resolveOpencodeCmd(): string | null {
  const exts = process.platform === 'win32' ? ['.cmd', '.exe', '.ps1', '.bat'] : ['']
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    if (!dir) continue
    for (const ext of exts) {
      const candidate = process.platform === 'win32' ? `${dir.replace(/[\\/]+$/, '')}\\opencode${ext}` : `${dir.replace(/\/+$/, '')}/opencode${ext}`
      try {
        if (existsSync(candidate)) return candidate
      } catch {}
    }
  }
  return null
}

export function parseServiceRegistration(text: string): { url: string; password: string } | null {
  try {
    const raw = rec(JSON.parse(text))
    const url = typeof raw.url === 'string' ? raw.url.replace(/\/+$/, '') : ''
    const password = typeof raw.password === 'string' ? raw.password : ''
    if (!/^https?:\/\//i.test(url) || !password) return null
    return { url, password }
  } catch {
    return null
  }
}

export function extractRetryError(message: unknown): string | null {
  const retry = rec(rec(message).retry)
  const error = rec(retry.error)
  return typeof error.message === 'string' && error.message.trim() ? error.message.trim() : null
}

type Rec = Record<string, unknown>
const rec = (v: unknown): Rec => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : {})

export function extractAssistantText(message: unknown): string {
  const m = rec(message)
  if (typeof m.text === 'string' && m.text.trim()) return m.text
  const payload = rec(m.payload)
  if (typeof payload.text === 'string' && payload.text.trim()) return payload.text
  const blocks = Array.isArray(m.content) ? m.content : Array.isArray(m.parts) ? m.parts : Array.isArray(payload.parts) ? payload.parts : []
  const joined = blocks
    .map((p) => {
      const part = rec(p)
      if (part.type === 'reasoning' || part.type === 'thinking') return ''
      return typeof part.text === 'string' ? part.text : typeof part.content === 'string' ? part.content : ''
    })
    .join('')
  if (joined.trim()) return joined
  return typeof m.content === 'string' ? m.content : ''
}

export function extractUsage(message: unknown): { input: number; output: number } {
  const m = rec(message)
  const tokens = rec(m.tokens).input !== undefined || rec(m.tokens).output !== undefined ? rec(m.tokens) : rec(m.usage)
  const input = typeof tokens.input === 'number' ? tokens.input : typeof tokens.prompt_tokens === 'number' ? tokens.prompt_tokens : 0
  const output = typeof tokens.output === 'number' ? tokens.output : typeof tokens.completion_tokens === 'number' ? tokens.completion_tokens : 0
  return { input, output }
}
