import { log } from '../logger'
import { gateTool } from '../tools/permission'
import { coerceToolArgs, toolValidationError } from '../tools/types'
import type { Tool, ToolContext, ToolResult } from '../tools/types'
import { abortable, errMsg, isAbort } from '../util/index'

const BROWSER_TOOLS = new Set(['computer', 'progress', 'browser_screenshot', 'browser_snapshot', 'browser_click', 'browser_type', 'browser_press', 'browser_scroll', 'browser_wait', 'browser_console', 'browser_resize', 'browser_eval', 'browser_audit', 'preview_open', 'preview_reload', 'preview_close', 'visual_check', 'web_open', 'browser_nav', 'browser_upload'])
const NO_TIMEOUT_TOOLS = new Set(['run_command', 'read_process_output', 'send_process_input', 'stop_process', 'list_processes', 'spawn_agent', 'ask_user', 'publish_site'])

function waitedTimeoutMs(waitMs: number): number {
  return Math.min(Math.max(waitMs, 5_000), 300_000) + 45_000
}

function toolTimeoutMs(name: string, input: Record<string, unknown>): number {
  if (NO_TIMEOUT_TOOLS.has(name)) return 0
  if (name === 'computer') {
    const steps = Array.isArray(input.steps) ? input.steps.length : 0
    return input.action === 'batch' ? Math.min(600_000, 180_000 + steps * 8_000) : 180_000
  }
  if (name === 'preview_open') return waitedTimeoutMs((Number(input.wait_sec) || 60) * 1000)
  if (name === 'browser_wait') return waitedTimeoutMs(Number(input.ms) || Number(input.timeout_ms) || 8_000)
  if (BROWSER_TOOLS.has(name)) return 60_000
  if (name === 'web_search' || name === 'web_fetch') return 45_000
  return 120_000
}

function validate(tool: Tool, input: unknown): string | null {
  if (input && typeof input === 'object' && '__parse_error' in input) return `معطيات الأداة غير صالحة: ${input.__parse_error}`
  return toolValidationError(tool, input)
}

async function approve(tool: Tool, args: unknown, ctx: ToolContext): Promise<string | null> {
  return await gateTool({
    permissionMode: ctx.settings().permissionMode,
    sessionId: ctx.sessionId,
    toolName: tool.name,
    args,
    cwd: ctx.cwd(),
    signal: ctx.signal,
    setPhase: (p) => ctx.setPhase(p, p === 'waiting' ? 'بانتظار موافقتك' : undefined)
  })
}

async function runTool(tool: Tool, args: unknown, ctx: ToolContext, timeout: number): Promise<ToolResult> {
  const ctl = new AbortController()
  let timedOut = false
  const onParentAbort = () => ctl.abort()
  ctx.signal.addEventListener('abort', onParentAbort, { once: true })
  if (ctx.signal.aborted) ctl.abort()
  const timer = timeout > 0 ? setTimeout(() => {
    timedOut = true
    ctl.abort()
  }, timeout) : undefined
  try {
    return await abortable(tool.run(args, { ...ctx, signal: ctl.signal }), ctl.signal)
  } catch (e) {
    if (timedOut) return { content: `انتهت مهلة الأداة (${timeout / 1000}ث).`, isError: true }
    throw e
  } finally {
    clearTimeout(timer)
    ctx.signal.removeEventListener('abort', onParentAbort)
  }
}

export async function executeTool(tool: Tool, input: unknown, ctx: ToolContext, callId: string): Promise<ToolResult> {
  const raw = input ?? {}
  try {
    const invalid = validate(tool, raw)
    if (invalid) return { content: invalid, isError: true }
    const args = coerceToolArgs(tool, raw)
    const denied = await approve(tool, args, ctx)
    if (denied) return { content: denied, isError: true }
    if (tool.phase) ctx.setPhase(tool.phase)
    const timeout = toolTimeoutMs(tool.name, args as Record<string, unknown>)
    return await runTool(tool, args, { ...ctx, callId }, timeout)
  } catch (e) {
    if (isAbort(e)) return { content: 'أوقف المستخدم العملية.', isError: true }
    log.error(`فشل الأداة ${tool.name}`, errMsg(e))
    return { content: `خطأ داخلي في الأداة: ${errMsg(e)}`, isError: true }
  }
}
