import { join } from 'path'
import type { IntegrationId, IntegrationOperation, IntegrationState, IntegrationStatus } from '@shared/types'
import { PLATFORMS, PLATFORM_IDS, classifyTool, namespacedToolName, operationTitle, type ToolFacts } from '@shared/integrations'
import { send } from '../bus'
import { log } from '../logger'
import { db } from '../store/db'
import { deleteSecret, readSecret, saveSecret } from '../store/secrets'
import { errMsg, uid } from '../util/index'
import { openExternalUrl } from '../util/openExternal'
import {
  exchangeSupabaseCode,
  githubAccount,
  githubDevicePoll,
  githubDeviceStart,
  gumroadAccount,
  pkceChallenge,
  randomUrl,
  refreshSupabaseToken,
  registerSupabaseClient,
  supabaseAccount,
  supabaseAuthorizeUrl,
  supabaseRedirectUri,
  waitForAuthCode,
  type SupabaseClient,
  type SupabaseTokens
} from './auth'
import { McpClient, McpError, httpTransport, stdioTransport, type McpTool, type McpTransport } from './mcp'
import { clearPlatformTools, integrationToolEntry, setPlatformTools } from './toolIndex'
import {
  authorizeUrl,
  exchangeCode,
  makeSession,
  refreshCredential,
  revokeCredential,
  type OAuthSession,
  type StoredCredential
} from './genericAuth'

const GITHUB_MCP_URL = 'https://api.githubcopilot.com/mcp/'
const GITHUB_TOOLSETS = 'context,repos,pull_requests,users'
const SUPABASE_MCP_URL = 'https://mcp.supabase.com/mcp?features=account,database,docs'
const gumroadServerPath = (): string => join(__dirname, 'gumroad-mcp.js')
const MAX_OPERATIONS = 40

interface Runtime {
  status: IntegrationStatus
  account: string | null
  detail: string | null
  pending: { userCode: string; verificationUri: string } | null
  needsToken: boolean
  needsClient: boolean
  session: OAuthSession | null
  connectedAt: number | null
  tools: McpTool[]
  ops: IntegrationOperation[]
  client: McpClient | null
  flow: AbortController | null
}

const runtimes = new Map<IntegrationId, Runtime>()

function rt(id: IntegrationId): Runtime {
  let r = runtimes.get(id)
  if (!r) {
    r = { status: 'disconnected', account: null, detail: null, pending: null, needsToken: false, needsClient: false, session: null, connectedAt: null, tools: [], ops: [], client: null, flow: null }
    runtimes.set(id, r)
  }
  return r
}

const factsOf = (tool: McpTool): ToolFacts => ({
  name: tool.name,
  title: tool.annotations?.title ?? tool.title,
  description: tool.description,
  readOnly: tool.annotations?.readOnlyHint,
  destructive: tool.annotations?.destructiveHint
})

function snapshot(id: IntegrationId): IntegrationState {
  const r = rt(id)
  return {
    id,
    status: r.status,
    account: r.account,
    detail: r.detail,
    pending: r.pending,
    needsToken: r.needsToken,
    needsClient: r.needsClient,
    authKind: PLATFORMS[id].authKind,
    url: PLATFORMS[id].url,
    connectedAt: r.connectedAt,
    tools: r.tools.map((tool) => {
      const facts = factsOf(tool)
      const kind = classifyTool(facts)
      return { name: namespacedToolName(id, tool.name), tool: tool.name, title: operationTitle(facts).en, readOnly: kind.readOnly, destructive: kind.destructive }
    }),
    operations: r.ops
  }
}

export function listIntegrations(): IntegrationState[] {
  return PLATFORM_IDS.map(snapshot)
}

function broadcast(): void {
  send('integrations:changed', listIntegrations())
}

function publishTools(id: IntegrationId, tools: McpTool[]): void {
  setPlatformTools(
    id,
    tools.map((tool) => {
      const facts = factsOf(tool)
      const kind = classifyTool(facts)
      return {
        tool: tool.name,
        title: operationTitle(facts).en,
        description: tool.description ?? '',
        schema: tool.inputSchema ?? { type: 'object', properties: {} },
        readOnly: kind.readOnly,
        destructive: kind.destructive
      }
    })
  )
}

function transportFor(id: IntegrationId, token: string): McpTransport {
  if (id === 'github') return httpTransport(GITHUB_MCP_URL, { authorization: `Bearer ${token}`, 'x-mcp-toolsets': GITHUB_TOOLSETS })
  if (id === 'supabase') return httpTransport(SUPABASE_MCP_URL, { authorization: `Bearer ${token}` })
  if (id === 'gumroad') return stdioTransport(process.execPath, [gumroadServerPath()], { ELECTRON_RUN_AS_NODE: '1', GUMROAD_ACCESS_TOKEN: token })
  const headers = token ? { authorization: `Bearer ${token}` } : {}
  return httpTransport(PLATFORMS[id].url, headers)
}

async function accountFor(id: IntegrationId, token: string): Promise<string | null> {
  try {
    if (id === 'github') return await githubAccount(token)
    if (id === 'supabase') return await supabaseAccount(token)
    return await gumroadAccount(token)
  } catch {
    return null
  }
}

function fail(id: IntegrationId, message: string): void {
  const r = rt(id)
  r.client?.close()
  r.client = null
  r.tools = []
  r.ops = []
  clearPlatformTools(id)
  r.status = 'error'
  r.detail = message
  r.pending = null
  r.needsToken = false
  r.flow = null
  log.warn(`تكامل ${id}: ${message}`)
  broadcast()
}

async function establish(id: IntegrationId, token: string): Promise<boolean> {
  try {
    const client = await McpClient.connect(transportFor(id, token))
    const tools = await client.listTools()
    const account = await accountFor(id, token)
    const r = rt(id)
    r.client?.close()
    r.client = client
    r.tools = tools
    r.status = 'connected'
    r.detail = null
    r.pending = null
    r.needsToken = false
    r.account = account
    r.connectedAt = Date.now()
    r.flow = null
    publishTools(id, tools)
    db().put('integrations', id, { account, connectedAt: r.connectedAt })
    log.info(`تكامل ${id}: متصل — ${tools.length} أداة`)
    broadcast()
    return true
  } catch (e) {
    fail(id, errMsg(e))
    return false
  }
}

async function supabaseToken(force = false): Promise<string | null> {
  const raw = readSecret('int:supabase')
  if (!raw) return null
  try {
    const tokens = JSON.parse(raw) as SupabaseTokens
    if (!force && tokens.expiresAt > Date.now() + 60_000) return tokens.accessToken
    const clientRaw = readSecret('int:supabase:client')
    if (!tokens.refreshToken || !clientRaw) return tokens.accessToken
    const next = await refreshSupabaseToken(JSON.parse(clientRaw) as SupabaseClient, tokens.refreshToken)
    saveSecret('int:supabase', JSON.stringify(next))
    return next.accessToken
  } catch (e) {
    log.warn('تعذّر تحديث تفويض Supabase', errMsg(e))
    return null
  }
}

async function tokenFor(id: IntegrationId): Promise<string | null> {
  if (id === 'supabase') return supabaseToken()
  if (PLATFORMS[id].authKind === 'oauth-dcr' || PLATFORMS[id].authKind === 'oauth-manual') {
    const raw = readSecret(`int:${id}`)
    if (!raw) return null
    try {
      const cred = JSON.parse(raw) as StoredCredential
      return cred.accessToken ?? null
    } catch {
      return readSecret(`int:${id}`)
    }
  }
  return readSecret(`int:${id}`)
}

function credentialFor(id: IntegrationId): StoredCredential | null {
  const raw = readSecret(`int:${id}`)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as StoredCredential
    if (typeof parsed.accessToken === 'string') return parsed
  } catch {}
  return null
}

async function freshCredential(id: IntegrationId, force = false): Promise<StoredCredential | null> {
  const cred = credentialFor(id)
  if (!cred) return null
  if (!force && cred.expiresAt && cred.expiresAt > Date.now() + 60_000) return cred
  if (!cred.refreshToken || !cred.clientId) return cred
  try {
    const r = rt(id)
    const session: OAuthSession = r.session ?? {
      clientId: cred.clientId,
      clientSecret: cred.clientSecret,
      redirectUri: '',
      state: '',
      verifier: '',
      challenge: '',
      server: { authorizationEndpoint: '', tokenEndpoint: '', pkce: ['S256'] },
      scope: PLATFORMS[id].scopes,
      resource: cred.resource
    }
    const next = await refreshCredential(session, cred.refreshToken)
    saveSecret(`int:${id}`, JSON.stringify(next))
    return next
  } catch (e) {
    log.warn(`تعذّر تحديث تفويض ${id}`, errMsg(e))
    return null
  }
}

async function startGeneric(id: IntegrationId, flow: AbortController, manual?: { clientId?: string; clientSecret?: string }): Promise<void> {
  const kind = PLATFORMS[id].authKind
  const existing = await freshCredential(id)
  if (existing && (await establish(id, existing.accessToken))) return
  if (kind === 'none') {
    await establish(id, '')
    return
  }
  if (kind === 'api-key') {
    const r = rt(id)
    r.needsToken = true
    r.detail = PLATFORMS[id].authDetail[globalThis.navigator?.language?.startsWith('ar') ? 'ar' : 'en']
    broadcast()
    const opened = await openExternalUrl(PLATFORMS[id].keyUrl ?? PLATFORMS[id].docsUrl ?? PLATFORMS[id].url)
    if (opened) throw new Error(opened)
    return
  }
  const session = await makeSession(id, manual, flow.signal)
  const r = rt(id)
  r.session = session
  const codePromise = waitForAuthCode(Number(new URL(session.redirectUri).port), session.state, flow.signal)
  const opened = await openExternalUrl(await authorizeUrl(session))
  if (opened) throw new Error(opened)
  const cred = await exchangeCode(session, await codePromise, flow.signal)
  saveSecret(`int:${id}`, JSON.stringify(cred))
  await establish(id, cred.accessToken)
}

function begin(id: IntegrationId): AbortController {
  const r = rt(id)
  r.flow?.abort()
  const flow = new AbortController()
  r.flow = flow
  r.status = 'connecting'
  r.detail = null
  r.pending = null
  r.needsToken = false
  r.needsClient = false
  r.session = null
  broadcast()
  return flow
}

async function startGitHub(flow: AbortController): Promise<void> {
  const existing = readSecret('int:github')
  if (existing && (await establish('github', existing))) return
  const device = await githubDeviceStart()
  const r = rt('github')
  r.pending = { userCode: device.user_code, verificationUri: device.verification_uri }
  broadcast()
  const opened = await openExternalUrl(device.verification_uri)
  if (opened) throw new Error(opened)
  const token = await githubDevicePoll(device, flow.signal)
  saveSecret('int:github', token)
  await establish('github', token)
}

async function startSupabase(flow: AbortController): Promise<void> {
  const existing = await supabaseToken()
  if (existing && (await establish('supabase', existing))) return
  const { uri, port } = await supabaseRedirectUri()
  const client = await registerSupabaseClient(uri)
  saveSecret('int:supabase:client', JSON.stringify(client))
  const verifier = randomUrl(48)
  const state = randomUrl(16)
  const codePromise = waitForAuthCode(port, state, flow.signal)
  const opened = await openExternalUrl(supabaseAuthorizeUrl(client, state, pkceChallenge(verifier)))
  if (opened) throw new Error(opened)
  const tokens = await exchangeSupabaseCode(client, await codePromise, verifier)
  saveSecret('int:supabase', JSON.stringify(tokens))
  await establish('supabase', tokens.accessToken)
}

async function startGumroad(): Promise<void> {
  const r = rt('gumroad')
  r.needsToken = true
  broadcast()
  const opened = await openExternalUrl('https://gumroad.com/settings/advanced#application-form')
  if (opened) throw new Error(opened)
}

export function connectIntegration(id: IntegrationId): IntegrationState[] {
  const flow = begin(id)
  void (async () => {
    try {
      if (id === 'github') await startGitHub(flow)
      else if (id === 'supabase') await startSupabase(flow)
      else await startGumroad()
    } catch (e) {
      if (!flow.signal.aborted) fail(id, errMsg(e))
    }
  })()
  return listIntegrations()
}

export async function submitIntegrationToken(id: IntegrationId, token: string): Promise<IntegrationState[]> {
  const clean = token.trim()
  if (!clean) throw new Error('التوكن مطلوب')
  const r = rt(id)
  r.flow?.abort()
  r.flow = null
  r.needsToken = false
  r.status = 'connecting'
  r.detail = null
  broadcast()
  try {
    const account = id === 'gumroad' ? await gumroadAccount(clean) : null
    saveSecret(`int:${id}`, clean)
    if (account) r.account = account
    await establish(id, clean)
  } catch (e) {
    fail(id, errMsg(e))
  }
  return listIntegrations()
}

export function cancelIntegration(id: IntegrationId): IntegrationState[] {
  const r = rt(id)
  r.flow?.abort()
  r.flow = null
  if (r.status === 'connecting') {
    r.status = 'disconnected'
    r.pending = null
    r.needsToken = false
    r.detail = null
  }
  broadcast()
  return listIntegrations()
}

export function disconnectIntegration(id: IntegrationId): IntegrationState[] {
  const r = rt(id)
  r.flow?.abort()
  r.client?.close()
  r.client = null
  r.tools = []
  r.ops = []
  clearPlatformTools(id)
  deleteSecret(`int:${id}`)
  deleteSecret(`int:${id}:client`)
  db().del('integrations', id)
  r.status = 'disconnected'
  r.account = null
  r.detail = null
  r.pending = null
  r.needsToken = false
  r.connectedAt = null
  r.flow = null
  log.info(`تكامل ${id}: مفصول`)
  broadcast()
  return listIntegrations()
}

export async function refreshIntegration(id: IntegrationId): Promise<IntegrationState[]> {
  const r = rt(id)
  r.flow?.abort()
  r.flow = null
  r.status = 'connecting'
  r.detail = null
  broadcast()
  const token = await tokenFor(id)
  if (!token) fail(id, 'لا يوجد تفويض محفوظ — أعد الربط من مركز التكاملات')
  else await establish(id, token)
  return listIntegrations()
}

function record(platform: IntegrationId, tool: string, title: string, ok: boolean, ms: number): void {
  const r = rt(platform)
  r.ops = [{ id: uid('op_'), platform, tool, title, ok, ms, at: Date.now() }, ...r.ops].slice(0, MAX_OPERATIONS)
  log.info(`تكامل ${platform}: ${tool} ${ok ? 'نجحت' : 'فشلت'} (${ms}ms)`)
}

export async function callIntegrationTool(name: string, args: unknown, signal: AbortSignal): Promise<{ text: string; isError: boolean }> {
  const entry = integrationToolEntry(name)
  if (!entry) throw new Error(`أداة تكامل غير معروفة: ${name}`)
  const r = rt(entry.platform)
  if (!r.client) throw new Error(`منصة ${PLATFORMS[entry.platform].name.en} غير متصلة`)
  const started = Date.now()
  try {
    const res = await r.client.callTool(entry.tool, args, signal)
    record(entry.platform, entry.tool, entry.title, !res.isError, Date.now() - started)
    broadcast()
    return res
  } catch (e) {
    if (e instanceof McpError && e.auth) {
      const fresh = entry.platform === 'supabase' ? await supabaseToken(true) : null
      if (fresh && (await establish('supabase', fresh)) && rt('supabase').client) {
        const retry = await rt('supabase').client!.callTool(entry.tool, args, signal)
        record(entry.platform, entry.tool, entry.title, !retry.isError, Date.now() - started)
        broadcast()
        return retry
      }
      fail(entry.platform, 'انتهت صلاحية التفويض — أعد الربط من مركز التكاملات')
      throw new Error('انتهت صلاحية التفويض — أعد الربط من مركز التكاملات')
    }
    record(entry.platform, entry.tool, entry.title, false, Date.now() - started)
    broadcast()
    throw e
  }
}

export function integrationsPromptSection(): string {
  const lines = PLATFORM_IDS.filter((id) => rt(id).status === 'connected' && rt(id).tools.length).map((id) => {
    const r = rt(id)
    const account = r.account ? ` (account: ${r.account})` : ''
    return `- ${PLATFORMS[id].name.en}${account}: ${r.tools.length} tools exposed with the \`${id}_\` prefix; each tool's schema describes its parameters and results.`
  })
  return lines.length ? `# CONNECTED PLATFORMS\n${lines.join('\n')}` : ''
}

export function initIntegrations(): void {
  for (const id of PLATFORM_IDS) {
    const meta = db().get<{ account: string | null; connectedAt: number | null }>('integrations', id)
    const r = rt(id)
    if (meta) {
      r.account = meta.account
      r.connectedAt = meta.connectedAt
    }
    void (async () => {
      const token = await tokenFor(id)
      if (token) await establish(id, token)
      else if (meta) db().del('integrations', id)
    })()
  }
}

export function shutdownIntegrations(): void {
  for (const id of PLATFORM_IDS) {
    const r = rt(id)
    r.flow?.abort()
    r.client?.close()
    r.client = null
  }
}
