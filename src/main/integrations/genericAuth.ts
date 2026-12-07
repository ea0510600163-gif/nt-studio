import { createHash, randomBytes } from 'crypto'
import { findFreePort } from '../ports'
import { errMsg } from '../util/index'
import type { IntegrationId } from '@shared/types'
import { PLATFORMS } from '@shared/integrations'

export interface AuthServer {
  authorizationEndpoint: string
  tokenEndpoint: string
  registrationEndpoint?: string
  revocationEndpoint?: string
  scopesSupported?: string[]
  pkce: string[]
}

interface ProtectedResource {
  authorizationServers: string[]
  scopesSupported?: string[]
  resource?: string
}

export interface OAuthSession {
  clientId: string
  clientSecret?: string
  redirectUri: string
  state: string
  verifier: string
  challenge: string
  server: AuthServer
  scope?: string
  resource?: string
}

export interface StoredCredential {
  accessToken: string
  refreshToken?: string
  expiresAt?: number
  clientId?: string
  clientSecret?: string
  resource?: string
  tokenType?: string
}

const json = async <T>(url: string, init?: RequestInit, signal?: AbortSignal): Promise<T> => {
  const res = await fetch(url, { ...init, signal })
  const text = await res.text()
  let data: unknown
  try { data = JSON.parse(text) } catch { throw new Error(`استجابة غير صالحة من ${new URL(url).host}: ${text.slice(0, 160)}`) }
  if (!res.ok) {
    const d = data as { error_description?: string; error?: string; message?: string }
    throw new Error(d?.error_description ?? d?.error ?? d?.message ?? `HTTP ${res.status}`)
  }
  return data as T
}

function challengeHeader(raw: string): { resource?: string; scope?: string; authorizationUri?: string } {
  const resource = /resource_metadata="([^"]+)"/i.exec(raw)?.[1]
  const scope = /(?:^|[\s,])scope="([^"]+)"/i.exec(raw)?.[1]
  const authorizationUri = /authorization_uri="([^"]+)"/i.exec(raw)?.[1]
  return { resource, scope, authorizationUri }
}

async function probe(serverUrl: string, signal?: AbortSignal): Promise<{ challenge: ReturnType<typeof challengeHeader>; needsAuth: boolean }> {
  const res = await fetch(serverUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'NT Studio', version: '1.0.0' } } }),
    signal
  })
  if (res.ok) {
    await res.body?.cancel().catch(() => {})
    return { challenge: {}, needsAuth: false }
  }
  return { challenge: challengeHeader(res.headers.get('www-authenticate') ?? ''), needsAuth: true }
}

async function protectedResource(metadataUrl: string, signal?: AbortSignal): Promise<ProtectedResource> {
  const d = await json<Record<string, unknown>>(metadataUrl, undefined, signal)
  const servers = Array.isArray(d.authorization_servers) ? d.authorization_servers.filter((x): x is string => typeof x === 'string') : []
  return {
    authorizationServers: servers,
    scopesSupported: Array.isArray(d.scopes_supported) ? d.scopes_supported.filter((x): x is string => typeof x === 'string') : undefined,
    resource: typeof d.resource === 'string' ? d.resource : undefined
  }
}

function metadataCandidates(as: string, serverUrl: string, explicit?: string): string[] {
  const out: string[] = []
  if (explicit) out.push(explicit)
  const normalized = as.replace(/\/+$/, '')
  out.push(`${normalized}/.well-known/oauth-authorization-server`)
  try {
    const u = new URL(normalized)
    out.push(`${u.origin}/.well-known/oauth-authorization-server`)
  } catch {}
  try {
    out.push(`${new URL(serverUrl).origin}/.well-known/oauth-authorization-server`)
  } catch {}
  return [...new Set(out)]
}

async function authServer(as: string, serverUrl: string, explicit?: string, signal?: AbortSignal): Promise<AuthServer> {
  for (const url of metadataCandidates(as, serverUrl, explicit)) {
    try {
      const d = await json<Record<string, unknown>>(url, undefined, signal)
      if (typeof d.authorization_endpoint !== 'string' || typeof d.token_endpoint !== 'string') continue
      return {
        authorizationEndpoint: d.authorization_endpoint,
        tokenEndpoint: d.token_endpoint,
        registrationEndpoint: typeof d.registration_endpoint === 'string' ? d.registration_endpoint : undefined,
        revocationEndpoint: typeof d.revocation_endpoint === 'string' ? d.revocation_endpoint : undefined,
        scopesSupported: Array.isArray(d.scopes_supported) ? d.scopes_supported.filter((x): x is string => typeof x === 'string') : undefined,
        pkce: Array.isArray(d.code_challenge_methods_supported) ? d.code_challenge_methods_supported.filter((x): x is string => typeof x === 'string') : ['S256']
      }
    } catch {}
  }
  throw new Error(`لم يُعثر على بيانات خادم التفويض لـ ${as}`)
}

export async function discover(id: IntegrationId, signal?: AbortSignal): Promise<{ needsAuth: boolean; server?: AuthServer; scope?: string; resource?: string }> {
  const connector = PLATFORMS[id]
  const { challenge, needsAuth } = await probe(connector.url, signal)
  if (!needsAuth) return { needsAuth: false }
  const metadataUrl = challenge.resource ?? new URL('/.well-known/oauth-protected-resource' + new URL(connector.url).pathname, connector.url).href
  let resource: ProtectedResource | null = null
  try { resource = await protectedResource(metadataUrl, signal) } catch {}
  const as = resource?.authorizationServers?.[0] ?? new URL(connector.url).origin
  const server = await authServer(as, connector.url, challenge.authorizationUri, signal)
  const scope = challenge.scope ?? connector.scopes ?? resource?.scopesSupported?.join(' ')
  return { needsAuth: true, server, scope, resource: resource?.resource }
}

export async function registerClient(server: AuthServer, redirectUri: string, signal?: AbortSignal): Promise<{ clientId: string; clientSecret?: string }> {
  if (!server.registrationEndpoint) throw new Error('هذا الموصل لا يدعم تسجيل العملاء التلقائي — أدخل Client ID وClient Secret')
  const body = {
    client_name: 'NT Studio',
    redirect_uris: [redirectUri],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'client_secret_post',
    scope: ''
  }
  const d = await json<{ client_id?: string; client_secret?: string }>(server.registrationEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  }, signal)
  if (!d.client_id) throw new Error('استجابة تسجيل العميل غير مكتملة')
  return { clientId: d.client_id, clientSecret: d.client_secret }
}

export async function authorizeUrl(session: OAuthSession): Promise<string> {
  const url = new URL(session.server.authorizationEndpoint)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', session.clientId)
  url.searchParams.set('redirect_uri', session.redirectUri)
  url.searchParams.set('code_challenge', session.challenge)
  url.searchParams.set('code_challenge_method', 'S256')
  url.searchParams.set('state', session.state)
  if (session.scope) url.searchParams.set('scope', session.scope)
  if (session.resource) url.searchParams.set('resource', session.resource)
  return url.href
}

const form = (values: Record<string, string | undefined>): URLSearchParams => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(values)) if (v) p.set(k, v)
  return p
}

export async function exchangeCode(session: OAuthSession, code: string, signal?: AbortSignal): Promise<StoredCredential> {
  const d = await json<{ access_token?: string; refresh_token?: string; expires_in?: number; token_type?: string; error?: string; error_description?: string }>(session.server.tokenEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: form({
      grant_type: 'authorization_code',
      code,
      redirect_uri: session.redirectUri,
      client_id: session.clientId,
      client_secret: session.clientSecret,
      code_verifier: session.verifier,
      resource: session.resource
    })
  }, signal)
  if (!d.access_token) throw new Error(d.error_description ?? d.error ?? 'لم يُرجع خادم التفويض توكنًا')
  return {
    accessToken: d.access_token,
    refreshToken: d.refresh_token,
    expiresAt: d.expires_in ? Date.now() + d.expires_in * 1000 : undefined,
    clientId: session.clientId,
    clientSecret: session.clientSecret,
    resource: session.resource,
    tokenType: d.token_type
  }
}

export async function refreshCredential(session: OAuthSession, refreshToken: string, signal?: AbortSignal): Promise<StoredCredential> {
  const d = await json<{ access_token?: string; refresh_token?: string; expires_in?: number; token_type?: string; error?: string; error_description?: string }>(session.server.tokenEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: form({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: session.clientId,
      client_secret: session.clientSecret,
      resource: session.resource
    })
  }, signal)
  if (!d.access_token) throw new Error(d.error_description ?? d.error ?? 'فشل تحديث التوكن')
  return {
    accessToken: d.access_token,
    refreshToken: d.refresh_token ?? refreshToken,
    expiresAt: d.expires_in ? Date.now() + d.expires_in * 1000 : undefined,
    clientId: session.clientId,
    clientSecret: session.clientSecret,
    resource: session.resource,
    tokenType: d.token_type
  }
}

export async function revokeCredential(server: AuthServer, token: string, clientId?: string, clientSecret?: string): Promise<void> {
  if (!server.revocationEndpoint) return
  try {
    await fetch(server.revocationEndpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form({ token, client_id: clientId, client_secret: clientSecret, token_type_hint: 'access_token' })
    })
  } catch {}
}

export async function makeSession(id: IntegrationId, manual?: { clientId?: string; clientSecret?: string }, signal?: AbortSignal): Promise<OAuthSession> {
  const found = await discover(id, signal)
  if (!found.server) throw new Error('هذا الموصل لا يتطلب تفويضًا')
  const port = await findFreePort(48_200)
  const redirectUri = `http://127.0.0.1:${port}/callback`
  const client = manual?.clientId
    ? { clientId: manual.clientId, clientSecret: manual.clientSecret }
    : await registerClient(found.server, redirectUri, signal)
  const verifier = randomBytes(48).toString('base64url')
  return {
    clientId: client.clientId,
    clientSecret: client.clientSecret,
    redirectUri,
    state: randomBytes(18).toString('base64url'),
    verifier,
    challenge: createHash('sha256').update(verifier).digest('base64url'),
    server: found.server,
    scope: found.scope,
    resource: found.resource
  }
}

export const credentialError = (e: unknown): string => errMsg(e)
