import { createHash, randomBytes } from 'crypto'
import { createServer } from 'http'
import { findFreePort } from '../ports'
import { pollToken, requestDeviceCode } from '../publish/github'
import { errMsg } from '../util/index'

const GITHUB_API = 'https://api.github.com'
const SUPABASE_AS = 'https://api.supabase.com'
const SUPABASE_RESOURCE = 'https://mcp.supabase.com/mcp'
const SUPABASE_SCOPES = 'organizations:read projects:read projects:write database:read database:write'
const GUMROAD_API = 'https://api.gumroad.com/v2'
const CALLBACK_TIMEOUT_MS = 300_000

type GithubDevice = Awaited<ReturnType<typeof requestDeviceCode>>

export const githubDeviceStart = (): Promise<GithubDevice> => requestDeviceCode('repo read:user')
export const githubDevicePoll = (device: GithubDevice, signal: AbortSignal): Promise<string> => pollToken(device, signal)

export async function githubAccount(token: string): Promise<string | null> {
  const res = await fetch(`${GITHUB_API}/user`, {
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' }
  })
  if (!res.ok) return null
  const data = (await res.json()) as { login?: string }
  return data.login ?? null
}

export interface SupabaseClient {
  clientId: string
  clientSecret: string
  redirectUri: string
}

export interface SupabaseTokens {
  accessToken: string
  refreshToken: string | null
  expiresAt: number
}

export const randomUrl = (bytes = 32): string => randomBytes(bytes).toString('base64url')
export const pkceChallenge = (verifier: string): string => createHash('sha256').update(verifier).digest('base64url')

export async function supabaseRedirectUri(): Promise<{ uri: string; port: number }> {
  const port = await findFreePort(48_000)
  return { uri: `http://127.0.0.1:${port}/callback`, port }
}

export async function registerSupabaseClient(redirectUri: string): Promise<SupabaseClient> {
  const res = await fetch(`${SUPABASE_AS}/platform/oauth/apps/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      client_name: 'NT Studio',
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: 'client_secret_post',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code']
    })
  })
  if (!res.ok) throw new Error(`تعذّر تسجيل عميل التفويض (${res.status})`)
  const data = (await res.json()) as { client_id?: string; client_secret?: string }
  if (!data.client_id || !data.client_secret) throw new Error('استجابة تسجيل عميل التفويض غير مكتملة')
  return { clientId: data.client_id, clientSecret: data.client_secret, redirectUri }
}

export function supabaseAuthorizeUrl(client: SupabaseClient, state: string, challenge: string): string {
  const url = new URL(`${SUPABASE_AS}/v1/oauth/authorize`)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', client.clientId)
  url.searchParams.set('redirect_uri', client.redirectUri)
  url.searchParams.set('scope', SUPABASE_SCOPES)
  url.searchParams.set('code_challenge', challenge)
  url.searchParams.set('code_challenge_method', 'S256')
  url.searchParams.set('state', state)
  url.searchParams.set('resource', SUPABASE_RESOURCE)
  return url.href
}

async function tokenRequest(body: Record<string, string>): Promise<SupabaseTokens> {
  const res = await fetch(`${SUPABASE_AS}/v1/oauth/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams(body)
  })
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string }
  if (!res.ok || !data.access_token) throw new Error(data.error_description ?? data.error ?? `فشل تبادل الرمز (${res.status})`)
  return { accessToken: data.access_token, refreshToken: data.refresh_token ?? null, expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000 }
}

export const exchangeSupabaseCode = (client: SupabaseClient, code: string, verifier: string): Promise<SupabaseTokens> =>
  tokenRequest({
    grant_type: 'authorization_code',
    code,
    redirect_uri: client.redirectUri,
    client_id: client.clientId,
    client_secret: client.clientSecret,
    code_verifier: verifier,
    resource: SUPABASE_RESOURCE
  })

export const refreshSupabaseToken = async (client: SupabaseClient, refreshToken: string): Promise<SupabaseTokens> => {
  const next = await tokenRequest({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: client.clientId,
    client_secret: client.clientSecret,
    resource: SUPABASE_RESOURCE
  })
  return { ...next, refreshToken: next.refreshToken ?? refreshToken }
}

export async function supabaseAccount(token: string): Promise<string | null> {
  const res = await fetch(`${SUPABASE_AS}/v1/organizations`, { headers: { authorization: `Bearer ${token}`, accept: 'application/json' } })
  if (!res.ok) return null
  const data = (await res.json().catch(() => null)) as { name?: string }[] | null
  return Array.isArray(data) ? (data[0]?.name ?? null) : null
}

export function waitForAuthCode(port: number, state: string, signal: AbortSignal): Promise<string> {
  if (signal.aborted) return Promise.reject(new Error('أُلغي الربط'))
  return new Promise<string>((resolve, reject) => {
    let settled = false
    const finish = (fn: () => void) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
      server.close()
      fn()
    }
    const server = createServer((req, res) => {
      let url: URL
      try {
        url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`)
      } catch {
        res.writeHead(400).end()
        return
      }
      if (url.pathname !== '/callback') {
        res.writeHead(404).end()
        return
      }
      const code = url.searchParams.get('code')
      const error = url.searchParams.get('error')
      const gotState = url.searchParams.get('state')
      if (!code && !error) {
        res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' }).end('طلب غير صالح')
        return
      }
      if (gotState !== state) {
        res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' }).end('حالة تفويض غير مطابقة')
        return
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end('<!doctype html><meta charset="utf-8"><title>NT Studio</title><body style="margin:0;height:100vh;display:grid;place-items:center;background:#1d1d1d;color:#f0f0f0;font-family:sans-serif"><p>تم التفويض. أغلق هذه الصفحة وعُد إلى NT Studio.</p></body>')
      finish(() => {
        if (error) reject(new Error(`رُفض التفويض: ${error}`))
        else resolve(code!)
      })
    })
    const onAbort = () => finish(() => reject(new Error('أُلغي الربط')))
    const timer = setTimeout(() => finish(() => reject(new Error('انتهت مهلة انتظار التفويض في المتصفح'))), CALLBACK_TIMEOUT_MS)
    signal.addEventListener('abort', onAbort, { once: true })
    server.on('error', (e) => finish(() => reject(new Error(`تعذّر فتح منفذ الاستقبال المحلي: ${errMsg(e)}`))))
    server.listen(port, '127.0.0.1')
  })
}

export async function gumroadAccount(token: string): Promise<string | null> {
  const res = await fetch(`${GUMROAD_API}/user`, { headers: { authorization: `Bearer ${token}`, accept: 'application/json' } })
  if (res.status === 401) throw new Error('التوكن غير صالح أو منتهي الصلاحية')
  if (!res.ok) throw new Error(`Gumroad ${res.status}`)
  const data = (await res.json().catch(() => ({}))) as { user?: { name?: string; email?: string } }
  return data.user?.name || data.user?.email || null
}
