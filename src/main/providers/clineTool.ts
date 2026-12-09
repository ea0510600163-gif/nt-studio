import { spawn, execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { clineKeyFor, parseClineLine, parseClineProviders, resolveToolCmd } from '../env/clineToolLink'
import { abortError, errMsg } from '../util/index'
import { registerSecret } from '../logger'
import type { Block, LlmHandlers, LlmRequest, LlmResult } from './types'
import { LlmError } from './types'

async function workspaceCwd(): Promise<string> {
  try {
    const { getSettings } = await import('../store/providers')
    return getSettings().workspaceRoot || process.cwd()
  } catch {
    return process.cwd()
  }
}

function clineConfigRoot(): string {
  return process.env.CLINE_DIR ? join(process.env.CLINE_DIR, 'data') : join(homedir(), '.cline', 'data')
}

function readJson(path: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function lastUserText(req: LlmRequest): string {
  for (let i = req.messages.length - 1; i >= 0; i--) {
    const msg = req.messages[i]
    if (msg.role !== 'user') continue
    const text = msg.content
      .map((b) => (b.type === 'text' ? b.text : b.type === 'tool_result' ? b.content : ''))
      .join('\n')
      .trim()
    if (text) return text
  }
  return ''
}

const MAX_TASK_CHARS = 24000

function boundedTask(system: string, user: string): string {
  const full = `${system}\n\n---\n${user}`
  if (full.length <= MAX_TASK_CHARS) return full
  const head = system.slice(0, 6000)
  const tail = user.slice(-(MAX_TASK_CHARS - head.length - 64))
  return `${head}\n\n---\n${tail}`
}

export async function runClineTool(req: LlmRequest, h: LlmHandlers): Promise<LlmResult> {
  if (req.signal.aborted) throw abortError()
  const cmd = resolveToolCmd('cline')
  if (!cmd) throw new LlmError('أداة Cline غير مثبّتة على هذا الجهاز (لا يوجد أمر cline في PATH)', undefined, false)
  const userText = lastUserText(req)
  if (!userText) throw new LlmError('لا يوجد نص لإرساله إلى أداة Cline', undefined, false)
  const task = boundedTask(req.system, userText)
  const modelId = req.target.model.id
  const providers = parseClineProviders(JSON.stringify(readJson(join(clineConfigRoot(), 'settings', 'providers.json'))))
  const entry = providers.find((p) => p.model === modelId) ?? providers[0]
  const secrets = readJson(join(clineConfigRoot(), 'secrets.json'))
  const key = entry ? clineKeyFor(entry, secrets) : ''
  if (key) registerSecret(key)
  const cwd = await workspaceCwd()
  const quoted = /\s/.test(cmd) ? `"${cmd}"` : cmd
  const args = ['--json', '--auto-approve', 'true', '-c', cwd]
  if (entry) {
    args.push('-P', entry.provider)
    if (key) args.push('-k', key)
    if (entry.model) args.push('-m', entry.model)
  } else if (modelId && modelId !== 'cline') {
    args.push('-m', modelId)
  }
  args.push(task)
  const proc = spawn('cmd.exe', ['/d', '/s', '/c', quoted, ...args], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], cwd })
  const killTree = () => {
    try {
      execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' })
    } catch {
      try {
        proc.kill()
      } catch {}
    }
  }
  const onAbort = () => killTree()
  req.signal.addEventListener('abort', onAbort, { once: true })

  let streamed = ''
  let finalText = ''
  let errorText = ''
  let buffer = ''
  const handleLine = (line: string) => {
    const event = parseClineLine(line)
    if (event.kind === 'text') {
      streamed += event.text
      h.onText(event.text)
    } else if (event.kind === 'thinking') {
      h.onThinking(event.text)
    } else if (event.kind === 'result') {
      finalText = event.text
    } else if (event.kind === 'error') {
      errorText = event.text
    }
  }

  try {
    proc.stdout?.on('data', (d: Buffer) => {
      buffer += d.toString()
      let nl: number
      while ((nl = buffer.indexOf('\n')) >= 0) {
        handleLine(buffer.slice(0, nl))
        buffer = buffer.slice(nl + 1)
      }
    })
    proc.stderr?.on('data', (d: Buffer) => {
      buffer += d.toString()
      let nl: number
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        const event = parseClineLine(line)
        if (event.kind === 'error') errorText = event.text
      }
    })
    await new Promise<void>((resolve, reject) => {
      proc.on('error', (e) => reject(new LlmError(`تعذّر تشغيل Cline: ${errMsg(e)}`, undefined, true)))
      proc.on('close', () => resolve())
    })
    if (buffer.trim()) handleLine(buffer)
  } finally {
    req.signal.removeEventListener('abort', onAbort)
  }
  if (req.signal.aborted) throw abortError()
  if (errorText && (!finalText.trim() || finalText.includes(errorText))) throw new LlmError(`Cline: ${errorText}`, undefined, true)
  const text = finalText.trim() ? finalText : streamed
  if (!text.trim()) throw new LlmError(errorText ? `Cline: ${errorText}` : 'لم يرجع Cline أي رد نصي', undefined, true)
  if (!streamed.startsWith(text) && text.length > streamed.length) h.onText(text.slice(streamed.length))
  const content: Block[] = [{ type: 'text', text }]
  return { content, stop: 'end', truncated: false, usage: { input: 0, output: 0 } }
}
