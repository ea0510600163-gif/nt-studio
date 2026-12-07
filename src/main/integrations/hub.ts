import { join } from 'path'
import type { IntegrationId, IntegrationOperation, IntegrationState, IntegrationStatus } from '@shared/types'
import { PLATFORMS, PLATFORM_IDS, classifyTool, isConnectorEnabled, namespacedToolName, operationTitle, type ToolFacts } from '@shared/integrations'
import { send } from '../bus'
import { log } from '../logger'
import { findFreePort } from '../ports'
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
  discover,
  exchangeCode,
  makeSession,
  refreshCredential,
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
  pending: { userCode: string } | null
  needsToken: boolean
  needsClient: boolean
  redirectUri: string | null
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
    r = { status: 'disconnected', account: null, detail: null, pending: null, needsToken: false, needsClient: false, redirectUri: null, session: null, connectedAt: null, tools: [], ops: [], client: null, flow: null }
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
    redirectUri: r.redirectUri,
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
  const headers: Record<string, string> = {}
  if (token) headers.authorization = `Bearer ${token}`
  return httpTransport(PLATFORMS[id].url, headers)
}

async function accountFor(id: IntegrationId, token: string): Promise<string | null> {
  if (id === 'gumroad') return await gumroadAccount(token)
  try {
    if (id === 'github') return await githubAccount(token)
    if (id === 'supabase') return await supabaseAccount(token)
    return null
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
  r.needsClient = false
  r.flow = null
  log.warn(`تكامل ${id}: ${message}`)
  broadcast()
}

async function establish(id: IntegrationId, token: string, signal?: AbortSignal): Promise<boolean> {
  let client: McpClient | null = null
  try {
    client = await McpClient.connect(transportFor(id, token))
    if (signal?.aborted) {
      client.close()
      return false
    }
    const tools = await client.listTools()
    if (signal?.aborted) {
      client.close()
      return false
    }
    const account = await accountFor(id, token)
    if (signal?.aborted) {
      client.close()
      return false
    }
    const r = rt(id)
    r.client?.close()
    r.client = client
    r.tools = tools
    r.status = 'connected'
    r.detail = null
    r.pending = null
    r.needsToken = false
    r.needsClient = false
    r.redirectUri = null
    r.account = account
    r.connectedAt = Date.now()
    r.flow = null
    publishTools(id, tools)
    db().put('integrations', id, { account, connectedAt: r.connectedAt })
    log.info(`تكامل ${id}: متصل — ${tools.length} أداة`)
    broadcast()
    return true
  } catch (e) {
    client?.close()
    if (signal?.aborted) return false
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
    let session = r.session
    if (!session) {
      const found = await discover(id)
      if (!found.server) return cred
      session = {
        clientId: cred.clientId,
        clientSecret: cred.clientSecret,
        redirectUri: '',
        state: '',
        verifier: '',
        challenge: '',
        server: found.server,
        scope: PLATFORMS[id].scopes,
        resource: cred.resource
      }
    }
    const next = await refreshCredential(session, cred.refreshToken)
    saveSecret(`int:${id}`, JSON.stringify(next))
    return next
  } catch (e) {
    log.warn(`تعذّر تحديث تفويض ${id}`, errMsg(e))
    return null
  }
}

async function startGeneric(id: IntegrationId, flow: AbortController, manual?: { clientId?: string; clientSecret?: string }, force = false): Promise<void> {
  const kind = PLATFORMS[id].authKind
  const existing = force ? null : await freshCredential(id)
  if (existing && (await establish(id, existing.accessToken, flow.signal))) return
  if (kind === 'none') {
    await establish(id, '', flow.signal)
    return
  }
  if (kind === 'api-key') {
    const saved = force ? null : await tokenFor(id)
    if (saved && (await establish(id, saved, flow.signal))) return
    if (!saved && PLATFORMS[id].optionalToken && (await establish(id, '', flow.signal))) return
    const r = rt(id)
    r.needsToken = true
    broadcast()
    const opened = await openExternalUrl(PLATFORMS[id].keyUrl ?? PLATFORMS[id].docsUrl ?? PLATFORMS[id].url)
    if (opened) throw new Error(opened)
    return
  }
  const r = rt(id)
  if (!r.redirectUri) r.redirectUri = `http://127.0.0.1:${await findFreePort(48_200)}/callback`
  const found = await discover(id, flow.signal)
  if (!found.server) throw new Error('هذا الموصل لا يتطلب تفويضًا')
  if (!found.server.registrationEndpoint && !manual?.clientId) {
    r.needsClient = true
    broadcast()
    return
  }
  const session = await makeSession(id, r.redirectUri, manual, flow.signal)
  r.session = session
  const codePromise = waitForAuthCode(Number(new URL(session.redirectUri).port), session.state, flow.signal)
  codePromise.catch(() => {})
  const opened = await openExternalUrl(await authorizeUrl(session))
  if (opened) {
    flow.abort()
    fail(id, opened)
    return
  }
  const cred = await exchangeCode(session, await codePromise, flow.signal)
  saveSecret(`int:${id}`, JSON.stringify(cred))
  await establish(id, cred.accessToken, flow.signal)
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

async function startGitHub(flow: AbortController, force: boolean): Promise<void> {
  const existing = force ? null : readSecret('int:github')
  if (existing && (await establish('github', existing, flow.signal))) return
  const device = await githubDeviceStart()
  if (flow.signal.aborted) return
  const r = rt('github')
  r.pending = { userCode: device.user_code }
  broadcast()
  const opened = await openExternalUrl(device.verification_uri)
  if (opened) {
    flow.abort()
    fail('github', opened)
    return
  }
  const token = await githubDevicePoll(device, flow.signal)
  saveSecret('int:github', token)
  await establish('github', token, flow.signal)
}

async function startSupabase(flow: AbortController, force: boolean): Promise<void> {
  const existing = force ? null : await supabaseToken()
  if (existing && (await establish('supabase', existing, flow.signal))) return
  const { uri, port } = await supabaseRedirectUri()
  if (flow.signal.aborted) return
  const client = await registerSupabaseClient(uri)
  saveSecret('int:supabase:client', JSON.stringify(client))
  const verifier = randomUrl(48)
  const state = randomUrl(16)
  const codePromise = waitForAuthCode(port, state, flow.signal)
  codePromise.catch(() => {})
  const opened = await openExternalUrl(supabaseAuthorizeUrl(client, state, pkceChallenge(verifier)))
  if (opened) {
    flow.abort()
    fail('supabase', opened)
    return
  }
  const tokens = await exchangeSupabaseCode(client, await codePromise, verifier)
  saveSecret('int:supabase', JSON.stringify(tokens))
  await establish('supabase', tokens.accessToken, flow.signal)
}

export function connectIntegration(id: IntegrationId): IntegrationState[] {
  const force = rt(id).status === 'connected'
  const flow = begin(id)
  void (async () => {
    try {
      if (id === 'github') await startGitHub(flow, force)
      else if (id === 'supabase') await startSupabase(flow, force)
      else await startGeneric(id, flow, undefined, force)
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
  const previous = readSecret(`int:${id}`)
  r.flow?.abort()
  r.flow = null
  r.needsToken = false
  r.needsClient = false
  r.pending = null
  r.session = null
  r.status = 'connecting'
  r.detail = null
  broadcast()
  try {
    saveSecret(`int:${id}`, clean)
    if (!(await establish(id, clean))) {
      if (previous) saveSecret(`int:${id}`, previous)
      else deleteSecret(`int:${id}`)
    }
  } catch (e) {
    if (previous) saveSecret(`int:${id}`, previous)
    else deleteSecret(`int:${id}`)
    fail(id, errMsg(e))
  }
  return listIntegrations()
}

export function submitIntegrationClient(id: IntegrationId, clientId: string, clientSecret: string): IntegrationState[] {
  const flow = begin(id)
  void (async () => {
    try {
      await startGeneric(id, flow, { clientId: clientId.trim(), clientSecret: clientSecret.trim() })
    } catch (e) {
      if (!flow.signal.aborted) fail(id, errMsg(e))
    }
  })()
  return listIntegrations()
}

export function cancelIntegration(id: IntegrationId): IntegrationState[] {
  const r = rt(id)
  r.flow?.abort()
  r.flow = null
  if (r.status === 'connecting') {
    r.status = r.client ? 'connected' : 'disconnected'
    r.pending = null
    r.needsToken = false
    r.needsClient = false
    r.detail = null
    if (!r.client) {
      r.tools = []
      r.ops = []
      clearPlatformTools(id)
    }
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
  r.needsClient = false
  r.redirectUri = null
  r.connectedAt = null
  r.session = null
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
  const kind = PLATFORMS[id].authKind
  const oauth = kind === 'oauth-dcr' || kind === 'oauth-manual'
  const token = oauth && id !== 'supabase' ? ((await freshCredential(id))?.accessToken ?? null) : await tokenFor(id)
  if (token === null && kind !== 'none' && !PLATFORMS[id].optionalToken) fail(id, 'لا يوجد تفويض محفوظ — أعد الربط من مركز التكاملات')
  else await establish(id, token ?? '')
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
      const fresh = entry.platform === 'supabase' ? await supabaseToken(true) : ((await freshCredential(entry.platform, true))?.accessToken ?? null)
      const client = fresh && (await establish(entry.platform, fresh)) ? rt(entry.platform).client : null
      if (client) {
        const retry = await client.callTool(entry.tool, args, signal)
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

export function integrationsPromptSection(enabled?: IntegrationId[] | null): string {
  const lines = PLATFORM_IDS.filter((id) => isConnectorEnabled(enabled, id) && rt(id).status === 'connected' && rt(id).tools.length).map((id) => {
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
      const kind = PLATFORMS[id].authKind
      const oauth = kind === 'oauth-dcr' || kind === 'oauth-manual'
      const token = oauth && id !== 'supabase' ? ((await freshCredential(id))?.accessToken ?? null) : await tokenFor(id)
      if (token) await establish(id, token)
      else if (meta && (kind === 'none' || PLATFORMS[id].optionalToken)) await establish(id, '')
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
