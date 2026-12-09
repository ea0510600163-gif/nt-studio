import { inferModel } from '../../shared/models'
import type { ModelInfo } from '../../shared/types'

export const KILO_TOOL_AGENT_ID = 'kilo:tool'
export const KILO_TOOL_PROVIDER_ID = 'local_kilo_tool'
export const KILO_TOOL_NAME = 'Kilo Code'

export function parseKiloModelLines(text: string): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line.startsWith('kilo/')) continue
    const id = line
    if (seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

export function isFreeKiloModel(fullId: string): boolean {
  return /:free$/i.test(fullId) || fullId === 'kilo/kilo-auto/free' || fullId === 'kilo/kilo-auto/small'
}

export function freeKiloModels(ids: string[]): string[] {
  return ids.filter(isFreeKiloModel)
}

export function kiloModelInfo(id: string): ModelInfo {
  const short = id.startsWith('kilo/') ? id.slice('kilo/'.length) : id
  const inferred = inferModel(short)
  return {
    id,
    tools: true,
    vision: inferred.vision,
    contextWindow: inferred.contextWindow,
    maxOutput: inferred.maxOutput,
    origin: 'catalog',
    cost: isFreeKiloModel(id) ? { input: 0, output: 0 } : undefined
  }
}

type Rec = Record<string, unknown>
const rec = (v: unknown): Rec => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : {})

export type KiloEvent =
  | { kind: 'text'; partId: string; text: string }
  | { kind: 'thinking'; partId: string; text: string }
  | { kind: 'error'; text: string }
  | { kind: 'ignore' }

export function parseKiloLine(line: string): KiloEvent {
  const trimmed = line.trim()
  if (!trimmed.startsWith('{')) return { kind: 'ignore' }
  let parsed: Rec
  try {
    parsed = rec(JSON.parse(trimmed))
  } catch {
    return { kind: 'ignore' }
  }
  if (parsed.type === 'error') {
    const data = rec(rec(parsed.error).data)
    const message = typeof data.message === 'string' ? data.message : typeof rec(parsed.error).message === 'string' ? (rec(parsed.error).message as string) : 'خطأ من Kilo'
    return { kind: 'error', text: message }
  }
  const part = rec(parsed.part)
  const partId = typeof part.id === 'string' && part.id ? part.id : typeof parsed.partID === 'string' ? parsed.partID : ''
  const text = typeof part.text === 'string' ? part.text : ''
  if (!text) return { kind: 'ignore' }
  if (parsed.type === 'text' || part.type === 'text') return { kind: 'text', partId, text }
  if (parsed.type === 'reasoning' || part.type === 'reasoning' || part.type === 'thinking') return { kind: 'thinking', partId, text }
  return { kind: 'ignore' }
}
