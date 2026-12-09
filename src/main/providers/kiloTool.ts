import { spawn, execSync } from 'node:child_process'
import { isFreeKiloModel, parseKiloLine } from '../env/kiloToolLink'
import { resolveToolCmd } from '../env/clineToolLink'
import { abortError, errMsg } from '../util/index'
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

export async function runKiloTool(req: LlmRequest, h: LlmHandlers): Promise<LlmResult> {
  if (req.signal.aborted) throw abortError()
  const cmd = resolveToolCmd('kilo')
  if (!cmd) throw new LlmError('أداة Kilo Code غير مثبّتة على هذا الجهاز (لا يوجد أمر kilo في PATH)', undefined, false)
  const userText = lastUserText(req)
  if (!userText) throw new LlmError('لا يوجد نص لإرساله إلى أداة Kilo Code', undefined, false)
  const task = boundedTask(req.system, userText)
  const modelId = req.target.model.id
  const cwd = await workspaceCwd()
  const quoted = /\s/.test(cmd) ? `"${cmd}"` : cmd
  const args = ['run', '--format', 'json', '--dir', cwd]
  if (modelId) args.push('-m', modelId)
  args.push(task)
  const env = isFreeKiloModel(modelId) ? { ...process.env, KILO_AUTH_CONTENT: '{}' } : process.env
  const proc = spawn('cmd.exe', ['/d', '/s', '/c', quoted, ...args], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], cwd, env })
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

  const partLens = new Map<string, number>()
  let streamed = ''
  let errorText = ''
  let buffer = ''
  const handleLine = (line: string) => {
    const event = parseKiloLine(line)
    if (event.kind === 'text') {
      const seen = partLens.get(event.partId) ?? 0
      if (event.text.length > seen) {
        const delta = event.text.slice(seen)
        partLens.set(event.partId, event.text.length)
        streamed += delta
        h.onText(delta)
      }
    } else if (event.kind === 'thinking') {
      const seen = partLens.get(event.partId) ?? 0
      if (event.text.length > seen) {
        partLens.set(event.partId, event.text.length)
        h.onThinking(event.text.slice(seen))
      }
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
        const event = parseKiloLine(line)
        if (event.kind === 'error') errorText = event.text
      }
    })
    await new Promise<void>((resolve, reject) => {
      proc.on('error', (e) => reject(new LlmError(`تعذّر تشغيل Kilo Code: ${errMsg(e)}`, undefined, true)))
      proc.on('close', () => resolve())
    })
    if (buffer.trim()) handleLine(buffer)
  } finally {
    req.signal.removeEventListener('abort', onAbort)
  }
  if (req.signal.aborted) throw abortError()
  if (!streamed.trim()) throw new LlmError(errorText ? `Kilo Code: ${errorText}` : 'لم يرجع Kilo Code أي رد نصي', undefined, true)
  const content: Block[] = [{ type: 'text', text: streamed }]
  return { content, stop: 'end', truncated: false, usage: { input: 0, output: 0 } }
}
