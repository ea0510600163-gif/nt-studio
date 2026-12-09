import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { parseServiceRegistration, resolveOpencodeCmd, buildModelSwitchBody, extractAssistantText, extractRetryError, extractUsage } from '../env/opencodeToolLink'
import { abortError, errMsg } from '../util/index'
import { LIMITS } from '../config'
import { log, registerSecret } from '../logger'
import type { Block, LlmHandlers, LlmRequest, LlmResult } from './types'
import { LlmError } from './types'

interface OcServer {
  base: string
  auth: Record<string, string>
  proc: ChildProcess | null
}

let serverPromise: Promise<OcServer> | null = null
const sessions = new Map<string, { id: string; greeted: boolean; modelKey: string }>()

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer()
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const address = srv.address()
      const port = typeof address === 'object' && address ? address.port : 0
      srv.close(() => resolve(port))
    })
  })
}

async function workspaceCwd(): Promise<string> {
  try {
    const { getSettings } = await import('../store/providers')
    return getSettings().workspaceRoot || process.cwd()
  } catch {
    return process.cwd()
  }
}

const basicAuth = (password: string): Record<string, string> => ({ authorization: 'Basic ' + Buffer.from(`opencode:${password}`).toString('base64') })

async function probeInfo(base: string, auth: Record<string, string>): Promise<boolean> {
  try {
    const res = await fetch(`${base}/api/info`, { headers: auth, signal: AbortSignal.timeout(5000) })
    return res.ok
  } catch {
    return false
  }
}

function serviceRegistrationPath(): string {
  const stateHome = process.env.XDG_STATE_HOME
  return stateHome ? join(stateHome, 'opencode', 'service.json') : join(homedir(), '.local', 'state', 'opencode', 'service.json')
}

async function trySharedService(): Promise<OcServer | null> {
  try {
    const path = serviceRegistrationPath()
    if (!existsSync(path)) return null
    const parsed = parseServiceRegistration(readFileSync(path, 'utf8'))
    if (!parsed) return null
    registerSecret(parsed.password)
    if (await probeInfo(parsed.url, basicAuth(parsed.password))) {
      log.info(`متصل بخدمة OpenCode الخلفية على ${parsed.url}`)
      return { base: parsed.url, auth: basicAuth(parsed.password), proc: null }
    }
  } catch {}
  return null
}

async function startOwnServer(): Promise<OcServer> {
  const cmd = resolveOpencodeCmd()
  if (!cmd) throw new LlmError('أداة OpenCode غير مثبّتة على هذا الجهاز (لا يوجد أمر opencode في PATH)', undefined, false)
  const port = await freePort()
  const base = `http://127.0.0.1:${port}`
  const password = randomBytes(24).toString('hex')
  registerSecret(password)
  const quoted = /\s/.test(cmd) ? `"${cmd}"` : cmd
  const proc = spawn('cmd.exe', ['/d', '/s', '/c', quoted, 'serve', '--port', String(port), '--hostname', '127.0.0.1'], {
    cwd: await workspaceCwd(),
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, OPENCODE_PASSWORD: password }
  })
  const auth = basicAuth(password)
  const deadline = Date.now() + 45000
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) throw new LlmError(`توقف خادم OpenCode المحلي أثناء البدء (رمز ${proc.exitCode})`, undefined, true)
    if (await probeInfo(base, auth)) {
      log.info(`خادم OpenCode المحلي جاهز على ${base}`)
      return { base, auth, proc }
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  try {
    proc.kill()
  } catch {}
  throw new LlmError('تأخّر بدء خادم OpenCode المحلي', undefined, true)
}

async function startServer(): Promise<OcServer> {
  const shared = await trySharedService()
  if (shared) return shared
  const own = await startOwnServer()
  own.proc?.on('exit', () => {
    serverPromise = null
    sessions.clear()
  })
  process.once('exit', () => {
    try {
      own.proc?.kill()
    } catch {}
  })
  return own
}

function ensureServer(): Promise<OcServer> {
  if (!serverPromise)
    serverPromise = startServer().catch((e) => {
      serverPromise = null
      throw e
    })
  return serverPromise
}

async function ocJson(server: OcServer, path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<{ status: number; data: unknown }> {
  const res = await fetch(`${server.base}${path}`, {
    method: init.method ?? 'GET',
    headers: { 'content-type': 'application/json', ...server.auth },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    signal: init.signal
  })
  const text = await res.text().catch(() => '')
  let parsed: unknown = null
  try {
    parsed = text ? (JSON.parse(text) as unknown) : null
  } catch {}
  const data = parsed && typeof parsed === 'object' && 'data' in (parsed as Record<string, unknown>) ? (parsed as Record<string, unknown>).data : parsed
  return { status: res.status, data }
}

function lastUserText(req: LlmRequest): string {
  for (let i = req.messages.length - 1; i >= 0; i--) {
    const msg = req.messages[i]
    if (msg.role !== 'user') continue
    const text = msg.content
      .map((b) => {
        if (b.type === 'text') return b.text
        if (b.type === 'tool_result') return b.content
        return ''
      })
      .join('\n')
      .trim()
    if (text) return text
  }
  return ''
}

const POLL_MS = 1200
const EMPTY_TIMEOUT_POLLS = 500
const STABLE_TEXT_POLLS = 6

export async function runOpenCodeTool(req: LlmRequest, h: LlmHandlers): Promise<LlmResult> {
  if (req.signal.aborted) throw abortError()
  const server = await ensureServer()
  const key = req.sessionId ?? req.target.provider.id
  let session = sessions.get(key)
  if (!session) {
    const created = await ocJson(server, '/api/session', { method: 'POST', body: { title: 'NT Studio', location: { directory: await workspaceCwd() } }, signal: req.signal }).catch((e) => {
      if (req.signal.aborted) throw abortError()
      throw new LlmError(`تعذّر إنشاء جلسة OpenCode: ${errMsg(e)}`, undefined, true)
    })
    const id = (created.data as { id?: string } | null)?.id
    if (created.status >= 400 || !id) throw new LlmError(`تعذّر إنشاء جلسة OpenCode (HTTP ${created.status})`, created.status, created.status >= 500)
    session = { id, greeted: false, modelKey: '' }
    sessions.set(key, session)
  }
  if (session.modelKey !== req.target.model.id) {
    const switched = await ocJson(server, `/api/session/${session.id}/model`, { method: 'POST', body: buildModelSwitchBody(req.target.model.id), signal: req.signal }).catch((e) => {
      if (req.signal.aborted) throw abortError()
      throw new LlmError(`تعذّر تبديل نموذج جلسة OpenCode: ${errMsg(e)}`, undefined, true)
    })
    if (switched.status >= 400) throw new LlmError(`رفض OpenCode تبديل النموذج (HTTP ${switched.status})`, switched.status, switched.status >= 500)
    session.modelKey = req.target.model.id
  }
  const onAbort = () => {
    void ocJson(server, `/api/session/${session.id}/interrupt`, { method: 'POST', body: {} }).catch(() => {})
  }
  req.signal.addEventListener('abort', onAbort, { once: true })
  try {
    const userText = lastUserText(req)
    if (!userText) throw new LlmError('لا يوجد نص لإرساله إلى أداة OpenCode', undefined, false)
    const promptText = session.greeted ? userText : `${req.system}\n\n---\n${userText}`
    const prompt = await ocJson(server, `/api/session/${session.id}/prompt`, {
      method: 'POST',
      body: { text: promptText },
      signal: req.signal
    }).catch((e) => {
      if (req.signal.aborted) throw abortError()
      throw new LlmError(`تعذّر إرسال الرسالة إلى OpenCode: ${errMsg(e)}`, undefined, true)
    })
    if (prompt.status >= 400) {
      const detail = JSON.stringify(prompt.data ?? '').slice(0, 300)
      throw new LlmError(`رفض OpenCode الرسالة (HTTP ${prompt.status})${detail ? `: ${detail}` : ''}`, prompt.status, prompt.status === 429 || prompt.status >= 500)
    }
    session.greeted = true

    let waitDone = false
    const waitPromise = ocJson(server, `/api/experimental/session/${session.id}/wait`, { method: 'POST', body: {}, signal: req.signal })
      .then(() => {
        waitDone = true
      })
      .catch(() => {
        waitDone = true
      })
    void waitPromise

    let sentText = ''
    let lastAssistant: unknown = null
    let emptyPolls = 0
    let stablePolls = 0
    const deadline = Date.now() + LIMITS.llmTotalMs
    for (;;) {
      if (req.signal.aborted) throw abortError()
      if (Date.now() > deadline) throw new LlmError('تجاوز انتظار رد OpenCode المهلة الإجمالية — أُجهض الانتظار', undefined, true)
      await new Promise((r) => setTimeout(r, POLL_MS))
      const list = await ocJson(server, `/api/session/${session.id}/message`, { signal: req.signal }).catch(() => null)
      const items = Array.isArray(list?.data) ? (list.data as unknown[]) : []
      const assistants = items.filter((m) => m && typeof m === 'object' && (m as { type?: unknown }).type === 'assistant')
      const assistant = [...assistants].reverse().find((m) => extractAssistantText(m).trim()) ?? assistants[assistants.length - 1]
      if (assistant) {
        const latest = assistants[assistants.length - 1]
        const retryError = extractRetryError(latest)
        if (retryError) throw new LlmError(`OpenCode: ${retryError}`, 429, false)
        const text = extractAssistantText(assistant)
        if (text) {
          emptyPolls = 0
          if (text.startsWith(sentText) && text.length > sentText.length) {
            h.onText(text.slice(sentText.length))
            sentText = text
            stablePolls = 0
          } else {
            stablePolls++
          }
          if (waitDone || stablePolls >= STABLE_TEXT_POLLS) {
            lastAssistant = assistant
            break
          }
        } else {
          emptyPolls++
        }
        lastAssistant = assistant
      } else {
        emptyPolls++
      }
      if (emptyPolls >= EMPTY_TIMEOUT_POLLS) throw new LlmError('طال انتظار رد OpenCode دون أي محتوى', undefined, true)
    }

    const finalText = lastAssistant ? extractAssistantText(lastAssistant) : sentText
    if (!finalText.trim()) throw new LlmError('لم يرجع OpenCode أي رد نصي', undefined, true)
    if (!sentText.startsWith(finalText) && finalText.length > sentText.length) h.onText(finalText.slice(sentText.length))
    const usage = extractUsage(lastAssistant)
    const content: Block[] = [{ type: 'text', text: finalText }]
    return { content, stop: 'end', truncated: !waitDone, usage }
  } finally {
    req.signal.removeEventListener('abort', onAbort)
  }
}
