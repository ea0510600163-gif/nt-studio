import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir, hostname, platform } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import type { LocalAgentInfo, ProviderPublic } from '../../shared/types'
import { resolveHeaderTemplates } from '../../shared/endpoint'
import { inferModel } from '../../shared/models'
import { getProvider, saveProvider } from '../store/providers'
import { exec } from '../util/index'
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
import {
  OPENCODE_TOOL_AGENT_ID,
  OPENCODE_TOOL_NAME,
  OPENCODE_TOOL_PROVIDER_ID,
  isFreeToolModel,
  parseOpencodeModelLines,
  resolveOpencodeCmd,
  splitToolModel,
  toolModelInfo
} from './opencodeToolLink'
import { CLINE_TOOL_AGENT_ID, CLINE_TOOL_NAME, CLINE_TOOL_PROVIDER_ID, clineModelInfo, parseClineModels, resolveToolCmd } from './clineToolLink'
import { KILO_TOOL_AGENT_ID, KILO_TOOL_NAME, KILO_TOOL_PROVIDER_ID, freeKiloModels, isFreeKiloModel, kiloModelInfo, parseKiloModelLines } from './kiloToolLink'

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

async function listOpenCodeToolModels(): Promise<string[]> {
  if (!resolveOpencodeCmd()) return []
  try {
    const r = await exec('opencode', ['models'], { shell: true, timeout: 30000 })
    if (r.code !== 0) return []
    return parseOpencodeModelLines(r.stdout)
  } catch {
    return []
  }
}

async function scanOpenCodeTool(): Promise<LocalAgentInfo> {
  const installed = !!resolveOpencodeCmd()
  const modelIds = installed ? await listOpenCodeToolModels() : []
  const linked = getProvider(OPENCODE_TOOL_PROVIDER_ID)
  return {
    id: OPENCODE_TOOL_AGENT_ID,
    name: OPENCODE_TOOL_NAME,
    installed,
    signedIn: installed,
    account: null,
    detail: modelIds.length ? null : 'no_models',
    providerId: linked?.id ?? null,
    linkedModelIds: linked?.models.map((m) => m.id) ?? [],
    models: modelIds.map((id) => {
      const { modelID } = splitToolModel(id)
      const inferred = inferModel(modelID)
      return { id, name: modelID, free: isFreeToolModel(id), vision: inferred.vision, contextWindow: inferred.contextWindow, maxOutput: inferred.maxOutput }
    })
  }
}

function clineProvidersPath(): string {
  const root = process.env.CLINE_DIR ? join(process.env.CLINE_DIR, 'data') : join(homedir(), '.cline', 'data')
  return join(root, 'settings', 'providers.json')
}

function listClineModels(): string[] {
  const text = readText(clineProvidersPath())
  return text ? parseClineModels(text) : []
}

async function scanClineTool(): Promise<LocalAgentInfo> {
  const installed = !!resolveToolCmd('cline')
  const modelIds = listClineModels()
  const linked = getProvider(CLINE_TOOL_PROVIDER_ID)
  return {
    id: CLINE_TOOL_AGENT_ID,
    name: CLINE_TOOL_NAME,
    installed,
    signedIn: installed,
    account: null,
    detail: modelIds.length ? null : 'no_models',
    providerId: linked?.id ?? null,
    linkedModelIds: linked?.models.map((m) => m.id) ?? [],
    models: modelIds.map((id) => {
      const inferred = inferModel(id)
      return { id, name: id, free: false, vision: inferred.vision, contextWindow: inferred.contextWindow, maxOutput: inferred.maxOutput }
    })
  }
}

async function linkClineTool(modelIds: string[]): Promise<ProviderPublic> {
  if (!resolveToolCmd('cline')) throw new Error('أداة Cline غير مثبّتة على هذا الجهاز')
  const wanted = new Set(modelIds)
  const models = listClineModels().filter((id) => wanted.has(id)).map(clineModelInfo)
  if (!models.length) throw new Error('اختر نموذجاً واحداً على الأقل')
  return saveProvider({
    id: CLINE_TOOL_PROVIDER_ID,
    name: CLINE_TOOL_NAME,
    baseUrl: 'http://127.0.0.1',
    apiStyle: 'openai',
    apiKey: '',
    models,
    tool: 'cline'
  })
}

async function listKiloModels(): Promise<string[]> {
  if (!resolveToolCmd('kilo')) return []
  try {
    const r = await exec('kilo', ['models'], { shell: true, timeout: 30000 })
    if (r.code !== 0) return []
    return parseKiloModelLines(r.stdout)
  } catch {
    return []
  }
}

async function scanKiloTool(): Promise<LocalAgentInfo> {
  const installed = !!resolveToolCmd('kilo')
  const modelIds = installed ? freeKiloModels(await listKiloModels()) : []
  const linked = getProvider(KILO_TOOL_PROVIDER_ID)
  return {
    id: KILO_TOOL_AGENT_ID,
    name: KILO_TOOL_NAME,
    installed,
    signedIn: installed,
    account: null,
    detail: modelIds.length ? null : 'no_models',
    providerId: linked?.id ?? null,
    linkedModelIds: linked?.models.map((m) => m.id) ?? [],
    models: modelIds.map((id) => {
      const short = id.startsWith('kilo/') ? id.slice('kilo/'.length) : id
      const inferred = inferModel(short)
      return { id, name: short, free: isFreeKiloModel(id), vision: inferred.vision, contextWindow: inferred.contextWindow, maxOutput: inferred.maxOutput }
    })
  }
}

async function linkKiloTool(modelIds: string[]): Promise<ProviderPublic> {
  if (!resolveToolCmd('kilo')) throw new Error('أداة Kilo Code غير مثبّتة على هذا الجهاز')
  const wanted = new Set(modelIds)
  const models = freeKiloModels(await listKiloModels()).filter((id) => wanted.has(id)).map(kiloModelInfo)
  if (!models.length) throw new Error('اختر نموذجاً واحداً على الأقل')
  return saveProvider({
    id: KILO_TOOL_PROVIDER_ID,
    name: KILO_TOOL_NAME,
    baseUrl: 'http://127.0.0.1',
    apiStyle: 'openai',
    apiKey: '',
    models,
    tool: 'kilo'
  })
}

export async function scanLocalAgents(): Promise<LocalAgentInfo[]> {
  const [deepAi, openCode, cline, kilo] = await Promise.all([scanDeepAi(), scanOpenCodeTool(), scanClineTool(), scanKiloTool()])
  return [deepAi, openCode, cline, kilo]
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

async function linkOpenCodeTool(modelIds: string[]): Promise<ProviderPublic> {
  if (!resolveOpencodeCmd()) throw new Error('أداة OpenCode غير مثبّتة على هذا الجهاز')
  const wanted = new Set(modelIds)
  const available = await listOpenCodeToolModels()
  const models = available.filter((id) => wanted.has(id)).map(toolModelInfo)
  if (!models.length) throw new Error('اختر نموذجاً واحداً على الأقل')
  return saveProvider({
    id: OPENCODE_TOOL_PROVIDER_ID,
    name: OPENCODE_TOOL_NAME,
    baseUrl: 'http://127.0.0.1',
    apiStyle: 'openai',
    apiKey: '',
    models,
    tool: 'opencode'
  })
}

export async function linkLocalAgent(agentId: string, modelIds: string[]): Promise<ProviderPublic> {
  if (agentId === DEEPAI_AGENT_ID) return linkDeepAi(modelIds)
  if (agentId === OPENCODE_TOOL_AGENT_ID) return linkOpenCodeTool(modelIds)
  if (agentId === CLINE_TOOL_AGENT_ID) return linkClineTool(modelIds)
  if (agentId === KILO_TOOL_AGENT_ID) return linkKiloTool(modelIds)
  throw new Error('أداة غير معروفة')
}
