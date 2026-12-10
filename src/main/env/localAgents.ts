import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir, hostname, platform } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import type { LocalAgentInfo, ProviderPublic } from '../../shared/types'
import { resolveHeaderTemplates } from '../../shared/endpoint'
import { inferModel } from '../../shared/models'
import { getProvider, saveProvider } from '../store/providers'
import { log } from '../logger'
import {
  DEEPAI_AGENT_ID,
  DEEPAI_BASE_URL,
  DEEPAI_PROVIDER_ID,
  buildDeepAiHeaders,
  deepAiModel,
  deepAiModelInfo,
  machineDigest,
  parseDeepAiAccount,
  parseDeepAiEntries,
  type DeepAiAccount,
  type DeepAiEntry
} from './deepaiLink'
import { KILO_GATEWAY_BASE_URL, KILO_GATEWAY_CATALOG_URL, KILO_TOOL_AGENT_ID, KILO_TOOL_NAME, KILO_TOOL_PROVIDER_ID, freeKiloModels, kiloModelInfo, kiloShortId, parseGatewayCatalog, type CatalogMeta } from './kiloToolLink'

async function fetchCatalog(url: string, parse: (text: string) => Map<string, CatalogMeta>): Promise<Map<string, CatalogMeta>> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) })
    if (!res.ok) return new Map()
    return parse(await res.text())
  } catch {
    return new Map()
  }
}

const readText = (path: string): string | null => {
  try {
    return existsSync(path) ? readFileSync(path, 'utf8') : null
  } catch {
    return null
  }
}

const deepAiRoot = () => join(homedir(), '.deepai-code')
const accountPath = () => join(deepAiRoot(), 'userdata', 'secrets', 'deepai-account.bin')
const catalogPath = () => join(deepAiRoot(), 'userdata', 'secrets', 'deepai-model-catalog.bin')
const installedDir = () => join(process.env.LOCALAPPDATA ?? '', 'Programs', 'deepai-code-desktop')

function rawMachineId(): string {
  try {
    if (platform() === 'win32') {
      const out = execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], { encoding: 'utf8', timeout: 5000, windowsHide: true })
      const value = out.match(/MachineGuid\s+REG_SZ\s+(\S+)/i)?.[1]
      if (value) return value
    } else if (platform() === 'linux') {
      const id = readText('/etc/machine-id')?.trim()
      if (id) return id
    }
  } catch {}
  return `${hostname()}-${platform()}`
}

const readAccount = (): DeepAiAccount | null => {
  const text = readText(accountPath())
  return text ? parseDeepAiAccount(text) : null
}

async function entriesFor(account: DeepAiAccount): Promise<DeepAiEntry[]> {
  const headers = resolveHeaderTemplates(buildDeepAiHeaders({ machine: machineDigest(rawMachineId()), instance: randomBytes(16).toString('hex') }), account.apiKey)
  try {
    const res = await fetch(`${DEEPAI_BASE_URL}/models`, { headers, signal: AbortSignal.timeout(15000) })
    if (res.ok) {
      const live = parseDeepAiEntries(await res.text())
      if (live.length) return live
    }
  } catch (e) {
    log.warn('تعذّر جلب نماذج DeepAI Code الحية، سيُستخدم الكتالوج المحلي', String(e))
  }
  return parseDeepAiEntries(readText(catalogPath()) ?? '')
}

async function scanDeepAi(): Promise<LocalAgentInfo> {
  const account = readAccount()
  const entries = account ? await entriesFor(account) : parseDeepAiEntries(readText(catalogPath()) ?? '')
  const linked = getProvider(DEEPAI_PROVIDER_ID)
  return {
    id: DEEPAI_AGENT_ID,
    name: 'DeepAI Code',
    installed: existsSync(deepAiRoot()) || existsSync(installedDir()),
    signedIn: !!account,
    account: account?.username || null,
    detail: entries.length ? null : 'no_models',
    providerId: linked?.id ?? null,
    linkedModelIds: linked?.models.map((m) => m.id) ?? [],
    models: entries.map(deepAiModel)
  }
}

async function scanKiloTool(): Promise<LocalAgentInfo> {
  const catalog = await fetchCatalog(KILO_GATEWAY_CATALOG_URL, parseGatewayCatalog)
  const modelIds = freeKiloModels([...catalog.keys()])
  const installed = catalog.size > 0
  const linked = getProvider(KILO_TOOL_PROVIDER_ID)
  const linkedIds = new Set((linked?.models.map((m) => kiloShortId(m.id)) ?? []).filter((id) => modelIds.includes(id)))
  return {
    id: KILO_TOOL_AGENT_ID,
    name: KILO_TOOL_NAME,
    installed,
    signedIn: installed,
    account: null,
    detail: modelIds.length ? null : 'no_models',
    providerId: linked && linkedIds.size ? linked.id : null,
    linkedModelIds: [...linkedIds],
    models: modelIds.map((id) => {
      const inferred = inferModel(id)
      const meta = catalog.get(id)
      return { id, name: id, free: true, vision: meta?.vision ?? inferred.vision, contextWindow: meta?.contextWindow ?? inferred.contextWindow, maxOutput: meta?.maxOutput ?? inferred.maxOutput }
    })
  }
}

async function linkKiloTool(modelIds: string[]): Promise<ProviderPublic> {
  const wanted = new Set(modelIds.map(kiloShortId))
  const catalog = await fetchCatalog(KILO_GATEWAY_CATALOG_URL, parseGatewayCatalog)
  const models = freeKiloModels([...catalog.keys()])
    .filter((id) => wanted.has(kiloShortId(id)))
    .map((id) => kiloModelInfo(id, catalog.get(id)))
  if (!models.length) throw new Error('اختر نموذجاً واحداً على الأقل')
  return saveProvider({
    id: KILO_TOOL_PROVIDER_ID,
    name: KILO_TOOL_NAME,
    baseUrl: KILO_GATEWAY_BASE_URL,
    apiStyle: 'openai',
    apiKey: '',
    models,
    keyless: true
  })
}

export async function scanLocalAgents(): Promise<LocalAgentInfo[]> {
  const [deepAi, kilo] = await Promise.all([scanDeepAi(), scanKiloTool()])
  return [deepAi, kilo]
}

async function linkDeepAi(modelIds: string[]): Promise<ProviderPublic> {
  const account = readAccount()
  if (!account) throw new Error('DeepAI Code غير مسجّلة الدخول على هذا الجهاز')
  const wanted = new Set(modelIds)
  const models = (await entriesFor(account)).filter((e) => wanted.has(e.id)).map(deepAiModelInfo)
  if (!models.length) throw new Error('اختر نموذجاً واحداً على الأقل')
  return saveProvider({
    id: DEEPAI_PROVIDER_ID,
    name: 'DeepAI Code',
    baseUrl: DEEPAI_BASE_URL,
    apiStyle: 'openai',
    apiKey: account.apiKey,
    models,
    headers: buildDeepAiHeaders({ machine: machineDigest(rawMachineId()), instance: randomBytes(16).toString('hex') })
  })
}

export async function linkLocalAgent(agentId: string, modelIds: string[]): Promise<ProviderPublic> {
  if (agentId === DEEPAI_AGENT_ID) return linkDeepAi(modelIds)
  if (agentId === KILO_TOOL_AGENT_ID) return linkKiloTool(modelIds)
  throw new Error('أداة غير معروفة')
}
