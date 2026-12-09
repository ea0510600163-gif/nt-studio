import { createHash, randomBytes, timingSafeEqual } from 'crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http'
import { ACCOUNT_PUBLISHABLE_KEY, ACCOUNT_SERVICE_URL } from '@shared/accountService'
import { send } from './bus'
import { deleteSecret, readSecret, saveSecret } from './store/secrets'
import { openExternalUrl } from './util/openExternal'
import { log } from './logger'
import type { AccountActivation, AccountState, AccountWallet } from '@shared/ipc'

const SIGN_IN_URL = 'https://ea0510600163-gif.github.io/nt-studio-billing/sign-in.html'
const SESSION_KEY = 'account:session'
const FLOW_KEY = 'account:flow'
const DEVICE_KEY = 'account:device-key'
const FLOW_DURATION = 20 * 60 * 1000
const LICENSE = /^[A-Za-z0-9-]{8,64}$/

type AccountSession = { access_token: string; refresh_token: string; expires_at: number; user: { email: string; email_confirmed_at: string } }
type AccountFlow = { verifier: string; state: string; expires: number }
let error: string | null = null
let refreshPromise: Promise<AccountSession> | null = null
let refreshGeneration = -1
let generation = 0
let flowGeneration = 0
let signInServer: Server | null = null
let signInUrl: string | null = null
let walletRefreshTimer: ReturnType<typeof setTimeout> | null = null

function deviceKey(): string {
  const saved = readSecret(DEVICE_KEY)
  if (saved && /^[a-f0-9]{64}$/i.test(saved)) return saved
  const key = randomBytes(32).toString('hex')
  saveSecret(DEVICE_KEY, key)
  return key
}

function readStored<T>(key: string): T | null {
  const raw = readSecret(key)
  if (!raw) return null
  try { return JSON.parse(raw) as T } catch { throw new Error('account_storage_invalid') }
}

function validSession(value: AccountSession | null): value is AccountSession {
  return !!value && typeof value.access_token === 'string' && !!value.access_token && typeof value.refresh_token === 'string' && !!value.refresh_token && Number.isFinite(value.expires_at) && typeof value.user?.email === 'string' && !!value.user.email_confirmed_at
}

async function tokenRequest(body: Record<string, string>, grant: string): Promise<AccountSession> {
  const response = await fetch(`${ACCOUNT_SERVICE_URL}/auth/v1/token?grant_type=${grant}`, {
    method: 'POST',
    headers: { apikey: ACCOUNT_PUBLISHABLE_KEY, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000)
  })
  if (!response.ok) throw new Error(`account_auth_${response.status}`)
  const data = await response.json() as AccountSession
  if (!validSession(data)) throw new Error('account_invalid_session')
  return data
}

async function session(): Promise<AccountSession | null> {
  const saved = readStored<AccountSession>(SESSION_KEY)
  if (!saved) return null
  if (!validSession(saved)) throw new Error('account_invalid_session')
  if (saved.expires_at * 1000 > Date.now() + 60000) return saved
  const currentGeneration = generation
  if (!refreshPromise || refreshGeneration !== currentGeneration) {
    refreshGeneration = currentGeneration
    const pending = tokenRequest({ refresh_token: saved.refresh_token }, 'refresh_token').then((next) => {
      if (generation !== currentGeneration) throw new Error('account_session_changed')
      saveSecret(SESSION_KEY, JSON.stringify(next))
      return next
    }).finally(() => { if (refreshPromise === pending) refreshPromise = null })
    refreshPromise = pending
  }
  return refreshPromise
}

export async function accountAccessToken(): Promise<string | null> {
  return (await session())?.access_token ?? null
}

export async function accountMadarHeaders(): Promise<Record<string, string>> {
  const token = await accountAccessToken()
  if (!token) throw new Error('account_required')
  return { apikey: ACCOUNT_PUBLISHABLE_KEY, authorization: `Bearer ${token}` }
}

export async function activateAccountLicense(licenseKey: string): Promise<AccountActivation> {
  const key = licenseKey.trim()
  if (!LICENSE.test(key)) throw new Error('invalid_license')
  const token = await accountAccessToken()
  if (!token) throw new Error('account_required')
  const response = await fetch(`${ACCOUNT_SERVICE_URL}/functions/v1/license-activate`, {
    method: 'POST',
    headers: { apikey: ACCOUNT_PUBLISHABLE_KEY, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ license_key: key }),
    signal: AbortSignal.timeout(20000)
  })
  const data = await response.json().catch(() => null) as { status?: unknown; delta?: unknown; error?: unknown } | null
  if (!response.ok) throw new Error(typeof data?.error === 'string' ? `account_license_${data.error}` : 'account_license_unavailable')
  if (!data || !['applied', 'stale'].includes(String(data.status))) throw new Error('account_license_invalid_response')
  return { status: data.status as AccountActivation['status'], delta: Number.isSafeInteger(data.delta) ? data.delta as number : undefined }
}

export async function openAccountCheckout(plan: string | null): Promise<void> {
  const token = await accountAccessToken()
  if (!token) throw new Error('account_required')
  const response = await fetch(`${ACCOUNT_SERVICE_URL}/rest/v1/rpc/create_account_bridge_ticket`, {
    method: 'POST',
    headers: { apikey: ACCOUNT_PUBLISHABLE_KEY, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(15000)
  })
  if (!response.ok) throw new Error(`account_bridge_${response.status}`)
  const ticket = (await response.json()) as unknown
  if (typeof ticket !== 'string' || !/^[a-f0-9]{64}$/.test(ticket)) throw new Error('account_bridge_invalid')
  const url = new URL('https://ea0510600163-gif.github.io/nt-studio-billing/plans.html')
  const hash = new URLSearchParams({ bridge: ticket })
  if (plan === 'starter' || plan === 'plus' || plan === 'pro') hash.set('plan', plan)
  url.hash = hash.toString()
  const failure = await openExternalUrl(url.href)
  if (failure) throw new Error('account_open_browser_failed')
}

export function scheduleAccountWalletRefresh(): void {
  if (walletRefreshTimer) clearTimeout(walletRefreshTimer)
  walletRefreshTimer = setTimeout(() => {
    walletRefreshTimer = null
    void accountWallet().catch((error: unknown) => log.warn('تعذّر تحديث محفظة Madar', error instanceof Error ? error.message : String(error)))
  }, 600)
  walletRefreshTimer.unref?.()
}

export async function accountState(): Promise<AccountState> {
  try {
    const saved = await session()
    const flow = readStored<AccountFlow>(FLOW_KEY)
    return { authenticated: !!saved, email: saved?.user.email ?? null, pending: !!flow && flow.expires > Date.now(), error }
  } catch {
    return { authenticated: false, email: null, pending: false, error: 'account_unavailable' }
  }
}

async function notify(): Promise<void> {
  send('account:changed', await accountState())
}

function closeSignInServer(): void {
  if (signInServer) {
    signInServer.close()
    signInServer = null
  }
  signInUrl = null
}

function resultPage(ok: boolean): string {
  const title = ok ? 'تم تسجيل الدخول' : 'تعذّر إكمال تسجيل الدخول'
  const body = ok ? 'يمكنك العودة إلى Pilot.' : 'أعد المحاولة من داخل Pilot.'
  return `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><body style="margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center;background:#0d0e10;color:#e7e3da;font-family:system-ui,sans-serif"><main style="text-align:center"><h1 style="font-size:20px">${title}</h1><p style="color:#8b8a86">${body}</p></main></body></html>`
}

async function completeSignIn(code: string, state: string): Promise<boolean> {
  const flow = readStored<AccountFlow>(FLOW_KEY)
  if (!flow || flow.expires <= Date.now() || !/^[A-Za-z0-9_-]{16,128}$/.test(code) || !/^[A-Za-z0-9_-]{43}$/.test(state) || !/^[A-Za-z0-9_-]{43}$/.test(flow.state) || !timingSafeEqual(Buffer.from(state), Buffer.from(flow.state))) return false
  deleteSecret(FLOW_KEY)
  closeSignInServer()
  const currentGeneration = flowGeneration
  try {
    const next = await tokenRequest({ auth_code: code, code_verifier: flow.verifier }, 'pkce')
    if (flowGeneration !== currentGeneration) return false
    generation++
    saveSecret(SESSION_KEY, JSON.stringify(next))
    error = null
    await notify()
    return true
  } catch {
    if (flowGeneration !== currentGeneration) return false
    error = 'account_sign_in_failed'
    await notify()
    return false
  }
}

async function handleLoopback(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1')
  if (url.pathname !== '/') {
    res.writeHead(404)
    res.end()
    return
  }
  const code = url.searchParams.get('code') ?? ''
  const state = url.searchParams.get('state') ?? ''
  const ok = await completeSignIn(code, state).catch(() => false)
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
  res.end(resultPage(ok))
  closeSignInServer()
}

export async function startAccountSignIn(): Promise<void> {
  if (signInServer && signInUrl) {
    const failure = await openExternalUrl(signInUrl)
    if (failure) throw new Error('account_open_browser_failed')
    await notify()
    return
  }
  const currentGeneration = ++flowGeneration
  const verifier = randomBytes(32).toString('base64url')
  const state = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const server = createServer((req, res) => { void handleLoopback(req, res) })
  const port = await new Promise<number>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (address && typeof address === 'object') resolve(address.port)
      else reject(new Error('account_loopback_failed'))
    })
  }).catch((e: Error) => {
    server.close()
    throw e
  })
  if (flowGeneration !== currentGeneration) {
    server.close()
    return
  }
  saveSecret(FLOW_KEY, JSON.stringify({ verifier, state, expires: Date.now() + FLOW_DURATION }))
  error = null
  signInServer = server
  const timer = setTimeout(() => {
    if (signInServer === server) closeSignInServer()
  }, FLOW_DURATION)
  timer.unref()
  const url = new URL(SIGN_IN_URL)
  url.hash = new URLSearchParams({ challenge, state, port: String(port) }).toString()
  signInUrl = url.href
  const failure = await openExternalUrl(signInUrl)
  if (failure) {
    closeSignInServer()
    deleteSecret(FLOW_KEY)
    throw new Error('account_open_browser_failed')
  }
  await notify()
}

export async function handleAccountLink(raw: string): Promise<void> {
  let url: URL
  try { url = new URL(raw) } catch { return }
  if (url.protocol !== 'nt-studio:' || url.hostname !== 'account' || url.pathname !== '/sign-in' || url.username || url.password || url.port || url.hash) return
  const code = url.searchParams.get('code') ?? ''
  const state = url.searchParams.get('state') ?? ''
  await completeSignIn(code, state).catch(() => false)
}

export async function signOutAccount(): Promise<void> {
  const currentFlow = ++flowGeneration
  closeSignInServer()
  if (refreshPromise) await refreshPromise.catch(() => null)
  if (flowGeneration !== currentFlow) return
  const currentGeneration = ++generation
  let current: AccountSession | null = null
  let refreshFailed = false
  try { current = await session() } catch { refreshFailed = true }
  if (generation !== currentGeneration || flowGeneration !== currentFlow) return
  deleteSecret(SESSION_KEY)
  deleteSecret(FLOW_KEY)
  error = null
  await notify()
  if (refreshFailed) throw new Error('account_sign_out_remote_failed')
  if (current) {
    const response = await fetch(`${ACCOUNT_SERVICE_URL}/auth/v1/logout?scope=local`, {
      method: 'POST',
      headers: { apikey: ACCOUNT_PUBLISHABLE_KEY, authorization: `Bearer ${current.access_token}` },
      signal: AbortSignal.timeout(15000)
    })
    if (!response.ok && response.status !== 401) throw new Error('account_sign_out_failed')
  }
}

export async function accountWallet(): Promise<AccountWallet> {
  try {
    const token = await accountAccessToken()
    if (!token) throw new Error('account_required')
    const headers = { apikey: ACCOUNT_PUBLISHABLE_KEY, authorization: `Bearer ${token}`, 'content-type': 'application/json' }
    const claim = await fetch(`${ACCOUNT_SERVICE_URL}/rest/v1/rpc/claim_welcome_credits`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_device_key: deviceKey() }),
      signal: AbortSignal.timeout(15000)
    })
    if (!claim.ok) throw new Error('account_welcome_unavailable')
    const grant = await claim.json() as { status?: unknown }
    if (!grant || !['granted', 'already_claimed', 'temporarily_unavailable'].includes(String(grant.status))) throw new Error('account_welcome_invalid')
    const response = await fetch(`${ACCOUNT_SERVICE_URL}/functions/v1/billing-wallet`, {
      method: 'POST',
      headers,
      body: '{}',
      signal: AbortSignal.timeout(15000)
    })
    if (!response.ok) throw new Error('account_wallet_unavailable')
    const wallet = await response.json() as AccountWallet
    if (typeof wallet.plan_id !== 'string' || typeof wallet.subscription_status !== 'string' || !Number.isFinite(wallet.credits) || !Number.isFinite(wallet.reserved) || !Number.isFinite(wallet.available)) throw new Error('account_wallet_invalid')
    send('account:wallet-changed', { wallet, error: null })
    return wallet
  } catch (error) {
    send('account:wallet-changed', { wallet: null, error: 'account_wallet_unavailable' })
    throw error
  }
}
