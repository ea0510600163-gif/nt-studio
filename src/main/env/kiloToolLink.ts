import { inferModel } from '../../shared/models'
import type { ModelInfo } from '../../shared/types'

export const KILO_TOOL_AGENT_ID = 'kilo:tool'
export const KILO_TOOL_PROVIDER_ID = 'local_kilo_tool'
export const KILO_TOOL_NAME = 'Kilo Code'
export const KILO_GATEWAY_BASE_URL = 'https://ai-gateway.kilo.ai/api/v1'
export const KILO_GATEWAY_CATALOG_URL = 'https://ai-gateway.kilo.ai/api/v1/models'

export interface CatalogMeta {
  contextWindow?: number
  maxOutput?: number
  vision?: boolean
  tools?: boolean
}

type Rec = Record<string, unknown>
const rec = (v: unknown): Rec => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : {})
const positive = (v: unknown): number | undefined => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : undefined
}

export function kiloShortId(fullId: string): string {
  return fullId.startsWith('kilo/') ? fullId.slice('kilo/'.length) : fullId
}

export function isFreeKiloModel(id: string): boolean {
  const short = kiloShortId(id)
  return /:free$/i.test(short) || short === 'kilo-auto/free' || short === 'kilo-auto/small'
}

export function freeKiloModels(ids: string[]): string[] {
  const free = ids.filter(isFreeKiloModel)
  const autoIndex = free.indexOf('kilo-auto/free')
  if (autoIndex > 0) {
    free.splice(autoIndex, 1)
    free.unshift('kilo-auto/free')
  }
  return free
}

export function parseGatewayCatalog(text: string): Map<string, CatalogMeta> {
  const out = new Map<string, CatalogMeta>()
  try {
    const root = rec(JSON.parse(text))
    const list = Array.isArray(root.data) ? root.data : Array.isArray(root.models) ? root.models : []
    for (const item of list) {
      const m = rec(item)
      const id = typeof m.id === 'string' ? m.id.trim() : ''
      if (!id) continue
      const top = rec(m.top_provider)
      const arch = rec(m.architecture)
      const mods = rec(m.modalities)
      const pickInputs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
      const inputs = [...pickInputs(arch.input_modalities), ...pickInputs(mods.input)]
      out.set(id, {
        contextWindow: positive(m.context_length) ?? positive(m.contextWindow) ?? positive(rec(m.limit).context),
        maxOutput: positive(top.max_completion_tokens) ?? positive(m.max_tokens) ?? positive(top.max_output_tokens),
        vision: inputs.some((x) => /image/i.test(x)) || undefined,
        tools: true
      })
    }
  } catch {}
  return out
}

export function kiloModelInfo(id: string, meta?: CatalogMeta): ModelInfo {
  const inferred = inferModel(kiloShortId(id))
  return {
    id: kiloShortId(id),
    tools: meta?.tools ?? true,
    vision: meta?.vision ?? inferred.vision,
    contextWindow: meta?.contextWindow ?? inferred.contextWindow,
    maxOutput: meta?.maxOutput ?? inferred.maxOutput,
    origin: 'catalog',
    cost: isFreeKiloModel(id) ? { input: 0, output: 0 } : undefined
  }
}
