import { spawn, type ChildProcess } from 'child_process'

const PROTOCOL = '2025-06-18'

export interface McpTool {
  name: string
  title?: string
  description?: string
  inputSchema?: Record<string, unknown>
  annotations?: { title?: string; readOnlyHint?: boolean; destructiveHint?: boolean }
}

export class McpError extends Error {
  readonly auth: boolean
  readonly status: number
  constructor(message: string, auth = false, status = 0) {
    super(message)
    this.name = 'McpError'
    this.auth = auth
    this.status = status
  }
}

interface RpcMessage {
  jsonrpc: '2.0'
  id?: number
  method?: string
  params?: unknown
  result?: unknown
  error?: { message?: string }
}

export interface McpTransport {
  start(): Promise<void>
  request(method: string, params: unknown, signal?: AbortSignal): Promise<unknown>
  notify(method: string, params: unknown): Promise<void>
  close(): void
}

function fromEventStream(text: string, id?: number): RpcMessage | null {
  let fallback: RpcMessage | null = null
  for (const block of text.split(/\r?\n\r?\n/)) {
    const data = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .join('\n')
    if (!data) continue
    let msg: RpcMessage
    try {
      msg = JSON.parse(data) as RpcMessage
    } catch {
      continue
    }
    if (typeof id === 'number' && msg.id === id) return msg
    if (msg.result !== undefined || msg.error) fallback = msg
  }
  return fallback
}

class HttpTransport implements McpTransport {
  private sessionId = ''
  private ready = false
  private nextId = 0
  private readonly url: string
  private readonly headers: Record<string, string>
  constructor(url: string, headers: Record<string, string>) {
    this.url = url
    this.headers = headers
  }

  async start(): Promise<void> {}

  private async post(body: RpcMessage, signal?: AbortSignal): Promise<RpcMessage | null> {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...this.headers
    }
    if (this.sessionId) headers['mcp-session-id'] = this.sessionId
    if (this.ready) headers['mcp-protocol-version'] = PROTOCOL
    const res = await fetch(this.url, { method: 'POST', headers, body: JSON.stringify(body), signal })
    const sid = res.headers.get('mcp-session-id')
    if (sid) this.sessionId = sid
    if (res.status === 401 || res.status === 403) throw new McpError('انتهت صلاحية التفويض أو رُفض الوصول إلى خادم MCP', true, res.status)
    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      throw new McpError(`خادم MCP أعاد ${res.status}: ${detail.slice(0, 300)}`, false, res.status)
    }
    if (res.status === 202) return null
    const text = await res.text()
    if ((res.headers.get('content-type') ?? '').includes('text/event-stream')) return fromEventStream(text, body.id)
    try {
      return JSON.parse(text) as RpcMessage
    } catch {
      throw new McpError('رد غير صالح من خادم MCP')
    }
  }

  async request(method: string, params: unknown, signal?: AbortSignal): Promise<unknown> {
    const id = ++this.nextId
    const msg = await this.post({ jsonrpc: '2.0', id, method, params }, signal)
    this.ready = true
    if (!msg) throw new McpError('خادم MCP لم يُرجع ردًا')
    if (msg.error) throw new McpError(msg.error.message ?? 'خطأ من خادم MCP')
    return msg.result
  }

  async notify(method: string, params: unknown): Promise<void> {
    await this.post({ jsonrpc: '2.0', method, params })
  }

  close(): void {
    if (!this.sessionId) return
    void fetch(this.url, { method: 'DELETE', headers: { ...this.headers, 'mcp-session-id': this.sessionId } }).catch(() => {})
  }
}

class StdioTransport implements McpTransport {
  private child: ChildProcess | null = null
  private buffer = ''
  private nextId = 0
  private readonly command: string
  private readonly args: string[]
  private readonly env: Record<string, string>
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
  constructor(command: string, args: string[], env: Record<string, string>) {
    this.command = command
    this.args = args
    this.env = env
  }

  async start(): Promise<void> {
    const child = spawn(this.command, this.args, {
      env: { ...process.env, ...this.env },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true
    })
    this.child = child
    child.stdout?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string) => this.consume(chunk))
    child.stderr?.resume()
    child.on('error', (e) => this.failAll(new McpError(`تعذّر تشغيل خادم MCP: ${e.message}`)))
    child.on('exit', (code) => this.failAll(new McpError(`توقف خادم MCP (رمز ${code ?? 0})`)))
  }

  private consume(chunk: string): void {
    this.buffer += chunk
    for (let nl = this.buffer.indexOf('\n'); nl >= 0; nl = this.buffer.indexOf('\n')) {
      const line = this.buffer.slice(0, nl).trim()
      this.buffer = this.buffer.slice(nl + 1)
      if (line) this.dispatch(line)
    }
  }

  private dispatch(line: string): void {
    let msg: RpcMessage
    try {
      msg = JSON.parse(line) as RpcMessage
    } catch {
      return
    }
    if (typeof msg.id !== 'number') return
    const waiter = this.pending.get(msg.id)
    if (!waiter) return
    this.pending.delete(msg.id)
    if (msg.error) waiter.reject(new McpError(msg.error.message ?? 'خطأ من خادم MCP'))
    else waiter.resolve(msg.result)
  }

  private failAll(e: Error): void {
    for (const waiter of this.pending.values()) waiter.reject(e)
    this.pending.clear()
  }

  private send(msg: RpcMessage): void {
    this.child?.stdin?.write(`${JSON.stringify(msg)}\n`)
  }

  request(method: string, params: unknown, signal?: AbortSignal): Promise<unknown> {
    const id = ++this.nextId
    return new Promise<unknown>((resolve, reject) => {
      if (signal?.aborted) return reject(new McpError('أُلغيت العملية'))
      this.pending.set(id, { resolve, reject })
      signal?.addEventListener(
        'abort',
        () => {
          if (this.pending.delete(id)) reject(new McpError('أُلغيت العملية'))
        },
        { once: true }
      )
      this.send({ jsonrpc: '2.0', id, method, params })
    })
  }

  async notify(method: string, params: unknown): Promise<void> {
    this.send({ jsonrpc: '2.0', method, params })
  }

  close(): void {
    try {
      this.child?.stdin?.end()
    } catch {}
    this.child?.kill()
    this.child = null
    this.failAll(new McpError('أُغلق خادم MCP'))
  }
}

export class McpClient {
  private readonly transport: McpTransport
  private constructor(transport: McpTransport) {
    this.transport = transport
  }

  static async connect(transport: McpTransport, signal?: AbortSignal): Promise<McpClient> {
    await transport.start()
    await transport.request(
      'initialize',
      { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'NT Studio', version: '1.0.0' } },
      signal
    )
    await transport.notify('notifications/initialized', {})
    return new McpClient(transport)
  }

  async listTools(signal?: AbortSignal): Promise<McpTool[]> {
    const out: McpTool[] = []
    let cursor: string | undefined
    for (let page = 0; page < 10; page++) {
      const res = (await this.transport.request('tools/list', cursor ? { cursor } : {}, signal)) as { tools?: McpTool[]; nextCursor?: string }
      out.push(...(res?.tools ?? []))
      if (!res?.nextCursor) break
      cursor = res.nextCursor
    }
    return out
  }

  async callTool(name: string, args: unknown, signal?: AbortSignal): Promise<{ text: string; isError: boolean }> {
    const res = (await this.transport.request('tools/call', { name, arguments: args ?? {} }, signal)) as {
      content?: { type?: string; text?: string }[]
      isError?: boolean
    }
    const text = (res?.content ?? [])
      .filter((part) => part?.type === 'text' && typeof part.text === 'string')
      .map((part) => part.text as string)
      .join('\n')
      .trim()
    return { text: text || '(لا نتيجة نصية من الخادم)', isError: res?.isError === true }
  }

  close(): void {
    this.transport.close()
  }
}

export const httpTransport = (url: string, headers: Record<string, string>): McpTransport => new HttpTransport(url, headers)

export const stdioTransport = (command: string, args: string[], env: Record<string, string>): McpTransport =>
  new StdioTransport(command, args, env)
