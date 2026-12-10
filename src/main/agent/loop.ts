import type { AgentEvent, BudgetStopReason, ImageAttachment, ModelInfo, ModelRef, Phase, ProjectInfo, RunEndReason, Settings, TodoItem } from '@shared/types'
import { compactAtThreshold, FALLBACK_ATTEMPTS, IDLE_MS_PATIENT, LIMITS, PRIMARY_ATTEMPTS, SUMMARIZER_ATTEMPTS, idleMsForAttempt } from '../config'
import { send } from '../bus'
import { log, redact } from '../logger'
import { isLocalBaseUrl } from '../../shared/trusted'
import { PLATFORMS, isConnectorEnabled } from '@shared/integrations'
import { integrationToolEntry } from '../integrations/toolIndex'
import { callLlm } from '../providers/llm'
import { withRetry } from '../providers/retry'
import { Block, LlmError, LlmResult, Msg, ToolSchema } from '../providers/types'
import { ResolvedTarget, getSettings, listVisionModel, resolveModel } from '../store/providers'
import { db } from '../store/db'
import { allTools, getTool, toSchemas } from '../tools/registry'
import type { ToolContext, ToolResult } from '../tools/types'
import { abortError, clip, errMsg, isAbort, uid } from '../util/index'
import { checkpoint, logToolCallTrimmed, touchProject } from '../workspace/projects'
import { buildCompacted, contextTokensOf, dropStaleImages, estimateTokens, persistable, shrinkOld } from './context'
import { LoopGuard, normalizeTarget } from './loopGuard'
import { actionsDigest, agentMemorySection, createAgentMemory, recordAction, recordAgentFile, setAgentGoal } from './agentMemory'
import { longTermSection, recordTaskOutcome } from './agentNotes'
import { pickModelRef } from './modelRef'
import { buildSystemPrompt } from './prompt'
import { Session, isDefaultSessionTitle } from './session'
import { addCost } from '../providers/cost'
import { promoteReasoningAnswer } from './chatItems'
import { opencodeSessionKey } from '../providers/opencode/sessionKey'
import { desktopController } from '../desktop/controller'
import { executeTool } from './toolExecutor'
import { scheduleChatPush } from '../accountSync'

const emit = (e: AgentEvent) => send('agent:event', e)

function memoryFor(s: Session): string | undefined {
  if (s.mode !== 'agent') return undefined
  return [s.memory ? agentMemorySection(s.memory) : '', longTermSection()].filter(Boolean).join('\n\n') || undefined
}

function describeUse(u: { name: string; input?: unknown }): string {
  const i = (u.input ?? {}) as Record<string, unknown>
  const c = Array.isArray(i.coordinate) ? ` (${Math.round(Number(i.coordinate[0]))},${Math.round(Number(i.coordinate[1]))})` : i.x != null && i.y != null ? ` (${Math.round(Number(i.x))},${Math.round(Number(i.y))})` : ''
  const detail = i.text != null ? ` [typed ${String(i.text).length} chars]` : i.key != null ? ` ${String(i.key)}` : i.app != null ? ` ${String(i.app)}` : i.window_title != null ? ` ${String(i.window_title)}` : ''
  return `${u.name}:${String(i.action ?? '')}${c}${detail}`
}

function lastAssistantText(s: Session): string {
  for (let k = s.messages.length - 1; k >= 0; k--) {
    const m = s.messages[k]
    if (m.role !== 'assistant') continue
    const t = m.content.map((b) => (b.type === 'text' ? b.text : '')).join(' ').replace(/\s+/g, ' ').trim()
    if (t) return t
  }
  return ''
}

const SYNTHETIC_TOOL = '__invalid_call'
const TRUNCATION_STALL_LIMIT = 5

function makeCtx(s: Session, signal: AbortSignal, vision: boolean, model: () => ModelInfo): ToolContext {
  return {
    sessionId: s.id,
    signal,
    vision,
    project: () => s.project,
    cwd: () => s.project?.dir ?? getSettings().workspaceRoot,
    model,
    settings: getSettings,
    plan: () => s.plan,
    bind(p: ProjectInfo) {
      s.project = p
      s.projectId = p.id
      s.title = p.name
      s.save()
      emit({ t: 'project_bound', sessionId: s.id, project: p })
    },
    setPlan(items: TodoItem[]) {
      s.plan = items
      s.save()
      emit({ t: 'plan', sessionId: s.id, items })
    },
    setPhase(phase: Phase, label?: string) {
      emit({ t: 'status', sessionId: s.id, phase, label })
    },
    ask(question, options) {
      return new Promise<string>((resolve) => {
        const askId = uid('ask_')
        const done = (v: string) => {
          s.asks.delete(askId)
          signal.removeEventListener('abort', onAbort)
          resolve(v)
        }
        const onAbort = () => done('')
        if (signal.aborted) return done('')
        s.asks.set(askId, done)
        signal.addEventListener('abort', onAbort, { once: true })
        emit({ t: 'status', sessionId: s.id, phase: 'waiting', label: 'بانتظار إجابتك' })
        emit({ t: 'ask', sessionId: s.id, askId, question, options })
      })
    }
  }
}

function clipInput(v: unknown, max = 1200, depth = 0): unknown {
  if (depth > 3) return '…'
  if (typeof v === 'string') return v.length > max ? `${v.slice(0, max)}… [${v.length} حرفاً]` : v
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => clipInput(x, max, depth + 1))
  if (v && typeof v === 'object') {
    const o: Record<string, unknown> = {}
    for (const [k, x] of Object.entries(v)) o[k] = clipInput(x, max, depth + 1)
    return o
  }
  return v
}

async function runOne(s: Session, use: Extract<Block, { type: 'tool_use' }>, ctx: ToolContext): Promise<ToolResult> {
  const tool = getTool(use.name)
  const connector = integrationToolEntry(use.name)
  const started = Date.now()
  emit({ t: 'tool_start', sessionId: s.id, callId: use.id, name: use.name, input: clipInput(use.input) })
  let res: ToolResult
  if (use.name === SYNTHETIC_TOOL) res = { content: `استدعاء أداة غير صالح: ${use.input?.__parse_error ?? ''}\nصيغة JSON الصحيحة مطلوبة لتنفيذ أي أداة.`, isError: true }
  else if (connector && !isConnectorEnabled(s.integrations, connector.platform)) res = { content: `الموصل «${PLATFORMS[connector.platform].name.ar}» غير مفعّل في هذه المحادثة. فعّله من قائمة الموصلات في صندوق الكتابة ثم أعد المحاولة.`, isError: true }
  else if (!tool) res = { content: `الأداة "${use.name}" غير متاحة. المتاح: ${allTools(s.integrations).map((t) => t.name).join(', ')}`, isError: true }
  else res = await executeTool(tool, use.input, ctx, use.id)
  res = { ...res, content: redact(clip(res.content, LIMITS.toolOutputChars)) }
  const ms = Date.now() - started
  emit({
    t: 'tool_end',
    sessionId: s.id,
    callId: use.id,
    ok: !res.isError,
    output: clip(res.content, LIMITS.uiOutputChars, 0.5),
    ms,
    image: res.images?.[0] ? `data:${res.images[0].mediaType};base64,${res.images[0].data}` : undefined,
    diff: res.diff
  })
  if (s.project) logToolCallTrimmed(s.project.dir, { tool: use.name, input: JSON.stringify(use.input).slice(0, 400), ok: !res.isError, ms })
  return res
}

const PARALLEL_FILE_MUTATIONS = new Set(['write_file', 'edit_file', 'make_dir'])
const EARLY_ROW_TOOLS = new Set(['write_file', 'edit_file'])

async function execTools(s: Session, calls: Extract<Block, { type: 'tool_use' }>[], ctx: ToolContext): Promise<Map<string, ToolResult>> {
  const out = new Map<string, ToolResult>()
  const isReadPar = (c: (typeof calls)[number]) => !!getTool(c.name)?.parallel
  const isFileMut = (c: (typeof calls)[number]) => PARALLEL_FILE_MUTATIONS.has(c.name)

  let i = 0
  while (i < calls.length) {
    if (ctx.signal.aborted) break
    if (isReadPar(calls[i])) {
      let j = i
      while (j < calls.length && isReadPar(calls[j])) j++
      await Promise.all(calls.slice(i, j).map(async (c) => out.set(c.id, await runOne(s, c, ctx))))
      i = j
    } else if (isFileMut(calls[i])) {
      const seenTargets = new Set<string>()
      let j = i
      while (j < calls.length && isFileMut(calls[j])) {
        const target = normalizeTarget(calls[j].input)
        if (!target || seenTargets.has(target)) break
        seenTargets.add(target)
        j++
      }
      if (j > i + 1) {
        await Promise.all(calls.slice(i, j).map(async (c) => out.set(c.id, await runOne(s, c, ctx))))
        i = j
      } else {
        out.set(calls[i].id, await runOne(s, calls[i], ctx))
        i++
      }
    } else {
      out.set(calls[i].id, await runOne(s, calls[i], ctx))
      i++
    }
  }
  return out
}

interface Active {
  fallback: ResolvedTarget | null
  current: ResolvedTarget
  sessionId: string
}

function sameTarget(a: ResolvedTarget, b: ResolvedTarget): boolean {
  return a.provider.id === b.provider.id && a.model.id === b.model.id
}

async function llmTurn(s: Session, a: Active, system: string, schemas: ToolSchema[], signal: AbortSignal) {
  emit({ t: 'text_reset', sessionId: s.id })
  emit({ t: 'thinking_reset', sessionId: s.id })
  const attemptWith = (t: ResolvedTarget, maxAttempts?: number) => {
    const modelCap = t.model.maxOutput ?? 64_000
    const maxTokens = Math.max(1024, Math.min(getSettings().maxOutputTokens, modelCap, Math.floor(t.model.contextWindow * 0.5)))
    return withRetry(
      async (attempt) => {
        const idleMs = idleMsForAttempt(attempt)
        if (attempt > 1) {
          emit({ t: 'text_reset', sessionId: s.id })
          emit({ t: 'thinking_reset', sessionId: s.id })
        }
        emit({ t: 'status', sessionId: s.id, phase: 'thinking' })
        const thinkId = uid('thk_')
        let thinkStarted = false
        const tSend = Date.now()
        let ttfbMs = 0
        let thinkChars = 0
        try {
          const r = capThinking(
            await callLlm(
              {
                system,
                messages: s.messages,
                tools: schemas,
                target: t,
                signal,
                maxTokens,
                sessionId: a.sessionId,
                idleMs,
                connectMs: LIMITS.llmConnectMs
              },
              {
                onText: (d) => {
                  if (!ttfbMs) ttfbMs = Date.now() - tSend
                  emit({ t: 'text_delta', sessionId: s.id, text: d })
                },
                onThinking: (d) => {
                  if (!ttfbMs) ttfbMs = Date.now() - tSend
                  if (thinkChars >= LIMITS.thinkingChars || !d) return
                  if (!thinkStarted) {
                    thinkStarted = true
                    emit({ t: 'thinking_start', sessionId: s.id, id: thinkId })
                  }
                  thinkChars += d.length
                  emit({ t: 'thinking_delta', sessionId: s.id, id: thinkId, text: d })
                },
                onToolStart: (id, name) => {
                  if (EARLY_ROW_TOOLS.has(name)) emit({ t: 'tool_pending', sessionId: s.id, callId: id, name })
                }
              }
            )
          )
          addCost(s, r.usage, t.model.cost)
          const totalMs = Date.now() - tSend
          log.info(`llm ok: ${t.model.id} (محاولة ${attempt}) blocks=${r.content.length} ttfb=${Math.round(ttfbMs / 1000)}s total=${Math.round(totalMs / 1000)}s`)
          return r
        } catch (e) {
          log.warn(`llm fail: ${t.model.id} (محاولة ${attempt}) ${errMsg(e)}`)
          throw e
        }
      },
      {
        signal,
        maxAttempts,
        onRetry: ({ attempt }) => {
          emit({ t: 'text_reset', sessionId: s.id })
          emit({ t: 'thinking_reset', sessionId: s.id })
          emit({ t: 'status', sessionId: s.id, phase: 'retrying', label: `إعادة الاتصال ${attempt}` })
        }
      }
    )
  }
  try {
    return await attemptWith(a.current, PRIMARY_ATTEMPTS)
  } catch (e) {
    if (isAbort(e) || !(e instanceof LlmError)) throw e
    const retryableFail = e.retryable || e.status === 404 || e.kind === 'auth'
    if (e.kind !== 'context' && retryableFail && a.fallback && !sameTarget(a.current, a.fallback)) {
      a.current = a.fallback
      a.sessionId = opencodeSessionKey(a.current.provider.id, s.projectId)
      emit({ t: 'notice', sessionId: s.id, level: 'warn', text: `فشل النموذج الأساسي بشكل متكرر؛ التحويل إلى النموذج الاحتياطي (${a.fallback.model.id}).` })
      emit({ t: 'text_reset', sessionId: s.id })
      emit({ t: 'thinking_reset', sessionId: s.id })
      system = await buildSystemPrompt({
        settings: getSettings(),
        project: s.project,
        plan: s.plan,
        model: a.current.model,
        mode: s.mode,
        memory: memoryFor(s),
        display: desktopController.displayFacts(),
        integrations: s.integrations
      })
      return await attemptWith(a.current, FALLBACK_ATTEMPTS)
    }
    throw e
  }
}

function capThinking(r: LlmResult): LlmResult {
  const max = LIMITS.thinkingChars
  if (!r.content.some((b) => b.type === 'thinking' && b.text.length > max)) return r
  return {
    ...r,
    content: r.content.map((b) =>
      b.type === 'thinking' && b.text.length > max ? { type: 'thinking' as const, text: `${b.text.slice(0, max)}\n[… اختُصر التفكير المحفوظ …]` } : b
    )
  }
}

async function summarizer(s: Session, a: Active, signal: AbortSignal) {
  return async (prompt: string, text: string): Promise<string> => {
    if (a.current.provider.tool === 'opencode')
      throw new Error('هدف OpenCode لا يصلح للتلخيص (وكيل خادم قد ينفّذ نص السجل كمهام) — سيُستخدم التقليص القوي بدلاً منه')
    const r = await withRetry(
      () => callLlm({ system: prompt, messages: [{ role: 'user', content: [{ type: 'text', text }] }], tools: [], target: a.current, signal, maxTokens: 3000, sessionId: a.sessionId, idleMs: IDLE_MS_PATIENT, connectMs: LIMITS.llmConnectMs }, { onText: () => {}, onThinking: () => {} }),
      { signal, onRetry: () => {}, maxAttempts: SUMMARIZER_ATTEMPTS }
    )
    addCost(s, r.usage, a.current.model.cost)
    return r.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim() || '(ملخص فارغ)'
  }
}

function persistPush(s: Session, msgs: Msg[]) {
  db().msgAppend(s.id, msgs.map(persistable))
  s.messages.push(...msgs)
  s.save()
}

function drainPending(s: Session) {
  if (!s.pending.length) return
  const items = s.pending.splice(0)
  const blocks: Block[] = []
  for (const item of items) {
    const t = typeof item === 'string' ? item : item.text
    if (t?.trim()) blocks.push({ type: 'text', text: `[توجيه من المستخدم أثناء العمل]\n${t.trim()}` })
    const imgs = typeof item === 'string' ? undefined : item.images
    if (imgs?.length) {
      for (const im of imgs) blocks.push({ type: 'image', mediaType: im.mediaType, data: im.data })
    }
  }
  if (!blocks.length) return
  persistPush(s, [{ role: 'user', origin: 'human', content: blocks }])
}

function truncationAdvice(times: number): string {
  const base =
    'قُطع الرد عند حد الإخراج قبل اكتماله، فلم يُنفَّذ استدعاء الأداة. ' +
    'حد الإخراج ينطبق على كل استدعاء على حدة. الإمكانات المتاحة في الأدوات: كتابة الملف الأساسي بحجم صغير، ' +
    'ثم الإضافة على دفعات عبر write_file مع append=true، أو توزيع المحتوى على أكثر من ملف أو وحدة واستيرادها.'
  return times >= 3
    ? `${base} (تكرر القطع ${times} مرات في هذه الجولة، وحجم كل استدعاء يحتاج إلى النصف على الأقل.)`
    : base
}

class RunBudgetStop extends Error {
  constructor(
    readonly reason: BudgetStopReason,
    message: string
  ) {
    super(message)
  }
}

function enforceRunBudget(s: Session, settings: Settings, step: number, runStartedAt: number): void {
  if (step > settings.maxSteps)
    throw new RunBudgetStop('max_steps', `بلغ الوكيل حد الخطوات لهذه الجولة (${settings.maxSteps}). اضغط «استئناف» للمتابعة.`)
  if (s.cumulativeSteps > settings.maxTotalStepsAcrossResumes)
    throw new RunBudgetStop('max_total_steps', `بلغت المهمة حد الخطوات الإجمالي عبر الاستئنافات (${settings.maxTotalStepsAcrossResumes}). ارفع الحد من الإعدادات ثم اضغط «استئناف».`)
  if (Date.now() - runStartedAt >= settings.maxRunMs)
    throw new RunBudgetStop('max_run_ms', `بلغت الجولة حد الزمن (${Math.round(settings.maxRunMs / 60_000)} دقيقة). اضغط «استئناف» للمتابعة.`)
}

interface RunOptions {
  userText?: string
  model?: ModelRef
  images?: ImageAttachment[]
}

export async function runAgent(s: Session, opts: RunOptions): Promise<void> {
  if (s.running) {
    if (opts.userText || opts.images?.length) s.pending.push({ text: opts.userText ?? '', images: opts.images })
    return
  }
  const settings = getSettings()
  const primary = pickModelRef([opts.model, s.model, settings.defaultModel], resolveModel)
  if (!primary) {
    emit({ t: 'notice', sessionId: s.id, level: 'error', text: 'لم يُحدَّد نموذج. أضف مزوداً واختر نموذجاً من الإعدادات.' })
    emit({ t: 'run_end', sessionId: s.id, reason: 'error' })
    return
  }
  if (!primary.provider.apiKey && !primary.provider.keyless && !isLocalBaseUrl(primary.provider.baseUrl)) {
    emit({ t: 'notice', sessionId: s.id, level: 'error', text: `مفتاح API غير محفوظ للمزود «${primary.provider.name}».` })
    emit({ t: 'run_end', sessionId: s.id, reason: 'error' })
    return
  }
  s.model = { providerId: primary.provider.id, modelId: primary.model.id }
  const sessionKey = opencodeSessionKey(primary.provider.id, s.projectId)
  const fallbackTarget = resolveModel(settings.fallbackModel)
  const fallback = fallbackTarget && (fallbackTarget.provider.apiKey || fallbackTarget.provider.keyless || isLocalBaseUrl(fallbackTarget.provider.baseUrl)) ? fallbackTarget : null
  const active: Active = { fallback, current: primary, sessionId: sessionKey }
  log.info(`run start: ${active.current.provider.name}/${active.current.model.id} رسائل=${s.messages.length} مشروع=${s.projectId ?? 'لا'} session=${sessionKey}`)
  const images = (opts.images ?? []).filter((im) => im.mediaType.startsWith('image/') && im.data)
  if (images.length && !active.current.model.vision) {
    const visionFallback = active.fallback?.model.vision && (active.fallback.provider.apiKey || active.fallback.provider.keyless || isLocalBaseUrl(active.fallback.provider.baseUrl)) ? active.fallback : null
    const visionPrimary = listVisionModel()
    const visionTarget = visionFallback ?? visionPrimary
    if (visionTarget && !sameTarget(active.current, visionTarget)) {
      active.current = visionTarget
      active.sessionId = opencodeSessionKey(visionTarget.provider.id, s.projectId)
      emit({ t: 'notice', sessionId: s.id, level: 'info', text: `النموذج الأساسي لا يرى الصور — تم التحويل تلقائياً إلى ${visionTarget.model.id} لقراءتها.` })
      s.model = { providerId: visionTarget.provider.id, modelId: visionTarget.model.id }
    } else {
      emit({ t: 'notice', sessionId: s.id, level: 'warn', text: 'النموذج المختار لا يرى الصور — أُرفقت لكنه قد يتجاهلها. اختر نموذجاً يدعم الرؤية لقراءتها.' })
    }
  }

  s.running = true
  s.resumable = true
  s.abort = new AbortController()
  const signal = s.abort.signal
  const guard = new LoopGuard()
  const runStartedAt = Date.now()
  let reason: RunEndReason = 'done'
  let emptyRetries = 0
  let truncations = 0
  let truncStalls = 0

  try {
    if (s.mode === 'agent') {
      desktopController.startSession(s.id, opts.userText)
    }

    if (s.mode === 'agent' && opts.userText?.trim()) {
      if (!s.memory) s.memory = createAgentMemory(opts.userText)
      else setAgentGoal(s.memory, opts.userText)
      s.save()
    }

    repairDangling(s)

    if (opts.userText || images.length) {
      s.cumulativeSteps = 0
      if (opts.userText && isDefaultSessionTitle(s.title))
        s.title = opts.userText.replace(/\s+/g, ' ').slice(0, 60)
      const blocks: Block[] = []
      if (opts.userText) blocks.push({ type: 'text', text: opts.userText })
      for (const im of images) blocks.push({ type: 'image', mediaType: im.mediaType, data: im.data })
      if (s.mode === 'agent' && active.current.model.vision && !images.length) {
        try {
          const initShot = await desktopController.screenshot(true)
          blocks.push({
            type: 'text',
            text: `[لقطة شاشة حية لسطح المكتب الآن (${initShot.width}×${initShot.height}) | مؤشر النظام عند (${initShot.cursorX}, ${initShot.cursorY}) | يد الروبوت عند (${initShot.handX}, ${initShot.handY}) | النافذة النشطة: «${initShot.activeTitle || 'سطح المكتب'}»]`
          })
          blocks.push({ type: 'image', mediaType: initShot.mediaType, data: initShot.data })
        } catch (e) {
          log.warn('تعذّر التقاط لقطة سطح المكتب عند بدء الجلسة', errMsg(e))
        }
      }
      persistPush(s, [{ role: 'user', origin: 'human', content: blocks, at: Date.now() }])
    } else if (s.mode === 'agent') {
      const digest = s.memory ? actionsDigest(s.memory) : ''
      const blocks: Block[] = [{ type: 'text', text: `[استئناف العمل]\n${digest ? `${digest}\n` : ''}الحالة الحالية معروضة في لقطة الشاشة المرفقة.` }]
      if (active.current.model.vision) {
        try {
          const shot = await desktopController.screenshot(true)
          blocks.push({ type: 'image', mediaType: shot.mediaType, data: shot.data })
        } catch (e) {
          log.warn('تعذّر التقاط لقطة سطح المكتب عند الاستئناف', errMsg(e))
        }
      }
      persistPush(s, [{ role: 'user', origin: 'system', content: blocks, at: Date.now() }])
    } else s.save()

    for (let step = 1; ; step++) {
      if (signal.aborted) throw abortError()
      if (desktopController.ownsSession(s.id)) {
        await desktopController.waitWhilePaused(signal)
        if (signal.aborted) throw abortError()
        if (desktopController.consumeTakeoverReturned()) {
          const takeoverBlocks: Block[] = [
            {
              type: 'text',
              text: 'The human has taken over and made changes. A fresh screenshot reflects the current screen state.\n[استلم المستخدم التحكم بالماوس والكيبورد مؤقتاً وأجرى تعديلات على الشاشة. اللقطة المرفقة تعرض الحالة الحالية.]'
            }
          ]
          if (active.current.model.vision) {
            try {
              const fresh = await desktopController.screenshot(true)
              takeoverBlocks.push({ type: 'image', mediaType: fresh.mediaType, data: fresh.data })
            } catch (e) {
              log.warn('تعذّر التقاط لقطة بعد استلام التحكم', errMsg(e))
            }
          }
          persistPush(s, [{ role: 'user', origin: 'system', content: takeoverBlocks }])
        }
        desktopController.incrementStep()
        desktopController.setStatus('thinking')
      }
      s.cumulativeSteps++
      enforceRunBudget(s, settings, step, runStartedAt)
      drainPending(s)
      const toolSchemas = toSchemas(allTools(s.integrations))
      const toolsChars = JSON.stringify(toolSchemas).length

      let system = await buildSystemPrompt({ settings, project: s.project, plan: s.plan, model: active.current.model, mode: s.mode, memory: memoryFor(s), display: desktopController.displayFacts(), integrations: s.integrations })
      let trimmed = dropStaleImages(s.messages)
      trimmed = shrinkOld(s.messages) || trimmed
      let tokens = estimateTokens(system, s.messages, toolsChars)
      let win = active.current.model.contextWindow
      emit({ t: 'usage', sessionId: s.id, contextTokens: tokens, contextWindow: win, step, cost: s.cost })
      const compactAt = win * (compactAtThreshold(win, settings.compactAtPercent) / 100)
      if (tokens > compactAt) {
        const compacted = await compactNow(s, active, signal)
        if (!compacted) {
          trimmed = shrinkOld(s.messages, 4, true) || trimmed
          emit({ t: 'notice', sessionId: s.id, level: 'warn', text: 'تعذّر تلخيص السياق؛ قُلّصت الرسائل القديمة بقوة بدلاً من ذلك.' })
        }
        system = await buildSystemPrompt({ settings, project: s.project, plan: s.plan, model: active.current.model, mode: s.mode, memory: memoryFor(s), display: desktopController.displayFacts(), integrations: s.integrations })
        tokens = estimateTokens(system, s.messages, toolsChars)
      }

      let result
      try {
        result = await llmTurn(s, active, system, toolSchemas, signal)
      } catch (e) {
        if (e instanceof LlmError && e.kind === 'context') {
          enforceRunBudget(s, settings, step, runStartedAt)
          emit({ t: 'notice', sessionId: s.id, level: 'warn', text: 'تجاوز السياق حد النموذج؛ جارٍ التلخيص ثم المحاولة مجدداً.' })
          trimmed = shrinkOld(s.messages, 4, true) || trimmed
          const compacted = await compactNow(s, active, signal, 6)
          if (!compacted) {
            shrinkOld(s.messages, 4, true)
            emit({ t: 'notice', sessionId: s.id, level: 'warn', text: 'فشل تلخيص السياق؛ قُلّص السجل بقوة قبل إعادة المحاولة.' })
          }
          system = await buildSystemPrompt({ settings, project: s.project, plan: s.plan, model: active.current.model, mode: s.mode, memory: memoryFor(s), display: desktopController.displayFacts(), integrations: s.integrations })
          result = await llmTurn(s, active, system, toolSchemas, signal)
        } else throw e
      }

      const ctx = makeCtx(s, signal, active.current.model.vision, () => active.current.model)
      const uses = result.content.filter((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use')
      result.content = promoteReasoningAnswer(result.content)
      const text = result.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim()
      if (s.mode === 'agent' && text && desktopController.ownsSession(s.id)) {
        desktopController.setThought(text)
      }
      emit({ t: 'assistant_done', sessionId: s.id, text })
      const reported = contextTokensOf(result.usage)
      if (reported > 0) tokens = reported
      win = active.current.model.contextWindow
      emit({ t: 'usage', sessionId: s.id, contextTokens: tokens, contextWindow: win, step, cost: s.cost })

      const broken = uses.filter((u) => (u.input as { __parse_error?: string } | undefined)?.__parse_error)
      if (result.truncated) {
        truncations++
        emit({
          t: 'notice',
          sessionId: s.id,
          level: 'warn',
          text:
            'قُطع رد النموذج عند حد الإخراج قبل اكتماله' +
            (broken.length ? ` قبل اكتمال استدعاء «${broken[0].name}» — فلم يُنفَّذ.` : '.')
        })
      }

      if (!uses.length && !text) {
        if (result.truncated) {
          if (++truncStalls >= TRUNCATION_STALL_LIMIT)
            throw new LlmError(
              `تكرر قطع رد النموذج عند حد الإخراج (${truncations} مرات) دون إتمام أي استدعاء. ` +
                `ارفع «أقصى tokens للرد» من إعدادات «البيئة والحدود»، أو قسّم الطلب على خطوات أصغر، أو اختر نموذجًا بسعة إخراج أكبر ثم أعد المحاولة.`
            )
          persistPush(s, [{ role: 'user', origin: 'system', content: [{ type: 'text', text: truncationAdvice(truncStalls) }] }])
          continue
        }
        if (++emptyRetries > 2) throw new LlmError('أعاد النموذج ردوداً فارغة متكررة. جرّب نموذجاً آخر.')
        persistPush(s, [{ role: 'user', origin: 'system', content: [{ type: 'text', text: 'الرد السابق كان فارغاً؛ لا تغييرات جديدة في الحالة.' }] }])
        continue
      }
      truncStalls = 0
      emptyRetries = 0

      if (!uses.length) {
        persistPush(s, [{ role: 'assistant', content: result.content }])
        if (result.truncated) {
          persistPush(s, [{ role: 'user', origin: 'system', content: [{ type: 'text', text: truncationAdvice(truncations) }] }])
          continue
        }
        if (s.pending.length) continue
        reason = 'done'
        break
      }

      const assistantMsg: Msg = { role: 'assistant', content: result.content }
      const results = await execTools(s, uses, ctx)
      const blocks: Block[] = uses.map((u) => {
        if (broken.some((b) => b.id === u.id))
          return {
            type: 'tool_result',
            tool_use_id: u.id,
            content: `قُطع هذا الاستدعاء عند حد الإخراج قبل اكتمال JSON، فلم يُنفَّذ. ${truncationAdvice(truncations)}`,
            is_error: true
          }
        const r = results.get(u.id) ?? { content: 'لم تُنفَّذ (أُوقفت العملية).', isError: true }
        const images = ctx.vision ? r.images : undefined
        return { type: 'tool_result', tool_use_id: u.id, content: r.content, is_error: !!r.isError, images }
      })
      const verdict = guard.check(uses, results)
      if (verdict.warning) {
        blocks.push({ type: 'text', text: verdict.warning })
      }

      if (s.mode === 'agent' && s.memory) {
        const mem = s.memory
        for (const u of uses) {
          const r = results.get(u.id)
          if (r && u.name === 'computer') {
            recordAction(mem, step, describeUse(u), String(r.content ?? '').split('\n')[0], !r.isError)
          }
          if (!r || r.isError) continue
          if (u.name === 'write_file' || u.name === 'edit_file') {
            recordAgentFile(mem, String((u.input as { path?: unknown } | undefined)?.path ?? ''), u.name === 'edit_file' ? 'edit' : 'write', step)
          }
        }
      }

      const resultMsg: Msg = { role: 'user', origin: 'tool', content: blocks }
      persistPush(s, [assistantMsg, resultMsg])
      const dropped = dropStaleImages(s.messages)
      const shrunk = shrinkOld(s.messages)
      if (dropped || shrunk || trimmed) db().msgReplace(s.id, s.messages.map(persistable))
      if (s.project) touchProject(s.project.id)
      if (signal.aborted) throw abortError()
    }
  } catch (e) {
    if (e instanceof RunBudgetStop) {
      reason = e.reason
      emit({ t: 'notice', sessionId: s.id, level: 'warn', text: e.message })
    } else if (isAbort(e)) reason = 'stopped'
    else {
      reason = 'error'
      const msg = e instanceof LlmError ? e.message : errMsg(e)
      log.error('انتهت جولة الوكيل بخطأ', msg)
      emit({ t: 'notice', sessionId: s.id, level: 'error', text: `توقف الوكيل: ${msg}. حالتك محفوظة ويمكنك الضغط على «استئناف».` })
    }
  } finally {
    s.running = false
    s.abort = null
    s.resumable = reason !== 'done' && reason !== 'stopped'
    const pendingAsks = [...s.asks.values()]
    s.asks.clear()
    for (const resolve of pendingAsks) resolve('')
    try {
      s.save()
      scheduleChatPush(s.id)
    } catch (e) {
      log.warn('تعذّر حفظ الجلسة عند إنهاء الجولة', errMsg(e))
    }
    try {
      desktopController.endSession(s.id, reason)
    } catch (e) {
      log.warn('تعذّر إنهاء جلسة سطح المكتب', errMsg(e))
    }
    if (s.mode === 'agent' && reason === 'done' && s.memory?.goal) {
      try {
        recordTaskOutcome(s.memory.goal, lastAssistantText(s), s.memory.files.map((f) => f.path))
      } catch (e) {
        log.warn('تعذّر تسجيل نتيجة المهمة', errMsg(e))
      }
    }
    if (reason === 'done' && s.project) void checkpoint(s.project.dir, 'نهاية المهمة').catch((e) => log.warn('تعذّر حفظ نقطة استرجاع نهاية المهمة', errMsg(e)))
    emit({ t: 'status', sessionId: s.id, phase: 'idle' })
    emit({ t: 'run_end', sessionId: s.id, reason })
  }
}

async function compactNow(s: Session, a: Active, signal: AbortSignal, keep = 10): Promise<boolean> {
  emit({ t: 'status', sessionId: s.id, phase: 'compacting', label: 'تلخيص السياق' })
  try {
    const summarize = await summarizer(s, a, signal)
    let summary = ''
    const compacted = await buildCompacted(s.messages, async (prompt, text) => (summary = await summarize(prompt, text)), keep)
    if (!compacted) return false
    if (!summary.trim() || summary.trim() === '(ملخص فارغ)') {
      log.warn('فشل التلخيص: ملخص فارغ — أُبقي السجل كما هو')
      return false
    }
    if (s.mode === 'agent' && s.memory) {
      const digest = actionsDigest(s.memory)
      const first = compacted[0]?.content[0]
      if (digest && first && first.type === 'text') first.text += `\n\n${digest}`
    }
    db().msgReplace(s.id, compacted.map(persistable))
    s.messages = compacted
    emit({ t: 'notice', sessionId: s.id, level: 'info', text: 'جرى تلخيص الجزء القديم من المحادثة للحفاظ على السياق.' })
    return true
  } catch (e) {
    if (isAbort(e)) throw e
    log.warn('فشل التلخيص', errMsg(e))
    return false
  }
}

function repairDangling(s: Session) {
  const stubs: Block[] = []
  const answered = new Set<string>()
  for (const m of s.messages)
    for (const b of m.content)
      if (b.type === 'tool_result') answered.add(b.tool_use_id)
  for (const m of s.messages) {
    if (m.role !== 'assistant') continue
    for (const b of m.content) {
      if (b.type !== 'tool_use' || answered.has(b.id)) continue
      answered.add(b.id)
      stubs.push({
        type: 'tool_result',
        tool_use_id: b.id,
        content: 'انقطع التنفيذ قبل اكتمال هذه الأداة (إغلاق أو إيقاف)؛ الحالة الفعلية غير مؤكدة.',
        is_error: true
      })
    }
  }
  if (stubs.length) persistPush(s, [{ role: 'user', origin: 'tool', content: stubs }])
}

export function answerAsk(s: Session, askId: string, value: string) {
  const resolve = s.asks.get(askId)
  if (!resolve) return
  resolve(value)
  emit({ t: 'ask_answered', sessionId: s.id, askId, value })
}
