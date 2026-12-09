import { ACCOUNT_PUBLISHABLE_KEY, ACCOUNT_SERVICE_URL } from '@shared/accountService'
import { accountAccessToken, accountUserId } from './account'
import { log } from './logger'

const CHAT_ID_RE = /^[A-Za-z0-9_-]{1,128}$/
const PUSH_DEBOUNCE_MS = 800
const PULL_LIMIT = 200

export interface CloudChatRow {
  chat_id: string
  title: string
  updated_at: string
  data: { meta: { id: string; title: string; updatedAt: number; [key: string]: unknown }; messages: unknown[] }
}

export function parseCloudRow(raw: unknown): CloudChatRow | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const chatId = r.chat_id
  const updatedAt = r.updated_at
  const data = r.data as Record<string, unknown> | null
  if (typeof chatId !== 'string' || !CHAT_ID_RE.test(chatId)) return null
  if (typeof updatedAt !== 'string' || !Number.isFinite(Date.parse(updatedAt))) return null
  if (!data || typeof data !== 'object') return null
  const meta = data.meta as Record<string, unknown> | null
  if (!meta || typeof meta !== 'object' || meta.id !== chatId || typeof meta.updatedAt !== 'number' || !Number.isFinite(meta.updatedAt)) return null
  if (!Array.isArray(data.messages)) return null
  return { chat_id: chatId, title: typeof r.title === 'string' ? r.title : '', updated_at: updatedAt, data: data as CloudChatRow['data'] }
}

export function shouldApplyCloud(localUpdatedMs: number | null, cloudUpdatedMs: number): boolean {
  return cloudUpdatedMs > (localUpdatedMs ?? -1)
}

async function loadDb() {
  const m = await import('./store/db')
  return m.db()
}

async function rest(path: string, init: RequestInit): Promise<Response> {
  const token = await accountAccessToken()
  if (!token) throw new Error('account_required')
  return fetch(`${ACCOUNT_SERVICE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: ACCOUNT_PUBLISHABLE_KEY, authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(20000)
  })
}

export async function pushChat(chatId: string): Promise<boolean> {
  if (!CHAT_ID_RE.test(chatId)) return false
  const uid = await accountUserId()
  if (!uid) return false
  const db = await loadDb()
  const meta = db.get<CloudChatRow['data']['meta']>('sessions', chatId)
  if (!meta) return false
  const messages = db.msgs(chatId)
  const body = {
    user_id: uid,
    chat_id: chatId,
    title: typeof meta.title === 'string' ? meta.title : '',
    updated_at: new Date(meta.updatedAt).toISOString(),
    data: { meta, messages }
  }
  const res = await rest('user_chats?on_conflict=user_id,chat_id', {
    method: 'POST',
    headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(body)
  })
  if (!res.ok) {
    log.warn(`تعذّر رفع المحادثة ${chatId} إلى الحساب (HTTP ${res.status})`)
    return false
  }
  return true
}

const pushTimers = new Map<string, ReturnType<typeof setTimeout>>()

export function scheduleChatPush(chatId: string): void {
  const existing = pushTimers.get(chatId)
  if (existing) clearTimeout(existing)
  const timer = setTimeout(() => {
    pushTimers.delete(chatId)
    void pushChat(chatId).catch((e) => log.warn('فشلت مزامنة محادثة إلى الحساب', e instanceof Error ? e.message : String(e)))
  }, PUSH_DEBOUNCE_MS)
  timer.unref?.()
  pushTimers.set(chatId, timer)
}

export async function pullAccountChats(): Promise<{ applied: number; uploaded: number }> {
  const uid = await accountUserId()
  if (!uid) return { applied: 0, uploaded: 0 }
  const db = await loadDb()
  const res = await rest(`user_chats?user_id=eq.${uid}&select=chat_id,title,updated_at,data&order=updated_at.desc&limit=${PULL_LIMIT}`, { method: 'GET' })
  if (!res.ok) throw new Error(`account_chats_pull_${res.status}`)
  const rows = (await res.json()) as unknown[]
  let applied = 0
  const cloudIds = new Set<string>()
  for (const raw of rows) {
    const row = parseCloudRow(raw)
    if (!row) continue
    cloudIds.add(row.chat_id)
    const local = db.get<{ updatedAt?: number }>('sessions', row.chat_id)
    const localMs = local && typeof local.updatedAt === 'number' ? local.updatedAt : null
    if (shouldApplyCloud(localMs, Date.parse(row.updated_at))) {
      db.put('sessions', row.chat_id, row.data.meta)
      db.msgReplace(row.chat_id, row.data.messages)
      applied++
    }
  }
  let uploaded = 0
  for (const meta of db.all<{ id: string }>('sessions')) {
    if (cloudIds.has(meta.id)) continue
    if (await pushChat(meta.id).catch(() => false)) uploaded++
  }
  log.info(`مزامنة الحساب: طُبّقت ${applied} محادثة سحابية ورُفعت ${uploaded} محلية`)
  return { applied, uploaded }
}

export async function onAccountSignedIn(): Promise<void> {
  await pullAccountChats()
}

export function scheduleAccountChatPull(): void {
  void pullAccountChats().catch((e) => log.warn('تعذّرت مزامنة محادثات الحساب عند بدء التشغيل', e instanceof Error ? e.message : String(e)))
}

export async function deleteAccountChats(chatIds: string[]): Promise<void> {
  const ids = chatIds.filter((id) => CHAT_ID_RE.test(id))
  if (!ids.length) return
  const uid = await accountUserId()
  if (!uid) return
  const res = await rest(`user_chats?user_id=eq.${uid}&chat_id=in.(${ids.join(',')})`, { method: 'DELETE' })
  if (!res.ok) log.warn(`تعذّر حذف محادثات سحابية (HTTP ${res.status})`)
}
