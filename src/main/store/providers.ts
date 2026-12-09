import { safeStorage } from 'electron'
import type { ModelInfo, ModelRef, ProviderInput, ProviderPublic, Settings } from '@shared/types'
import { DEFAULT_SETTINGS, normalizeSettings } from '../config'
import { OPENCODE_GO, catalogFor } from '../../shared/catalogs'
import { isLocalBaseUrl } from '../../shared/trusted'
import { mergeModelLists } from '../../shared/modelMeta'
import { inferModel } from '../../shared/models'
import { isMadarEndpoint, resolveHeaderTemplates } from '../../shared/endpoint'
import { MADAR_ENDPOINT } from '../../shared/accountService'
import { fetchModelList } from '../providers/llm'
import { log, registerSecret } from '../logger'
import { uid } from '../util/index'
import { db } from './db'

interface StoredProvider extends Omit<ProviderPublic, 'hasKey'> {}

const MAX_HEADERS = 30
const MAX_HEADER_VALUE = 4000

function cleanHeaders(input: unknown): Record<string, string> | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined
  const out: Record<string, string> = {}
  for (const [name, value] of Object.entries(input as Record<string, unknown>)) {
    const key = name.trim()
    if (!key || typeof value !== 'string' || value.length > MAX_HEADER_VALUE) continue
    out[key] = value
    if (Object.keys(out).length >= MAX_HEADERS) break
  }
  return Object.keys(out).length ? out : undefined
}

let settingsCache: Settings | null = null
let providersCache: ProviderPublic[] | null = null
const keyCache = new Map<string, string>()

export function getSettings(): Settings {
  if (!settingsCache) {
    const raw = db().get<Partial<Settings>>('kv', 'settings')
    settingsCache = Object.freeze(normalizeSettings({ ...DEFAULT_SETTINGS(), ...(raw ?? {}) })) as Settings
  }
  return settingsCache
}

export function setSettings(patch: Partial<Settings>): Settings {
  const next = normalizeSettings({ ...getSettings(), ...patch })
  settingsCache = Object.freeze(next) as Settings
  db().put('kv', 'settings', next)
  return next
}

const OPENCODE_CATALOG_VERSION = '2026-10-26'

export function syncOpencodeCatalog() {
  if (db().get<{ v: string }>('kv', 'opencodeCatalogVersion')?.v === OPENCODE_CATALOG_VERSION) return
  let changed = false
  for (const p of db().all<StoredProvider>('providers')) {
    if (!p.opencode) continue
    db().put('providers', p.id, { ...p, models: mergeModelLists(Array.isArray(p.models) ? p.models : [], OPENCODE_GO.models) })
    changed = true
  }
  db().put('kv', 'opencodeCatalogVersion', { v: OPENCODE_CATALOG_VERSION })
  if (changed) providersCache = null
}

function applyLiveCatalog(id: string, models: ModelInfo[]): boolean {
  const p = getProvider(id)
  if (!p || !models.length) return false
  const next = mergeModelLists(p.models, models)
  if (JSON.stringify(next) === JSON.stringify(p.models)) return false
  db().put('providers', id, { id: p.id, name: p.name, baseUrl: p.baseUrl, apiStyle: p.apiStyle, models: next, opencode: p.opencode, headers: p.headers, barePath: p.barePath, tool: p.tool, keyless: p.keyless })
  providersCache = null
  return true
}

export async function refreshProviderCatalogs(): Promise<boolean> {
  let changed = false
  for (const p of listProviders()) {
    if (!p.opencode && !catalogFor(p.baseUrl)) continue
    const key = getKey(p.id)
    if (!key) continue
    try {
      const models = await fetchModelList(p.baseUrl, key, p.apiStyle, resolveHeaderTemplates(p.headers, key), p.barePath)
      if (applyLiveCatalog(p.id, models)) changed = true
    } catch (e) {
      log.warn(`تعذّر تحديث كتالوج المزوّد ${p.name}`, String(e))
    }
  }
  return changed
}

const MADAR_SEED_VERSION = '2026-12-09'

export function ensureMadarProvider(): boolean {
  if (db().get<{ v: string }>('kv', 'madarSeedVersion')?.v === MADAR_SEED_VERSION) return false
  const existing = listProviders().find((p) => isMadarEndpoint(p.baseUrl))
  if (!existing) {
    saveProvider({
      id: 'madar',
      name: 'Madar',
      baseUrl: MADAR_ENDPOINT,
      apiStyle: 'openai',
      models: [{ id: 'nt-studio-madar', tools: true, vision: true, contextWindow: 128_000, apiStyle: 'openai', maxOutput: 20_000 }]
    })
  }
  db().put('kv', 'madarSeedVersion', { v: MADAR_SEED_VERSION })
  return !existing
}

export function listProviders(): ProviderPublic[] {
  if (!providersCache)
    providersCache = db()
      .all<StoredProvider>('providers')
      .map((p) => ({ ...p, models: Array.isArray(p.models) ? p.models : [], hasKey: !!db().get('secrets', `prov:${p.id}`) }))
  return providersCache
}

export function getProvider(id: string): ProviderPublic | undefined {
  return listProviders().find((p) => p.id === id)
}

export function saveProvider(input: ProviderInput): ProviderPublic {
  const id = typeof input.id === 'string' && input.id ? input.id : uid('prv_')
  const baseUrl = String(input.baseUrl ?? '').trim()
  if (!/^https?:\/\/[^/\s]+/i.test(baseUrl)) throw new Error('رابط غير صالح — مثال: https://api.example.com/v1')
  const apiStyle = input.apiStyle
  if (apiStyle !== 'openai' && apiStyle !== 'anthropic' && apiStyle !== 'responses') throw new Error('نوع الواجهة غير معروف')
  const apiKey = input.apiKey?.trim() ?? ''
  if (apiKey && !safeStorage.isEncryptionAvailable()) throw new Error('التشفير غير متاح على هذا الجهاز؛ لن يُحفظ المفتاح كنص صريح.')
  const encryptedKey = apiKey ? safeStorage.encryptString(apiKey).toString('base64') : ''
  const existing = typeof input.id === 'string' && input.id ? getProvider(input.id) : undefined
  const stored: StoredProvider = {
    id,
    name: String(input.name ?? '').trim() || 'مزود',
    baseUrl: baseUrl.replace(/\/+$/, ''),
    apiStyle,
    models: Array.isArray(input.models) ? input.models.filter((m) => m && typeof (m as { id?: unknown }).id === 'string') : [],
    opencode: input.opencode,
    headers: input.headers === undefined ? existing?.headers : cleanHeaders(input.headers),
    barePath: input.barePath === undefined ? existing?.barePath : input.barePath,
    tool: input.tool === undefined ? existing?.tool : input.tool,
    keyless: input.keyless === undefined ? existing?.keyless : input.keyless
  }
  db().put('providers', id, stored)
  if (apiKey) {
    db().put('secrets', `prov:${id}`, { enc: encryptedKey })
    keyCache.set(id, apiKey)
    registerSecret(apiKey)
  }
  const s = getSettings()
  const first = stored.models[0] ? { providerId: id, modelId: stored.models[0].id } : null
  const missing = (ref: ModelRef | null): boolean =>
    !!ref && ref.providerId === id && !stored.models.some((m) => m.id === ref.modelId)
  const patch: Partial<Settings> = {}
  if (!s.defaultModel || missing(s.defaultModel)) patch.defaultModel = first
  if (missing(s.fallbackModel)) patch.fallbackModel = null
  if (Object.keys(patch).length) setSettings(patch)
  providersCache = null
  return { ...stored, hasKey: !!db().get('secrets', `prov:${id}`) }
}

export function removeProvider(id: string) {
  db().del('providers', id)
  db().del('secrets', `prov:${id}`)
  db().del('secrets', id)
  keyCache.delete(id)
  providersCache = null
  const s = getSettings()
  const patch: Partial<Settings> = {}
  if (s.defaultModel?.providerId === id) patch.defaultModel = null
  if (s.fallbackModel?.providerId === id) patch.fallbackModel = null
  if (Object.keys(patch).length) setSettings(patch)
}

export function getKey(id: string): string {
  const hit = keyCache.get(id)
  if (hit !== undefined) return hit
  const legacy = db().get<{ enc: string }>('secrets', id)
  const rec = db().get<{ enc: string }>('secrets', `prov:${id}`) ?? legacy
  if (!rec) return ''
  try {
    const key = safeStorage.decryptString(Buffer.from(rec.enc, 'base64'))
    registerSecret(key)
    keyCache.set(id, key)
    if (legacy) {
      try {
        db().put('secrets', `prov:${id}`, legacy)
        db().del('secrets', id)
      } catch {}
    }
    return key
  } catch {
    return ''
  }
}

export interface ResolvedTarget {
  provider: { id: string; name: string; baseUrl: string; apiStyle: 'openai' | 'anthropic' | 'responses'; apiKey: string; opencode?: boolean; headers?: Record<string, string>; barePath?: boolean; tool?: string; keyless?: boolean }
  model: ModelInfo
}

export function resolveModel(ref: ModelRef | null | undefined): ResolvedTarget | null {
  if (!ref) return null
  const p = getProvider(ref.providerId)
  if (!p) return null
  const found = p.models.find((m) => m.id === ref.modelId)
  const base = inferModel(ref.modelId)
  const model = found
    ? { ...base, ...found, contextWindow: found.contextWindow > 0 ? found.contextWindow : base.contextWindow, maxOutput: found.maxOutput ?? base.maxOutput }
    : base
  model.id = ref.modelId
  const apiKey = getKey(p.id)
  return { provider: { id: p.id, name: p.name, baseUrl: p.baseUrl, apiStyle: p.apiStyle, apiKey, opencode: p.opencode, headers: resolveHeaderTemplates(p.headers, apiKey), barePath: p.barePath, tool: p.tool, keyless: p.keyless }, model }
}

export function listVisionModel(): ResolvedTarget | null {
  for (const p of listProviders()) {
    const key = getKey(p.id)
    if (!key && !p.keyless && !isLocalBaseUrl(p.baseUrl)) continue
    const m = p.models.find((x) => x.vision)
    if (m) return { provider: { id: p.id, name: p.name, baseUrl: p.baseUrl, apiStyle: p.apiStyle, apiKey: key, opencode: p.opencode, headers: resolveHeaderTemplates(p.headers, key), barePath: p.barePath, tool: p.tool, keyless: p.keyless }, model: m }
  }
  return null
}

export function warmSecrets() {
  for (const p of listProviders()) getKey(p.id)
}
