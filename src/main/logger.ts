import { appendFileSync, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'fs'
import { join } from 'path'

const secrets = new Set<string>()
export const registerSecret = (s: string) => { if (s && s.length > 8) secrets.add(s) }

export function redact(text: string): string {
  let out = text
  for (const secret of secrets) out = out.split(secret).join('[redacted]')
  out = out.replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
  out = out.replace(/((?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|authorization|ticket)\s*[:=]\s*)("[^"]*"|\S+)/gi, '$1[redacted]')
  out = out.replace(/\bsk-[A-Za-z0-9_-]{8,}/g, '[redacted]')
  out = out.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g, '[redacted]')
  return out
}

let dir = ''
let stdout = false
const MAX = 2 * 1024 * 1024
let writeCounter = 0

export function initLogger(userData: string, packaged: boolean): void {
  dir = join(userData, 'logs')
  stdout = !packaged
  try { mkdirSync(dir, { recursive: true }) } catch {}
}

function file() {
  if (!dir) return null
  const f = join(dir, 'app.log')
  writeCounter++
  if (writeCounter % 50 === 0) {
    try {
      if (existsSync(f) && statSync(f).size > MAX) {
        for (let i = 3; i >= 1; i--) {
          const from = i === 1 ? f : join(dir, `app.${i - 1}.log`)
          const to = join(dir, `app.${i}.log`)
          if (existsSync(to) && i === 3) unlinkSync(to)
          if (existsSync(from)) renameSync(from, to)
        }
      }
    } catch {}
  }
  return f
}

function writeStdout(line: string) {
  try { process.stdout.write(line) } catch {}
}

function write(level: string, msg: string, extra?: unknown) {
  const line = `${new Date().toISOString()} [${level}] ${redact(msg)}${extra !== undefined ? ' ' + redact(safeJson(extra)) : ''}\n`
  const f = file()
  if (f) { try { appendFileSync(f, line) } catch {} }
  if (stdout) writeStdout(line)
}

const safeJson = (x: unknown) => { try { return typeof x === 'string' ? x : JSON.stringify(x) } catch { return String(x) } }

export const log = {
  info: (m: string, x?: unknown) => write('info', m, x),
  warn: (m: string, x?: unknown) => write('warn', m, x),
  error: (m: string, x?: unknown) => write('error', m, x)
}
