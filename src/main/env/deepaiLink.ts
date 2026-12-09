import { createHash } from 'node:crypto'
import type { LocalAgentModel, ModelInfo } from '../../shared/types'

export const DEEPAI_AGENT_ID = 'deepai_code'
export const DEEPAI_PROVIDER_ID = 'local_deepai_code'
export const DEEPAI_BASE_URL = 'https://api.deepai.org/deepai_code'
export const DEEPAI_LANE_VERSION = '9'
export const DEEPAI_KEY_PLACEHOLDER = '{apiKey}'

export interface DeepAiAccount {
  apiKey: string
  username: string
  isPro: boolean
}

export interface DeepAiEntry {
  id: string
  name: string
  reasoning: boolean
  vision: boolean
  contextWindow: number
  maxOutput: number
  free: boolean
}

const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const positive = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0)

export function parseDeepAiAccount(text: string): DeepAiAccount | null {
  try {
    const raw = record(JSON.parse(text))
    const apiKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim() : ''
    if (!apiKey) return null
    return {
      apiKey,
      username: typeof raw.username === 'string' ? raw.username : '',
      isPro: raw.isPro === true
    }
  } catch {
    return null
  }
}

export function parseDeepAiEntries(text: string): DeepAiEntry[] {
  try {
    const raw = record(JSON.parse(text))
    const list = Array.isArray(raw.models) ? raw.models : Array.isArray(raw.data) ? raw.data : []
    const out: DeepAiEntry[] = []
    const seen = new Set<string>()
    for (const item of list) {
      const m = record(item)
      const id = typeof m.id === 'string' ? m.id.trim() : ''
      if (!id || seen.has(id)) continue
      seen.add(id)
      const modalities = Array.isArray(m.input) ? m.input.filter((x): x is string => typeof x === 'string') : []
      const theos = Number(m.theosPerRequest)
      out.push({
        id,
        name: typeof m.name === 'string' && m.name.trim() ? m.name : id,
        reasoning: m.reasoning === true,
        vision: modalities.includes('image'),
        contextWindow: positive(m.contextWindow),
        maxOutput: positive(m.maxTokens),
        free: m.premier === false || theos === 0
      })
    }
    return out
  } catch {
    return []
  }
}

export function deepAiModel(entry: DeepAiEntry): LocalAgentModel {
  return {
    id: entry.id,
    name: entry.name,
    free: entry.free,
    vision: entry.vision,
    contextWindow: entry.contextWindow,
    maxOutput: entry.maxOutput || undefined
  }
}

export function deepAiModelInfo(entry: DeepAiEntry): ModelInfo {
  return {
    id: entry.id,
    tools: true,
    vision: entry.vision,
    contextWindow: entry.contextWindow || 128000,
    maxOutput: entry.maxOutput || undefined,
    apiStyle: 'openai',
    origin: 'catalog',
    cost: entry.free ? { input: 0, output: 0 } : undefined
  }
}

export function machineDigest(raw: string): string {
  return createHash('sha256').update(raw.trim().toLowerCase(), 'utf8').digest('hex')
}

export function buildDeepAiHeaders(opts: { machine: string; instance: string; lane?: string }): Record<string, string> {
  return {
    'Api-Key': DEEPAI_KEY_PLACEHOLDER,
    'X-DeepAI-Code-Theos': opts.lane ?? DEEPAI_LANE_VERSION,
    'X-DeepAI-Code-Instance': opts.instance,
    'X-DeepAI-Code-Machine': opts.machine
  }
}
