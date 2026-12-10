import { clipboard, desktopCapturer, nativeImage, screen } from 'electron'
import type {
  ComputerActionTrace,
  ComputerAgentStatus,
  ComputerControlAction,
  ComputerPlanStep,
  ComputerState,
  ComputerStuckState,
  ExecutionMethod,
  HandPoint,
  RobotPoseName,
  RunEndReason
} from '@shared/types'
import { POINTER_ACTIONS, ROBOT_POSES } from '@shared/types'
import { ROBOT_ACTION_POSE } from '@shared/robotPoseMap'
import { getSession } from '../agent/session'
import { getWindow, send } from '../bus'
import { log, redact } from '../logger'
import { abortError, clip, sleep, uid } from '../util/index'
import { appQueryHint, launchApplication } from './appLaunch'
import { floatingHud } from './floatingHud'
import { actionUsesSystemCursor, virtualGlideMs } from './hudRules'
import {
  drawCursorAndRulerOnBgra,
  fitLogical,
  mapZoomPointToLogical,
  pickPrimarySource,
  planZoom,
  toLogicalPoint,
  toPhysicalPoint,
  type Size,
  type ZoomPlan
} from './geometry'
import {
  ActionCycleGuard,
  type FrameFingerprint,
  actionSignature,
  compareFingerprints,
  describeAction,
  fingerprintBitmap
} from './visualDiff'
import {
  uiWorker,
  win32Worker,
  windowMatchesQuery,
  type Win32DirectResult,
  type Win32ElementState,
  type Win32FocusResult,
  type Win32HitResult,
  type Win32UiElement,
  type Win32WindowInfo
} from './win32Worker'

const DEFAULT_LOGICAL: Size = { w: 1280, h: 720 }

interface DesktopShot {
  mediaType: string
  data: string
  width: number
  height: number
  cursorX: number
  cursorY: number
  handX: number
  handY: number
  activeTitle: string
  activeProc: string
  unchanged: boolean
}

interface UiRefSnapshot {
  epoch: number
  windowTitle: string
  name: string
  role: string
  cx: number
  cy: number
  at: number
}

export interface ComputerStepInput {
  action: string
  coordinate?: [number, number]
  start_coordinate?: [number, number]
  x?: number
  y?: number
  start_x?: number
  start_y?: number
  target?: string
  element_ref?: string
  value?: string
  condition?: 'exists' | 'enabled' | 'gone'
  timeout_ms?: number
  window?: string
  text?: string
  key?: string
  direction?: 'up' | 'down' | 'left' | 'right'
  amount?: number
  duration?: number
  submit?: boolean
  clear?: boolean
  from_zoom?: boolean
  thought?: string
  pose?: RobotPoseName
  region?: number[]
  steps?: ComputerStepInput[]
  delay_ms?: number
  repeat?: number
  repeat_gap_ms?: number
  fast?: boolean
  path?: number[][]
  regions?: number[][]
}

class DesktopController {
  state: ComputerState = {
    status: 'idle',
    thought: '',
    stats: { clicks: 0, chars: 0, screenshots: 0, steps: 0, elapsedMs: 0 },
    plan: [],
    lastAction: null,
    lastActions: [],
    cursor: { x: 640, y: 360, nx: 0.5, ny: 0.5 },
    hand: { x: 640, y: 360, nx: 0.5, ny: 0.5, source: 'idle', usesSystemCursor: false, updatedAt: 0 },
    screenWidth: DEFAULT_LOGICAL.w,
    screenHeight: DEFAULT_LOGICAL.h,
    logicalWidth: DEFAULT_LOGICAL.w,
    logicalHeight: DEFAULT_LOGICAL.h,
    activeWindowTitle: '',
    activeWindowProcess: '',
    stuck: null
  }

  private runStartedAt: number | null = null
  private pausedAccumMs = 0
  private pauseStartedAt: number | null = null
  private ticker: ReturnType<typeof setInterval> | null = null
  private pauseResolvers: Array<() => void> = []
  private takeoverReturnedFlag = false
  private logical: Size = { ...DEFAULT_LOGICAL }
  private observed = false
  private lastShot: DesktopShot | null = null
  private stopCallback: ((sessionId?: string) => void) | null = null
  private ownerSessionId: string | null = null
  private leftButtonDown = false
  private frameFp: FrameFingerprint | null = null
  private prevFp: FrameFingerprint | null = null
  private cycleGuard = new ActionCycleGuard()
  private lastZoom: ZoomPlan | null = null
  private uiCacheAt = 0
  private uiCacheEls: Win32UiElement[] = []
  private uiRefresh: Promise<void> | null = null
  private uiScanEpoch = 0
  private uiRefs = new Map<string, UiRefSnapshot>()
  private inputEpoch = 0
  private parkedUserPhys: { x: number; y: number } | null = null
  private actionChain: Promise<unknown> = Promise.resolve()
  private actionDepth = 0
  private lastBroadcastAt = 0
  private broadcastTimer: ReturnType<typeof setTimeout> | null = null

  constructor() {
    floatingHud.setCommandHandler((action) => {
      void this.control(action, this.ownerSessionId ?? undefined)
    })
  }

  setStopHandler(fn: (sessionId?: string) => void) {
    this.stopCallback = fn
  }

  controlConflict(sessionId: string): string | null {
    if (!this.ownerSessionId || this.ownerSessionId === sessionId || !this.ownerIsLive()) return null
    return 'سطح المكتب يتحكم به جلسة أخرى تعمل الآن؛ انتظر انتهاءها أو أوقفها قبل استخدام أدوات سطح المكتب.'
  }

  ownsSession(sessionId: string): boolean {
    return this.ownerSessionId === sessionId
  }

  private ownerIsLive(): boolean {
    return this.ownerSessionId !== null && getSession(this.ownerSessionId)?.running === true
  }

  startSession(sessionId: string, goal?: string): string | null {
    const conflict = this.controlConflict(sessionId)
    if (conflict || this.ownsSession(sessionId)) return conflict
    this.ownerSessionId = sessionId
    this.runStartedAt = Date.now()
    this.pausedAccumMs = 0
    this.pauseStartedAt = null
    this.takeoverReturnedFlag = false
    this.observed = false
    this.lastShot = null
    this.lastZoom = null
    this.uiScanEpoch++
    this.uiRefs.clear()
    this.uiCacheAt = 0
    this.cycleGuard.reset()
    this.frameFp = null
    this.state = {
      ...this.state,
      status: 'thinking',
      thought: goal?.replace(/\s+/g, ' ').trim().split('\n')[0].slice(0, 140) || 'يبدأ المهمة…',
      stats: { clicks: 0, chars: 0, screenshots: 0, steps: 0, elapsedMs: 0 },
      plan: [],
      lastAction: null,
      lastActions: [],
      stuck: null,
      errorMessage: undefined
    }
    void win32Worker.ensure().catch(() => {})
    void uiWorker.ensure().catch(() => {})
    this.startTicker()
    this.syncScreenMetrics()
    this.broadcast()
    return null
  }

  endSession(sessionId: string, reason: RunEndReason) {
    if (this.ownsSession(sessionId)) this.finishRun(reason)
  }

  private finishRun(reason: RunEndReason, errorMessage?: string) {
    this.ownerSessionId = null
    this.inputEpoch++
    floatingHud.cancelTracking()
    this.state.hand = { ...this.state.hand, usesSystemCursor: false }
    this.stopTicker()
    this.releasePauseWaiters()
    void this.releaseHeldButtons()
    const nextStatus: ComputerAgentStatus =
      reason === 'done'
        ? 'done'
        : reason === 'error'
          ? 'error'
          : 'idle'
    const nextThought =
      reason === 'done'
        ? this.state.thought || 'اكتملت المهمة بنجاح على سطح المكتب ✅'
        : reason === 'stopped'
          ? 'أُوقف الوكيل بناءً على طلبك.'
          : reason === 'error'
            ? errorMessage || 'توقف الوكيل بسبب خطأ.'
            : 'بلغ الوكيل حد التشغيل. يمكنك استئناف المهمة.'
    this.state = {
      ...this.state,
      status: nextStatus,
      thought: nextThought,
      errorMessage
    }
    this.broadcast()
  }

  private startTicker() {
    this.stopTicker()
    this.ticker = setInterval(() => {
      if (!this.runStartedAt) return
      if (
        this.state.status === 'paused' ||
        this.state.status === 'takeover' ||
        this.state.status === 'idle' ||
        this.state.status === 'done' ||
        this.state.status === 'error'
      ) {
        return
      }
      const elapsed = Math.max(0, Date.now() - this.runStartedAt - this.pausedAccumMs)
      this.state = {
        ...this.state,
        stats: { ...this.state.stats, elapsedMs: elapsed }
      }
      this.broadcast()
    }, 1000)
  }

  private stopTicker() {
    if (this.ticker) {
      clearInterval(this.ticker)
      this.ticker = null
    }
  }

  displayFacts(): { logical: Size; physical: Size } {
    return { logical: { ...this.logical }, physical: this.screenSize() }
  }

  private applyScreenSize(sw: number, sh: number) {
    if (!(sw > 0 && sh > 0)) return
    const nextW = Math.round(sw)
    const nextH = Math.round(sh)
    const changed = nextW !== this.state.screenWidth || nextH !== this.state.screenHeight
    this.logical = fitLogical(nextW, nextH)
    this.state.screenWidth = nextW
    this.state.screenHeight = nextH
    this.state.logicalWidth = this.logical.w
    this.state.logicalHeight = this.logical.h
    if (changed) {
      this.lastZoom = null
      this.uiCacheAt = 0
      this.uiCacheEls = []
      this.uiScanEpoch++
      this.uiRefs.clear()
      this.frameFp = null
      this.prevFp = null
      const h = this.state.hand
      this.state.hand = {
        ...h,
        x: Math.round(h.nx * this.logical.w),
        y: Math.round(h.ny * this.logical.h)
      }
      const c = this.state.cursor
      this.state.cursor = {
        ...c,
        x: Math.round(c.nx * this.logical.w),
        y: Math.round(c.ny * this.logical.h)
      }
    }
  }

  private setHand(x: number, y: number, nx: number, ny: number, source: HandPoint['source'], usesSystemCursor: boolean) {
    this.state.hand = { x, y, nx, ny, source, usesSystemCursor, updatedAt: Date.now() }
  }

  pointHandAtPhysical(physX: number, physY: number, pose: string, kind: string): string {
    const execId = uid('exec_')
    if (!Number.isFinite(physX) || !Number.isFinite(physY)) return execId
    const log = this.toLogical(physX, physY)
    this.setHand(log.x, log.y, log.nx, log.ny, 'preview', false)
    floatingHud.trackToPhysical(physX, physY, this.state.screenWidth, this.state.screenHeight, 260, pose, kind)
    this.broadcast()
    return execId
  }

  emitHandTouch(execId: string) {
    floatingHud.emitTouch(execId)
  }

  async foregroundTitle(): Promise<string> {
    try {
      const c = await win32Worker.call<any>('cursor')
      return String(c?.activeTitle ?? '')
    } catch {
      return ''
    }
  }

  private syncScreenMetrics() {
    try {
      const disp = screen.getPrimaryDisplay()
      const sf = disp.scaleFactor || 1
      this.applyScreenSize(disp.bounds.width * sf, disp.bounds.height * sf)
    } catch (e) {
      log.warn('تعذّر قراءة مقاسات الشاشة', String(e))
    }
  }

  private screenSize(): Size {
    return { w: Math.max(1, this.state.screenWidth), h: Math.max(1, this.state.screenHeight) }
  }

  toPhysical(x: number, y: number): { physX: number; physY: number; nx: number; ny: number; clampedX: number; clampedY: number } {
    return toPhysicalPoint(x, y, this.logical, this.screenSize())
  }

  toLogical(physX: number, physY: number): { x: number; y: number; nx: number; ny: number } {
    return toLogicalPoint(physX, physY, this.logical, this.screenSize())
  }

  setStatus(status: ComputerAgentStatus, thought?: string) {
    if (this.state.status === 'paused' || this.state.status === 'takeover') {
      if (thought) this.state.thought = thought
      this.broadcast()
      return
    }
    this.state = {
      ...this.state,
      status,
      ...(thought ? { thought: thought.trim() } : {})
    }
    this.broadcast()
  }

  setPose(pose: RobotPoseName | undefined, kind = 'pose', opts?: { usesSystemCursor?: boolean; hasTarget?: boolean }) {
    const usesSystemCursor = opts?.usesSystemCursor ?? actionUsesSystemCursor(kind, opts?.hasTarget ?? false)
    const method: ExecutionMethod = usesSystemCursor || kind === 'type' || kind === 'key' || kind === 'hold_key' ? 'physical' : 'none'
    const trace: ComputerActionTrace = {
      id: uid('act_'),
      kind,
      x: this.state.hand.x,
      y: this.state.hand.y,
      nx: this.state.hand.nx,
      ny: this.state.hand.ny,
      pose,
      ts: Date.now(),
      method,
      usesSystemCursor
    }
    this.state = { ...this.state, lastAction: trace }
    this.broadcast()
  }

  private describeActivity(kind: string, text: string | undefined, hitName: string | undefined, targetName: string | undefined): string {
    const rawName = (hitName?.trim() || targetName?.trim() || '').slice(0, 40)
    const quoted = rawName ? ` «${rawName}»` : ''
    switch (kind) {
      case 'screenshot':
        return 'يلتقط الشاشة'
      case 'zoom':
        return 'يُكبّر منطقة من الشاشة للفحص'
      case 'inspect_ui':
      case 'ui_map':
        return 'يمسح عناصر النافذة النشطة'
      case 'cursor_position':
        return 'يقرأ موقع المؤشر'
      case 'clipboard_read':
        return 'يقرأ محتوى الحافظة'
      case 'clipboard_write':
        return text ? `ينسخ إلى الحافظة: «${text.slice(0, 40)}»` : 'ينسخ إلى الحافظة'
      case 'left_click':
      case 'click':
        return text ? `ينقر${quoted} ويكتب: «${text.slice(0, 36)}»` : `ينقر${quoted}`
      case 'double_click':
        return `ينقر نقراً مزدوجاً${quoted}`
      case 'triple_click':
        return text ? `ينقر ثلاثياً${quoted} ويكتب: «${text.slice(0, 36)}»` : `ينقر ثلاثياً${quoted}`
      case 'right_click':
        return `ينقر بالزر الأيمن${quoted}`
      case 'middle_click':
        return `ينقر بالزر الأوسط${quoted}`
      case 'repeat_click':
        return `ينقر نقراً متكرراً${quoted}`
      case 'click_sequence':
        return `ينقر نقاطاً متتابعة${quoted}`
      case 'move_sequence':
        return `يتحرك عبر نقاط متتابعة${quoted}`
      case 'mouse_move':
        return `يمرّر المؤشر${quoted ? ` إلى${quoted}` : ''}`
      case 'left_click_drag':
      case 'drag':
        return `يسحب خطاً${quoted ? ` عند${quoted}` : ''}`
      case 'left_mouse_down':
        return 'يضغط الزر الأيسر باستمرار'
      case 'left_mouse_up':
        return 'يُفلت الزر الأيسر'
      case 'type':
        return text ? `يكتب: «${text.slice(0, 40)}»` : 'يكتب نصاً'
      case 'key':
      case 'hold_key':
        return text ? `يضغط «${text.slice(0, 30)}»` : 'يضغط مفتاحاً'
      case 'invoke_element':
        return `يُفعّل${quoted} مباشرة دون لمس مؤشر النظام`
      case 'set_value':
        return text ? `يُعيّن قيمة${quoted}: «${text.slice(0, 36)}»` : `يُعيّن قيمة${quoted} مباشرة`
      case 'wait_for':
        return `ينتظر حالة${quoted}`
      case 'scroll':
        return 'يمرّر الشاشة'
      case 'wait':
        return 'ينتظر'
      case 'batch':
        return 'ينفّذ سلسلة أوامر'
      default:
        return 'ينفّذ فعلاً على سطح المكتب'
    }
  }

  setThought(text: string) {
    const clean = text.replace(/\s+/g, ' ').trim()
    if (!clean) return
    const firstLine = clean.split('\n')[0].slice(0, 140)
    this.state = { ...this.state, thought: firstLine }
    this.broadcast()
  }

  updatePlan(planTitles: string[], doneIndexes: number[]) {
    const doneSet = new Set(doneIndexes.map((n) => Number(n)))
    let activeAssigned = false
    const steps: ComputerPlanStep[] = planTitles.map((title, idx) => {
      if (doneSet.has(idx)) {
        return { title: String(title).trim(), state: 'done' as const }
      }
      if (!activeAssigned) {
        activeAssigned = true
        return { title: String(title).trim(), state: 'active' as const }
      }
      return { title: String(title).trim(), state: 'pending' as const }
    })
    this.state = { ...this.state, plan: steps }
    this.broadcast()
  }

  incrementStep() {
    this.state = {
      ...this.state,
      stats: { ...this.state.stats, steps: this.state.stats.steps + 1 }
    }
    this.broadcast()
  }

  consumeTakeoverReturned(): boolean {
    if (!this.takeoverReturnedFlag) return false
    this.takeoverReturnedFlag = false
    return true
  }

  async waitWhilePaused(signal?: AbortSignal): Promise<void> {
    while (this.state.status === 'paused' || this.state.status === 'takeover') {
      if (signal?.aborted) return
      await new Promise<void>((resolve) => {
        let wake = () => {}
        const cleanup = () => {
          signal?.removeEventListener('abort', onAbort)
          this.pauseResolvers = this.pauseResolvers.filter((fn) => fn !== wake)
        }
        const onAbort = () => {
          cleanup()
          resolve()
        }
        wake = () => {
          cleanup()
          resolve()
        }
        this.pauseResolvers.push(wake)
        signal?.addEventListener('abort', onAbort, { once: true })
      })
    }
  }

  private releasePauseWaiters() {
    const list = this.pauseResolvers.splice(0)
    for (const r of list) r()
  }

  async control(action: ComputerControlAction, sessionId?: string): Promise<ComputerState> {
    switch (action) {
      case 'pause':
        if (this.state.status !== 'paused' && this.state.status !== 'takeover') {
          this.pauseStartedAt = Date.now()
          this.inputEpoch++
          floatingHud.cancelTracking()
          this.state.hand = { ...this.state.hand, usesSystemCursor: false }
          void this.releaseHeldButtons()
          this.state = { ...this.state, status: 'paused', thought: 'متوقف مؤقتاً — بانتظار استئنافك.' }
          this.broadcast()
        }
        break

      case 'takeover':
        if (this.state.status !== 'takeover') {
          if (!this.pauseStartedAt) this.pauseStartedAt = Date.now()
          this.inputEpoch++
          floatingHud.cancelTracking()
          this.state.hand = { ...this.state.hand, usesSystemCursor: false }
          win32Worker.restart()
          uiWorker.restart()
          this.leftButtonDown = false
          void win32Worker.call('mouseButton', { button: 'left', down: false, x: -1, y: -1 }).catch(() => {})
          this.state = {
            ...this.state,
            status: 'takeover',
            thought: '✋ الجهاز بين يديك الآن — تحكّم بالماوس والكيبورد بحرية، ثم اضغط «أعد الإيجنت».'
          }
          this.broadcast()
        }
        break

      case 'resume':
        if (this.pauseStartedAt) {
          this.pausedAccumMs += Date.now() - this.pauseStartedAt
          this.pauseStartedAt = null
        }
        this.lastShot = null
        this.lastZoom = null
        this.uiCacheAt = 0
        this.uiCacheEls = []
        this.observed = false
        this.frameFp = null
        this.prevFp = null
        this.uiScanEpoch++
        this.uiRefs.clear()
        this.state = { ...this.state, status: 'thinking', thought: 'يستأنف العمل على سطح المكتب…' }
        this.releasePauseWaiters()
        this.broadcast()
        break

      case 'return':
        if (this.pauseStartedAt) {
          this.pausedAccumMs += Date.now() - this.pauseStartedAt
          this.pauseStartedAt = null
        }
        this.takeoverReturnedFlag = true
        this.lastShot = null
        this.lastZoom = null
        this.uiCacheAt = 0
        this.uiCacheEls = []
        this.observed = false
        this.frameFp = null
        this.prevFp = null
        this.uiScanEpoch++
        this.uiRefs.clear()
        this.state = {
          ...this.state,
          status: 'thinking',
          thought: 'يفحص التغييرات التي أجريتها على الشاشة ويكمل المهمة…'
        }
        this.releasePauseWaiters()
        this.broadcast()
        break

      case 'minimize_studio':
        this.minimizeStudio()
        break

      case 'restore_studio':
        this.restoreStudio()
        break

      case 'stop': {
        const target = sessionId ?? this.ownerSessionId
        this.stopCallback?.(target ?? undefined)
        if (target === this.ownerSessionId) this.finishRun('stopped')
        break
      }
    }
    return this.state
  }

  minimizeStudio() {
    try {
      const w = getWindow()
      if (w && !w.isDestroyed() && !w.isMinimized()) w.minimize()
    } catch (e) {
      log.warn('تعذّر تصغير النافذة', String(e))
    }
  }

  restoreStudio() {
    try {
      const w = getWindow()
      if (w && !w.isDestroyed()) {
        if (w.isMinimized()) w.restore()
        w.show()
        w.focus()
      }
    } catch (e) {
      log.warn('تعذّر استعادة النافذة', String(e))
    }
  }

  async screenshot(countStat = true): Promise<DesktopShot> {
    const cursorPromise = win32Worker.call<any>('cursor').catch(() => null)
    const preLogical = this.logical
    const sourcesPromise = desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: preLogical.w, height: preLogical.h }
    })
    try {
      const cursorInfo = await cursorPromise
      if (cursorInfo && cursorInfo.screenW && cursorInfo.screenH) {
        this.applyScreenSize(cursorInfo.screenW, cursorInfo.screenH)
        const logPos = this.toLogical(cursorInfo.x ?? 0, cursorInfo.y ?? 0)
        this.state.cursor = logPos
        this.state.activeWindowTitle = String(cursorInfo.activeTitle ?? '')
        this.state.activeWindowProcess = String(cursorInfo.activeProc ?? '')
      } else {
        this.syncScreenMetrics()
      }
    } catch {
      this.syncScreenMetrics()
    }

    const { w: LW, h: LH } = this.logical
    const sources = await sourcesPromise
    const primaryId = (() => {
      try {
        return String(screen.getPrimaryDisplay().id)
      } catch {
        return ''
      }
    })()
    const primary = pickPrimarySource(sources, primaryId)
    if (!primary) throw new Error('لم تُطابَق الشاشة الأساسية ضمن مصادر الالتقاط — أُوقف الالتقاط حتى لا تُنفَّذ إحداثيات على شاشة خاطئة')

    let img = primary.thumbnail
    const sz = img.getSize()
    if (sz.width !== LW || sz.height !== LH) {
      img = img.resize({ width: LW, height: LH, quality: 'best' })
    }

    let base64 = ''
    let unchanged = false
    try {
      const rawBmp = Buffer.from(img.toBitmap())
      this.frameFp = fingerprintBitmap(rawBmp, LW, LH)
      drawCursorAndRulerOnBgra(rawBmp, LW, LH, this.state.cursor.x, this.state.cursor.y, this.state.hand.x, this.state.hand.y)
      const annotated = nativeImage.createFromBitmap(rawBmp, { width: LW, height: LH })
      base64 = annotated.toJPEG(82).toString('base64')
    } catch {
      this.frameFp = null
      base64 = img.toJPEG(82).toString('base64')
    }

    if (this.frameFp && this.prevFp) {
      const d = compareFingerprints(this.prevFp, this.frameFp)
      unchanged = !d.changed
    }
    this.prevFp = this.frameFp

    this.observed = true
    this.state = {
      ...this.state,
      stats: countStat
        ? { ...this.state.stats, screenshots: this.state.stats.screenshots + 1 }
        : this.state.stats
    }
    this.broadcast()

    const shot: DesktopShot = {
      mediaType: 'image/jpeg',
      data: base64,
      width: LW,
      height: LH,
      cursorX: this.state.cursor.x,
      cursorY: this.state.cursor.y,
      handX: this.state.hand.x,
      handY: this.state.hand.y,
      activeTitle: this.state.activeWindowTitle,
      activeProc: this.state.activeWindowProcess,
      unchanged
    }
    this.lastShot = shot
    return shot
  }

  private async capturedShot(countStat: boolean, capture: boolean): Promise<DesktopShot> {
    if (capture || !this.lastShot) return this.screenshot(countStat)
    return this.lastShot
  }

  private async shotAfterAction(capture: boolean): Promise<DesktopShot> {
    try {
      return await this.capturedShot(true, capture)
    } catch (e) {
      if (this.lastShot) return this.lastShot
      throw e
    }
  }

  async inspectUiElements(maxItems = 35, region?: [number, number, number, number]): Promise<Win32UiElement[]> {
    try {
      const payload: Record<string, unknown> = { maxItems }
      if (region) {
        const a = this.toPhysical(region[0], region[1])
        const b = this.toPhysical(region[2], region[3])
        payload.regionX1 = a.physX
        payload.regionY1 = a.physY
        payload.regionX2 = b.physX
        payload.regionY2 = b.physY
      }
      const res = await uiWorker.call<{ elements?: Win32UiElement[]; activeTitle?: string }>('inspectUi', payload)
      if (res?.activeTitle) this.state.activeWindowTitle = String(res.activeTitle)
      const raw = Array.isArray(res?.elements) ? res.elements : []
      return raw.map((el) => {
        const c = this.toLogical(el.cx, el.cy)
        const tl = this.toLogical(el.x, el.y)
        const br = this.toLogical(el.x + el.width, el.y + el.height)
        return {
          ...el,
          cx: c.x,
          cy: c.y,
          x: tl.x,
          y: tl.y,
          width: Math.max(1, br.x - tl.x),
          height: Math.max(1, br.y - tl.y)
        }
      })
    } catch {
      return []
    }
  }

  classifyElementPose(kind: string, lx: number, ly: number): RobotPoseName | undefined {
    const clickKinds = ['left_click', 'click', 'double_click', 'triple_click', 'right_click', 'middle_click']
    if (!clickKinds.includes(kind)) return undefined
    if (Date.now() - this.uiCacheAt > 4000 && !this.uiRefresh) {
      this.uiRefresh = this.inspectUiElements(35)
        .then((els) => {
          this.uiCacheEls = els
          this.uiCacheAt = Date.now()
        })
        .catch(() => {})
        .finally(() => {
          this.uiRefresh = null
        })
    }
    const inside = this.uiCacheEls.filter((e) => lx >= e.x && lx <= e.x + e.width && ly >= e.y && ly <= e.y + e.height)
    if (!inside.length) return undefined
    inside.sort((a, b) => a.width * a.height - b.width * b.height)
    const el = inside[0]
    const label = `${el.role ?? ''} ${el.name ?? ''}`.toLowerCase()
    if (/pen|pencil|brush|eraser|color|colour|palette|fill|قلم|فرشاة|ممحاة|لون|ألوان|الوان|رسم|تلوين/.test(label)) return 'pen'
    return undefined
  }

  async findUiTarget(query: string): Promise<{
    physX: number
    physY: number
    clampedX: number
    clampedY: number
    nx: number
    ny: number
    role: string
    name: string
    invoke?: boolean
    setValue?: boolean
    readOnly?: boolean
    enabled?: boolean
  } | null> {
    const q = String(query ?? '').trim()
    if (!q) return null
    try {
      const res = await uiWorker.call<{ element?: (Win32HitResult & Win32UiElement) | null }>('findTarget', { query: q })
      const el = res?.element
      if (!el || typeof el.cx !== 'number' || typeof el.cy !== 'number') return null
      const logPt = this.toLogical(el.cx, el.cy)
      return {
        physX: el.cx,
        physY: el.cy,
        clampedX: logPt.x,
        clampedY: logPt.y,
        nx: logPt.nx,
        ny: logPt.ny,
        role: el.role || 'Control',
        name: el.name || q,
        invoke: el.invoke,
        setValue: el.setValue,
        readOnly: el.readOnly,
        enabled: el.enabled
      }
    } catch {
      return null
    }
  }

  async elementState(query: string, expected?: { physX: number; physY: number }): Promise<Win32ElementState> {
    const res = await uiWorker.call<{ state?: Win32ElementState | string }>(
      'elementState',
      { query, expectedX: expected?.physX ?? -1, expectedY: expected?.physY ?? -1 },
      8000
    )
    const st = typeof res?.state === 'string' ? (JSON.parse(res.state) as Win32ElementState) : res?.state
    if (!st) return { found: false, status: 'timeout' }
    if (typeof st.found !== 'boolean') return { found: false, status: st.status ?? 'timeout' }
    if (st.element && typeof st.element.cx === 'number') {
      const c = this.toLogical(st.element.cx, st.element.cy)
      const tl = this.toLogical(st.element.x ?? st.element.cx, st.element.y ?? st.element.cy)
      const br = this.toLogical((st.element.x ?? 0) + (st.element.width ?? 0), (st.element.y ?? 0) + (st.element.height ?? 0))
      st.element = {
        ...st.element,
        cx: c.x,
        cy: c.y,
        x: tl.x,
        y: tl.y,
        width: Math.max(1, br.x - tl.x),
        height: Math.max(1, br.y - tl.y)
      }
    }
    return st
  }

  private async invokeUiElement(query: string, expected?: { physX: number; physY: number }): Promise<Win32DirectResult> {
    const res = await uiWorker.call<{ result?: Win32DirectResult | string }>(
      'invokeTarget',
      { query, expectedX: expected?.physX ?? -1, expectedY: expected?.physY ?? -1 },
      15000
    )
    return typeof res?.result === 'string' ? (JSON.parse(res.result) as Win32DirectResult) : (res.result as Win32DirectResult)
  }

  private async setUiValue(query: string, text: string, expected?: { physX: number; physY: number }): Promise<Win32DirectResult> {
    const res = await uiWorker.call<{ result?: Win32DirectResult | string }>(
      'setValueTarget',
      { query, text, expectedX: expected?.physX ?? -1, expectedY: expected?.physY ?? -1 },
      15000
    )
    return typeof res?.result === 'string' ? (JSON.parse(res.result) as Win32DirectResult) : (res.result as Win32DirectResult)
  }

  private async resolveRef(refRaw: string): Promise<{ snap: UiRefSnapshot } | { error: string }> {
    const ref = String(refRaw ?? '').trim()
    const snap = this.uiRefs.get(ref)
    if (!snap) return { error: `المرجع «${ref}» غير معروف أو انتهى بفحص عناصر أحدث — نفّذ inspect_ui من جديد للحصول على مرجع حالي ثم أعد المحاولة.` }
    if (snap.epoch !== this.uiScanEpoch)
      return { error: `المرجع «${ref}» قديم: أُخذ قبل تبدّل النافذة أو فحصٍ أحدث. لم يُنفَّذ شيء على أي عنصر بديل. نفّذ inspect_ui من جديد ثم أعد المحاولة.` }
    if (Date.now() - snap.at > 120000)
      return { error: `المرجع «${ref}» تجاوز عمره دقيقتين. لم يُنفَّذ شيء. نفّذ inspect_ui من جديد.` }
    const active = await this.foregroundTitle()
    if (!active || !snap.windowTitle)
      return { error: `تعذّر التحقق من النافذة النشطة لمطابقة المرجع «${ref}». لم يُنفَّذ شيء. نفّذ inspect_ui من جديد.` }
    if (active !== snap.windowTitle)
      return { error: `المرجع «${ref}» يخص نافذة «${snap.windowTitle}» بينما النافذة النشطة الآن «${active}». لم يُنفَّذ شيء على العنصر البديل. ركّز النافذة الأصلية أو نفّذ inspect_ui من جديد.` }
    return { snap }
  }

  private async dialogNotice(): Promise<string> {
    try {
      const res = await win32Worker.call<any>('ensureNoDialog')
      const r = typeof res?.result === 'string' ? JSON.parse(res.result) : res?.result
      return r?.dialog ? ` [⚠ حوار نظام مفتوح في «${String(r.window ?? '')}» — لم يُغلق تلقائياً؛ اقرأ اللقطة وتصرّف فيه]` : ''
    } catch {
      return ''
    }
  }

  private releasePromise: Promise<void> | null = null

  private releaseHeldButtons(): Promise<void> {
    if (this.releasePromise) return this.releasePromise
    if (!this.leftButtonDown) return Promise.resolve()
    const parked = this.parkedUserPhys
    this.parkedUserPhys = null
    this.releasePromise = (async () => {
      try {
        await win32Worker.call('mouseButton', { button: 'left', down: false, x: -1, y: -1 })
      } catch (e) {
        log.warn('تعذّر إفلات زر الماوس الأيسر', String(e))
      } finally {
        this.leftButtonDown = false
        this.releasePromise = null
      }
      if (parked) {
        try {
          await win32Worker.call('restoreCursor', { x: parked.x, y: parked.y })
        } catch (e) {
          log.warn('تعذّرت إعادة مؤشر المستخدم بعد إفلات الزر', String(e))
        }
      }
    })()
    return this.releasePromise
  }

  private async currentSystemPhys(): Promise<{ x: number; y: number } | null> {
    try {
      const c = await win32Worker.call<any>('cursor')
      if (typeof c?.x === 'number' && typeof c?.y === 'number') return { x: c.x, y: c.y }
    } catch {}
    return null
  }

  async focusUiTarget(query: string): Promise<boolean> {
    try {
      const res = await uiWorker.call<any>('focusTarget', { query })
      const el = res?.element
      return !!el && el.focused !== false
    } catch {
      return false
    }
  }

  async zoomShot(region?: number[]): Promise<{ image: Awaited<ReturnType<DesktopController['screenshot']>>; note: string }> {
    if (!Array.isArray(region) || region.length < 4 || region.slice(0, 4).some((v) => isNaN(Number(v)))) {
      throw new Error('zoom يتطلب region: [x1, y1, x2, y2] بإحداثيات اللقطة (الزاوية العليا اليسرى ثم السفلى اليمنى).')
    }
    const cur = await win32Worker.call<any>('cursor').catch(() => null)
    if (cur?.screenW && cur?.screenH) this.applyScreenSize(cur.screenW, cur.screenH)
    if (cur && typeof cur.x === 'number' && typeof cur.y === 'number') {
      this.state.cursor = this.toLogical(cur.x, cur.y)
      this.state.activeWindowTitle = String(cur.activeTitle ?? this.state.activeWindowTitle)
      this.state.activeWindowProcess = String(cur.activeProc ?? this.state.activeWindowProcess)
    }
    const scr = this.screenSize()
    const plan = planZoom(region, this.logical, scr)
    this.lastZoom = plan

    const primaryId = (() => {
      try {
        return String(screen.getPrimaryDisplay().id)
      } catch {
        return ''
      }
    })()
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: scr.w, height: scr.h } })
    const src = pickPrimarySource(sources, primaryId)
    if (!src) throw new Error('لم تُطابَق الشاشة الأساسية ضمن مصادر الالتقاط — أُوقف التكبير حتى لا تُنفَّذ إحداثيات على شاشة خاطئة')
    const full = src.thumbnail
    const fs = full.getSize()
    const kx = fs.width / scr.w
    const ky = fs.height / scr.h
    const crop = {
      x: Math.max(0, Math.min(fs.width - 1, Math.round(plan.crop.x * kx))),
      y: Math.max(0, Math.min(fs.height - 1, Math.round(plan.crop.y * ky))),
      width: Math.max(1, Math.round(plan.crop.width * kx)),
      height: Math.max(1, Math.round(plan.crop.height * ky))
    }
    crop.width = Math.min(crop.width, fs.width - crop.x)
    crop.height = Math.min(crop.height, fs.height - crop.y)
    const img = full.crop(crop).resize({ width: plan.out.w, height: plan.out.h, quality: 'best' })
    this.lastShot = null
    this.observed = true

    const [x1, y1, x2, y2] = plan.region
    const cxMid = Math.round((x1 + x2) / 2)
    const cyMid = Math.round((y1 + y2) / 2)

    const cachedUi = Date.now() - this.uiCacheAt < 4000 ? this.uiCacheEls : []
    const inRegion = cachedUi.filter((u) => u.cx >= x1 - 15 && u.cx <= x2 + 15 && u.cy >= y1 - 15 && u.cy <= y2 + 15)
    const uiLines = inRegion.length
      ? '\n🎯 عناصر قابلة للنقر مباشرة داخل هذه المنطقة (من آخر مسح UIA، استعمل إحداثيات الشاشة الكاملة هذه مباشرة):\n' +
        inRegion.slice(0, 12).map((u) => `  • [${u.role}] «${u.name || 'عنصر'}» ← انقر مباشرة عند coordinate: [${u.cx}, ${u.cy}]`).join('\n')
      : '\n🎯 لا عناصر UIA مخزنة لهذه المنطقة — نفّذ inspect_ui مرة واحدة عند الحاجة بدل إعادة zoom.'

    let colorLines = ''
    try {
      const bmp = Buffer.from(full.toBitmap())
      const cols = 16
      const rows = Math.max(6, Math.min(16, Math.round((16 * crop.height) / Math.max(1, crop.width))))
      const codes = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
      const legend = new Map<string, { n: number; r: number; g: number; b: number; cx: number; cy: number }>()
      const gridRows: string[] = []
      const sampleAt = (px: number, py: number) => {
        let r = 0
        let g = 0
        let b = 0
        let cnt = 0
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const sx = Math.round(px + dx)
            const sy = Math.round(py + dy)
            if (sx < 0 || sy < 0 || sx >= fs.width || sy >= fs.height) continue
            const off = (sy * fs.width + sx) * 4
            b += bmp[off] ?? 0
            g += bmp[off + 1] ?? 0
            r += bmp[off + 2] ?? 0
            cnt++
          }
        }
        if (!cnt) return { r: 0, g: 0, b: 0 }
        return { r: Math.round(r / cnt), g: Math.round(g / cnt), b: Math.round(b / cnt) }
      }
      for (let row = 0; row < rows; row++) {
        let line = ''
        for (let col = 0; col < cols; col++) {
          const px = crop.x + ((col + 0.5) * crop.width) / cols
          const py = crop.y + ((row + 0.5) * crop.height) / rows
          const c = sampleAt(px, py)
          const key = `${c.r >> 5},${c.g >> 5},${c.b >> 5}`
          let ent = legend.get(key)
          if (!ent) {
            ent = { n: 0, r: 0, g: 0, b: 0, cx: 0, cy: 0 }
            legend.set(key, ent)
          }
          const lg = this.toLogical(px, py)
          ent.n++
          ent.r += c.r
          ent.g += c.g
          ent.b += c.b
          ent.cx += lg.x
          ent.cy += lg.y
          const idx = [...legend.keys()].indexOf(key)
          line += idx >= 0 && idx < codes.length ? codes[idx] : '?'
        }
        gridRows.push(line)
      }
      const entries = [...legend.entries()].slice(0, codes.length)
      const hex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0').toUpperCase()
      const legendLines = entries
        .map(([, e], i) => {
          const avgR = e.r / e.n
          const avgG = e.g / e.n
          const avgB = e.b / e.n
          return `  • ${codes[i]} ← #${hex(avgR)}${hex(avgG)}${hex(avgB)} ← مركز لون هذه الخلية [${Math.round(e.cx / e.n)}, ${Math.round(e.cy / e.n)}]`
        })
        .join('\n')
      colorLines =
        `\n🎨 خريطة ألوان المنطقة (${cols}×${rows} خلية، كل رمز = لون متقارب) — لاختيار لون من لوحة ألوان انقر مركز لون خلاياه من الأسطورة مباشرة بدل تقدير النسب:\n` +
        gridRows.join('\n') +
        `\nأسطورة الألوان (رمز ← اللون ← إحداثيات مركزها بالشاشة الكاملة):\n${legendLines}`
    } catch {
      colorLines = ''
    }

    const note =
      `🔍 تكبير المنطقة [${x1}, ${y1}, ${x2}, ${y2}] (مركزها في الشاشة الكاملة: [${cxMid}, ${cyMid}]).\n` +
      `انقر مباشرة بإحداثيات الشاشة الكاملة (${this.logical.w}×${this.logical.h}) بدون إعادة zoom مرة أخرى!${uiLines}${colorLines}`

    return {
      image: {
        mediaType: 'image/jpeg',
        data: img.toJPEG(88).toString('base64'),
        width: plan.out.w,
        height: plan.out.h,
        cursorX: this.state.cursor.x,
        cursorY: this.state.cursor.y,
        handX: this.state.hand.x,
        handY: this.state.hand.y,
        activeTitle: this.state.activeWindowTitle,
        activeProc: this.state.activeWindowProcess,
        unchanged: false
      },
      note
    }
  }

  async zoomRegionsShot(regionsRaw: number[][]): Promise<{ image: Awaited<ReturnType<DesktopController['screenshot']>>; note: string }> {
    const regions = regionsRaw.filter((r) => Array.isArray(r) && r.length >= 4).slice(0, 6)
    if (regions.length < 2) throw new Error('zoom متعدد المناطق يتطلب regions: [[x1,y1,x2,y2],...] بمنطقتين على الأقل.')
    const parts: { note: string; img: Electron.NativeImage; region: number[] }[] = []
    for (const region of regions) {
      const z = await this.zoomShot(region)
      const decoded = nativeImage.createFromBuffer(Buffer.from(z.image.data, 'base64'))
      parts.push({ note: z.note, img: decoded.resize({ width: 640, quality: 'good' }), region })
    }
    const cellW = Math.max(...parts.map((p) => p.img.getSize().width))
    const cellH = Math.max(...parts.map((p) => p.img.getSize().height))
    const cols = Math.ceil(Math.sqrt(parts.length))
    const rows = Math.ceil(parts.length / cols)
    const pad = 10
    const W = cols * cellW + (cols + 1) * pad
    const H = rows * cellH + (rows + 1) * pad
    const montage = Buffer.alloc(W * H * 4)
    for (let i = 0; i < W * H; i++) {
      montage[i * 4] = 36
      montage[i * 4 + 1] = 36
      montage[i * 4 + 2] = 46
      montage[i * 4 + 3] = 255
    }
    parts.forEach((p, idx) => {
      const bmp = p.img.toBitmap()
      const tw = p.img.getSize().width
      const th = p.img.getSize().height
      const ox = pad + (idx % cols) * (cellW + pad)
      const oy = pad + Math.floor(idx / cols) * (cellH + pad)
      for (let y = 0; y < th; y++) {
        const srcOff = y * tw * 4
        montage.set(bmp.subarray(srcOff, srcOff + tw * 4), ((oy + y) * W + ox) * 4)
      }
    })
    const joined = nativeImage.createFromBitmap(montage, { width: W, height: H })
    const note =
      `🔍 تكبير متعدد المناطق في طلب واحد (${parts.length} مناطق، اللوحات من اليسار لليمين ثم من الأعلى لأسفل بنفس ترتيب regions):\n` +
      parts.map((p, i) => `\n— لوحة ${i + 1} من ${parts.length} للمنطقة [${p.region.slice(0, 4).join(', ')}] —\n${p.note}`).join('\n')
    return {
      image: {
        mediaType: 'image/jpeg',
        data: joined.toJPEG(85).toString('base64'),
        width: W,
        height: H,
        cursorX: this.state.cursor.x,
        cursorY: this.state.cursor.y,
        handX: this.state.hand.x,
        handY: this.state.hand.y,
        activeTitle: this.state.activeWindowTitle,
        activeProc: this.state.activeWindowProcess,
        unchanged: false
      },
      note
    }
  }

  async executeComputerAction(
    input: ComputerStepInput,
    signal?: AbortSignal,
    capture = true
  ): Promise<{ summary: string; shot: DesktopShot }> {
    const nested = this.actionDepth > 0
    const run = async (): Promise<{ summary: string; shot: DesktopShot }> => {
      const epochAtEntry = this.inputEpoch
      await this.waitWhilePaused(signal)
      if (epochAtEntry !== this.inputEpoch) {
        throw new Error('تغيّر التحكم أثناء انتظار الاستئناف (أوقف المستخدم التنفيذ أو استلمه) — لم يُنفَّذ هذا الإجراء بإحداثيات قديمة. خذ screenshot جديدة ثم أعد التخطيط.')
      }
      if (signal?.aborted) throw abortError()
      this.actionDepth++
      try {
        return await this.runComputerAction(input, signal, capture)
      } catch (e) {
        await this.releaseHeldButtons()
        throw e
      } finally {
        this.actionDepth--
      }
    }
    if (nested) return run()
    const next = this.actionChain.then(run, run)
    this.actionChain = next.catch(() => {})
    return next
  }

  private assertControl(epoch: number, signal?: AbortSignal) {
    if (signal?.aborted) throw abortError()
    if (epoch !== this.inputEpoch || this.state.status === 'paused' || this.state.status === 'takeover') {
      throw new Error('استلم المستخدم التحكم أو أوقفه أثناء التنفيذ — لم يُنفَّذ الأثر الفيزيائي لهذا الإجراء. خذ screenshot جديدة قبل أي خطوة تالية.')
    }
  }

  private async assertForegroundStable() {
    const title = await this.foregroundTitle()
    if (title && this.state.activeWindowTitle && title !== this.state.activeWindowTitle) {
      throw new Error(`تغيّرت النافذة النشطة إلى «${title}» أثناء التجهيز (كانت «${this.state.activeWindowTitle}») — أُوقفت الكتابة حتى لا تذهب إلى نافذة خاطئة. خذ screenshot جديدة.`)
    }
    if (title) this.state.activeWindowTitle = title
  }

  private async runComputerAction(
    input: ComputerStepInput,
    signal?: AbortSignal,
    capture = true
  ): Promise<{ summary: string; shot: DesktopShot }> {
    if (signal?.aborted) throw abortError()
    const actionEpoch = this.inputEpoch

    const actionStartMs = Date.now()
    const execId = uid('exec_')
    let findMs = 0
    let execMs = 0
    let directVerified: boolean | undefined
    const kind = String(input.action || '').trim().toLowerCase()
    if (input.pose !== undefined && !ROBOT_POSES.includes(input.pose)) throw new Error('وضعية الروبوت غير معروفة.')
    if (input.thought) this.setThought(String(input.thought))
    this.setStatus('acting')
    if (kind !== 'batch') {
      const hasTargetHint = input.coordinate != null || input.x != null || input.y != null || !!input.target || !!input.element_ref || input.start_coordinate != null || input.start_x != null
      this.setPose(input.pose, kind, { hasTarget: hasTargetHint })
    }

    if ((kind === 'batch' || Array.isArray(input.steps)) && Array.isArray(input.steps) && input.steps.length > 0) {
      const stepSummaries: string[] = []
      let lastRes: { summary: string; shot: DesktopShot } | null = null
      const rawSteps = input.steps
      const steps = rawSteps.slice(0, 25)
      const truncatedNote = rawSteps.length > steps.length ? ` (قُصّت الدفعة إلى ${steps.length} خطوة من ${rawSteps.length} — قسّم الباقي على دفعة تالية)` : ''
      const batchEpoch = this.inputEpoch
      for (const [index, sub] of steps.entries()) {
        if (signal?.aborted) throw abortError()
        if (batchEpoch !== this.inputEpoch || this.state.status === 'paused' || this.state.status === 'takeover') {
          if (lastRes) {
            return {
              summary: `توقفت الدفعة بعد ${index} من ${steps.length} خطوة${truncatedNote} لأن المستخدم استلم التحكم أو أوقفه — لم تُنفَّذ الخطوات المتبقية حتى لا تُنفَّذ بإحداثيات قديمة. خذ screenshot جديدة.`,
              shot: lastRes.shot
            }
          }
          throw new Error('استلم المستخدم التحكم قبل بدء الدفعة — لم يُنفَّذ شيء. خذ screenshot جديدة.')
        }
        const delayMs = Math.max(0, Math.min(60000, Number(sub.delay_ms ?? 0) || 0))
        if (delayMs > 0) await sleep(delayMs, signal)
        this.assertControl(batchEpoch, signal)
        const repeats = Math.max(1, Math.min(20, Math.round(Number(sub.repeat ?? 1)) || 1))
        const gapMs = Math.max(0, Math.min(5000, Number(sub.repeat_gap_ms ?? 0) || 0))
        for (let iter = 0; iter < repeats; iter++) {
          if (iter > 0 && gapMs > 0) await sleep(gapMs, signal)
          this.assertControl(batchEpoch, signal)
          const isLastOverall = index === steps.length - 1 && iter === repeats - 1
          try {
            lastRes = await this.executeComputerAction(
              { ...sub, pose: sub.pose ?? input.pose, steps: undefined, fast: sub.fast ?? input.fast },
              signal,
              isLastOverall
            )
          } catch (e) {
            if (signal?.aborted) throw abortError()
            throw new Error(
              `توقفت الدفعة عند الخطوة ${index + 1} من ${steps.length} (${String(sub.action || '')}) التكرار ${iter + 1}/${repeats}؛ اكتملت ${index} خطوة قبلها وقد تكون الخطوة المتوقفة نُفّذت جزئياً: ${(e as Error).message}`
            )
          }
        }
        if (lastRes) stepSummaries.push(lastRes.summary.split(' | ')[0] || sub.action)
      }
      if (lastRes) {
        return {
          summary: `نُفّذت سلسلة أوامر (${stepSummaries.length} من ${steps.length} خطوة)${truncatedNote}: ${stepSummaries.join(' ← ')} | مؤشر النظام: (${lastRes.shot.cursorX}, ${lastRes.shot.cursorY}) | يد الروبوت: (${lastRes.shot.handX}, ${lastRes.shot.handY}) | النافذة النشطة: «${lastRes.shot.activeTitle || 'سطح المكتب'}»`,
          shot: lastRes.shot
        }
      }
    }

    if (kind === 'clipboard_read') {
      const raw = String((await Promise.resolve(clipboard.readText())) ?? '')
      const text = clip(redact(raw), 8000)
      const trace: ComputerActionTrace = {
        id: uid('act_'), execId, kind,
        x: this.state.hand.x, y: this.state.hand.y,
        nx: this.state.hand.nx, ny: this.state.hand.ny,
        pose: input.pose ?? 'keyboard', ts: Date.now(), method: 'none', usesSystemCursor: false
      }
      this.state = { ...this.state, lastAction: trace }
      this.broadcast()
      const shot = await this.capturedShot(false, capture)
      return {
        summary: `محتوى الحافظة (${raw.length} حرف):\n${text || '(الحافظة فارغة)'}`,
        shot
      }
    }

    if (kind === 'clipboard_write') {
      const text = String(input.text ?? '')
      clipboard.writeText(text)
      const trace: ComputerActionTrace = {
        id: uid('act_'), execId, kind,
        x: this.state.hand.x, y: this.state.hand.y,
        nx: this.state.hand.nx, ny: this.state.hand.ny,
        pose: input.pose ?? 'keyboard', ts: Date.now(), method: 'none', usesSystemCursor: false
      }
      this.state = { ...this.state, lastAction: trace }
      this.broadcast()
      const shot = await this.capturedShot(false, capture)
      return {
        summary: `نُسخ إلى الحافظة (${text.length} حرف): «${text.slice(0, 80)}»`,
        shot
      }
    }

    if (kind === 'inspect_ui' || kind === 'ui_map') {
      const thinkingTrace: ComputerActionTrace = {
        id: uid('act_'), execId, kind,
        x: this.state.hand.x, y: this.state.hand.y,
        nx: this.state.hand.nx, ny: this.state.hand.ny,
        pose: input.pose ?? 'thinking', ts: Date.now(),
        method: 'none'
      }
      this.state = { ...this.state, lastAction: thinkingTrace }
      this.broadcast()
      if (signal?.aborted) throw abortError()
      const scanStart = Date.now()
      const els = await this.inspectUiElements(45)
      findMs = Date.now() - scanStart
      this.uiScanEpoch++
      this.uiRefs.clear()
      const winTitle = this.state.activeWindowTitle
      const withRefs = els.map((e, idx) => {
        if (!e.name) return e
        const ref = `e${this.uiScanEpoch}-${idx + 1}`
        e.ref = ref
        this.uiRefs.set(ref, {
          epoch: this.uiScanEpoch,
          windowTitle: winTitle,
          name: e.name,
          role: e.role,
          cx: e.cx,
          cy: e.cy,
          at: Date.now()
        })
        return e
      })
      const scanTrace: ComputerActionTrace = {
        id: uid('act_'), execId, kind,
        x: this.state.hand.x, y: this.state.hand.y,
        nx: this.state.hand.nx, ny: this.state.hand.ny,
        pose: input.pose ?? 'monitor', ts: Date.now(),
        method: 'none',
        timings: { findMs, totalMs: Date.now() - actionStartMs }
      }
      this.state = { ...this.state, lastAction: scanTrace }
      this.broadcast()
      const shot = await this.capturedShot(false, capture)
      const caps = (e: Win32UiElement) => {
        const parts: string[] = []
        if (e.enabled === false) parts.push('معطّل')
        if (e.invoke) parts.push('invoke')
        if (e.setValue && !e.readOnly) parts.push('setValue')
        else if (e.setValue) parts.push('value(readonly)')
        return parts.length ? ` [${parts.join(', ')}]` : ''
      }
      const formatted = withRefs.length
        ? withRefs.map((e) => `${e.ref ? `[${e.ref}]` : '[—]'} ${e.role} «${e.name || 'بلا عنوان'}» ← coordinate: [${e.cx}, ${e.cy}] (${e.width}×${e.height})${caps(e)}`).join('\n')
        : '(لم تُكتشف عناصر UIA قياسية في هذه النافذة — اعتمد على الإحداثيات البصرية المباشرة من اللقطة)'
      const dupNames = new Map<string, number>()
      for (const e of withRefs) if (e.name) dupNames.set(e.name, (dupNames.get(e.name) ?? 0) + 1)
      const dupNote = [...dupNames.entries()].filter(([, n]) => n > 1).map(([n]) => n)
      return {
        summary:
          `🎯 الخريطة الهندسية للعناصر التفاعلية في «${shot.activeTitle || 'سطح المكتب'}» (${withRefs.length} عنصر — بإحداثيات الشاشة ${shot.width}×${shot.height}). ` +
          `مرجع العنصر (مثل e${this.uiScanEpoch}-3) صالح لهذا الفحص وهذه النافذة فقط. ⏱ فحص=${findMs}ms\n${formatted}` +
          (dupNote.length ? `\n⚠ أسماء مكررة (ميّزها بالمرجع أو الإحداثيات): ${dupNote.map((n) => `«${n}»`).join('، ')}` : ''),
        shot
      }
    }

    let rawX = input.coordinate?.[0] ?? input.x
    let rawY = input.coordinate?.[1] ?? input.y
    const rawStartX = input.start_coordinate?.[0] ?? input.start_x
    const rawStartY = input.start_coordinate?.[1] ?? input.start_y

    if (input.from_zoom && this.lastZoom && rawX != null && rawY != null) {
      const mapped = mapZoomPointToLogical(Number(rawX), Number(rawY), this.lastZoom)
      rawX = mapped.x
      rawY = mapped.y
    }

    const hasXY = rawX != null && rawY != null && !isNaN(Number(rawX)) && !isNaN(Number(rawY))

    let windowNote = ''
    if (input.window && String(input.window).trim()) {
      const wq = String(input.window).trim()
      const fw = await this.focusWindow(wq, false, false)
      if (fw.ok) {
        windowNote = ` [🪟 تم تفعيل «${fw.activeTitle || wq}» أولاً]`
        await sleep(120, signal)
      } else {
        throw new Error(`تعذّر تفعيل النافذة «${wq}». النافذة النشطة «${fw.activeTitle || 'سطح المكتب'}».`)
      }
    }

    let targetMatchedInfo = ''
    let target = hasXY ? this.toPhysical(Number(rawX), Number(rawY)) : null

    const DIRECT_KINDS = ['invoke_element', 'set_value', 'wait_for']
    if (input.target && String(input.target).trim() && !DIRECT_KINDS.includes(kind)) {
      const findStart = Date.now()
      const uiTarget = await this.findUiTarget(String(input.target))
      findMs = Date.now() - findStart
      if (uiTarget) {
        target = {
          physX: uiTarget.physX,
          physY: uiTarget.physY,
          clampedX: uiTarget.clampedX,
          clampedY: uiTarget.clampedY,
          nx: uiTarget.nx,
          ny: uiTarget.ny
        }
        targetMatchedInfo = ` [🎯 UIA: ${uiTarget.role} «${uiTarget.name}» @(${uiTarget.clampedX},${uiTarget.clampedY})]`
      } else if (!target) {
        const candidates = await this.inspectUiElements(25)
        const near = candidates
          .map((c) => c.name)
          .filter(Boolean)
          .slice(0, 12)
        const shot = await this.capturedShot(false, capture)
        return {
          summary:
            `لم يُعثر على عنصر واجهة باسم «${String(input.target).trim()}» في النافذة «${this.state.activeWindowTitle || 'سطح المكتب'}».\n` +
            (near.length
              ? `العناصر التفاعلية المتاحة فعلياً الآن:\n` +
                near.map((n) => `  • ${n}`).join('\n') +
                `\nأو استعمل الإحداثيات المباشرة من اللقطة المرفقة (${this.logical.w}×${this.logical.h}).`
              : `لا توجد عناصر UIA قياسية في هذه النافذة — استعمل الإحداثيات المباشرة من اللقطة المرفقة (${this.logical.w}×${this.logical.h}).`),
          shot
        }
      }
    }

    const hasStart = rawStartX != null && rawStartY != null && !isNaN(Number(rawStartX)) && !isNaN(Number(rawStartY))
    const startTarget = hasStart ? this.toPhysical(Number(rawStartX), Number(rawStartY)) : null

    let pendingPose: RobotPoseName | undefined
    let glideMs = -1
    let glideSyncMs = 0
    const recordTrace = (
      detail?: string,
      hit?: Win32HitResult | null,
      pose?: RobotPoseName,
      opts?: {
        method?: ExecutionMethod
        usesSystemCursor?: boolean
        verified?: boolean
        point?: { x: number; y: number; nx: number; ny: number }
        source?: HandPoint['source']
      }
    ) => {
      const px = opts?.point ?? (target ? { x: target.clampedX, y: target.clampedY, nx: target.nx, ny: target.ny } : null)
      const usesSystemCursor = opts?.usesSystemCursor ?? actionUsesSystemCursor(kind, !!target)
      const method: ExecutionMethod =
        opts?.method ?? (usesSystemCursor ? 'physical' : kind === 'type' || kind === 'key' || kind === 'hold_key' ? 'physical' : 'none')
      const trace: ComputerActionTrace = {
        id: uid('act_'),
        execId,
        kind,
        x: px?.x ?? this.state.hand.x,
        y: px?.y ?? this.state.hand.y,
        nx: px?.nx ?? this.state.hand.nx,
        ny: px?.ny ?? this.state.hand.ny,
        startX: startTarget?.clampedX,
        startY: startTarget?.clampedY,
        startNx: startTarget?.nx,
        startNy: startTarget?.ny,
        text: input.text ?? input.key ?? input.target,
        detail,
        hitRole: hit?.role,
        hitName: hit?.name,
        pose: input.pose ?? pose ?? pendingPose,
        ms: Date.now() - actionStartMs,
        ts: Date.now(),
        method,
        usesSystemCursor,
        verified: opts?.verified
      }
      const mayMoveHand = !!opts?.point || actionUsesSystemCursor(kind, !!target)
      if (px && mayMoveHand) {
        const source: HandPoint['source'] =
          opts?.source ?? (method === 'uia-invoke' || method === 'uia-set-value' ? 'uia' : usesSystemCursor ? 'physical' : 'target')
        this.setHand(px.x, px.y, px.nx, px.ny, source, usesSystemCursor)
      } else if (!usesSystemCursor) {
        this.state.hand = { ...this.state.hand, usesSystemCursor: false }
      }
      this.state = { ...this.state, lastAction: trace, thought: this.describeActivity(kind, trace.text, trace.hitName, input.target) }
      this.broadcast()
    }

    const syncCursorFrom = (res: any) => {
      if (res && typeof res.x === 'number' && typeof res.y === 'number') {
        this.state.cursor = this.toLogical(res.x, res.y)
      }
    }

    if (!this.observed && !['screenshot', 'cursor_position', 'zoom', 'wait'].includes(kind)) {
      await this.screenshot(true)
    }

    const sig = actionSignature(kind, {
      ...input,
      x: target?.clampedX ?? rawX,
      y: target?.clampedY ?? rawY
    })
    const beforeFp = this.frameFp

    const gate = this.cycleGuard.preflight(kind, target?.clampedX, target?.clampedY, sig)
    if (gate.blocked && POINTER_ACTIONS.has(kind)) {
      const where = describeAction(kind, target?.clampedX, target?.clampedY)
      log.warn(`[loop-guard] تكرر «${where}» في ${gate.unchangedRepeats} محاولات بلا تغيير مرئي`)
    }

    if (!target && ['left_click', 'click', 'double_click', 'triple_click', 'right_click', 'middle_click', 'left_mouse_down', 'left_mouse_up', 'scroll'].includes(kind)) {
      try {
        const cur = await win32Worker.call<any>('cursor')
        if (cur && typeof cur.x === 'number' && typeof cur.y === 'number') {
          if (cur.screenW && cur.screenH) this.applyScreenSize(cur.screenW, cur.screenH)
          this.state.cursor = this.toLogical(cur.x, cur.y)
          target = this.toPhysical(this.state.cursor.x, this.state.cursor.y)
        }
      } catch {}
    }

    if (target) {
      const classified = input.pose ?? this.classifyElementPose(kind, target.clampedX, target.clampedY)
      if (classified) {
        pendingPose = classified
        this.setPose(classified, kind, { hasTarget: true })
      }
      glideMs = virtualGlideMs(this.state.hand.x, this.state.hand.y, target.clampedX, target.clampedY)
      if (kind !== 'left_click_drag' && kind !== 'drag') {
        const trackDur = kind === 'left_mouse_down' || kind === 'left_mouse_up' ? 170 : Math.max(150, glideMs)
        glideSyncMs = trackDur
        floatingHud.trackToPhysical(target.physX, target.physY, this.state.screenWidth, this.state.screenHeight, trackDur, pendingPose ?? input.pose ?? (ROBOT_ACTION_POSE[kind] === 'keyboard' ? 'pointer' : ''), kind)
      }
    }
    if (signal?.aborted) throw abortError()

    if (DIRECT_KINDS.includes(kind)) {
      const isInvoke = kind === 'invoke_element'
      const method: ExecutionMethod = isInvoke ? 'uia-invoke' : 'uia-set-value'
      let query = String(input.target ?? '').trim()
      let expectedPhys: { physX: number; physY: number } | undefined
      let handPoint: { x: number; y: number; nx: number; ny: number } | undefined
      let handTracked = false
      if (input.element_ref) {
        const resolvedRef = await this.resolveRef(String(input.element_ref))
        if ('error' in resolvedRef) {
          const shot = await this.capturedShot(false, capture)
          recordTrace(resolvedRef.error, null, input.pose ?? 'search', { method: 'none', usesSystemCursor: false })
          return { summary: resolvedRef.error, shot }
        }
        query = resolvedRef.snap.name
        const phys = this.toPhysical(resolvedRef.snap.cx, resolvedRef.snap.cy)
        expectedPhys = { physX: phys.physX, physY: phys.physY }
        handPoint = { x: phys.clampedX, y: phys.clampedY, nx: phys.nx, ny: phys.ny }
        handTracked = true
        floatingHud.trackToPhysical(phys.physX, phys.physY, this.state.screenWidth, this.state.screenHeight, 320, input.pose ?? '', kind)
      }
      if (!query) {
        const shot = await this.capturedShot(false, capture)
        const msg = 'العملية المباشرة تتطلب target (اسم العنصر كما في inspect_ui) أو element_ref من أحدث فحص. لم يُنفَّذ شيء.'
        recordTrace(msg, null, input.pose ?? 'search', { method: 'none', usesSystemCursor: false, point: handPoint })
        return { summary: msg, shot }
      }

      if (kind === 'wait_for') {
        const cond = input.condition ?? 'exists'
        const timeoutMs = Math.min(60000, Math.max(250, Number(input.timeout_ms ?? (input.duration != null ? Number(input.duration) * 1000 : 8000)) || 8000))
        const waitStart = Date.now()
        let lastState: Win32ElementState | null = null
        let met = false
        let workerErr = ''
        while (Date.now() - waitStart < timeoutMs) {
          if (signal?.aborted) throw abortError()
          await this.waitWhilePaused(signal)
          if (signal?.aborted) throw abortError()
          try {
            lastState = await this.elementState(query, expectedPhys)
          } catch (e) {
            workerErr = (e as Error).message
            break
          }
          if (lastState.status === 'timeout') {
            workerErr = 'انتهت مهلة عامل UIA أثناء فحص الحالة'
            break
          }
          const el = lastState.element
          const stale = lastState.stale === true
          met =
            cond === 'exists'
              ? !!lastState.found && !stale && el?.offscreen !== true
              : cond === 'enabled'
                ? !!lastState.found && !stale && el?.enabled === true && el?.offscreen !== true
                : !lastState.found || el?.offscreen === true || stale
          if (met) break
          const remain = timeoutMs - (Date.now() - waitStart)
          if (remain <= 0) break
          await sleep(Math.min(200, remain), signal)
        }
        findMs = Date.now() - waitStart
        const el = lastState?.element
        if (el && typeof el.cx === 'number' && typeof el.cy === 'number') {
          handPoint = { x: el.cx, y: el.cy, nx: el.cx / Math.max(1, this.logical.w), ny: el.cy / Math.max(1, this.logical.h) }
          const physPt = this.toPhysical(el.cx, el.cy)
          floatingHud.trackToPhysical(physPt.physX, physPt.physY, this.state.screenWidth, this.state.screenHeight, 240, input.pose ?? 'search', kind)
        }
        const shot = await this.capturedShot(false, capture)
        const lastText = workerErr
          ? `تعذّر الاتصال بعامل UIA أثناء الانتظار: ${workerErr}`
          : lastState?.stale && el
            ? `العنصر تغيّر موضعه منذ المرجع: [${el.role}] «${el.name || query}» عند [${el.cx}, ${el.cy}]`
            : lastState?.found && el
              ? `موجود: [${el.role}] «${el.name || query}» enabled=${el.enabled === false ? 'false' : 'true'} offscreen=${el.offscreen === true ? 'true' : 'false'}`
              : `غير موجود في النافذة النشطة «${this.state.activeWindowTitle || 'سطح المكتب'}»`
        recordTrace(
          met ? `تحققت حالة «${cond}» للعنصر «${query}»` : `انتهت مهلة انتظار حالة «${cond}» للعنصر «${query}»`,
          null,
          input.pose ?? 'search',
          { method: 'none', usesSystemCursor: false, verified: met, point: handPoint }
        )
        return {
          summary: `⏳ انتظار «${query}» (شرط: ${cond}): ${met ? 'تحقق الشرط' : 'لم يتحقق الشرط خلال المهلة'} بعد ${findMs}ms. آخر حالة مرصودة: ${lastText}. | يد الروبوت: (${this.state.hand.x}, ${this.state.hand.y}) | مؤشر النظام لم يتحرك بفعل هذا الانتظار.`,
          shot
        }
      }

      const setText = String(input.value ?? input.text ?? '')
      if (!isInvoke && input.value == null && input.text == null) {
        const shot = await this.capturedShot(false, capture)
        const msg = 'set_value يتطلب حقل value (القيمة المراد تعيينها كاملة). لم يُنفَّذ شيء.'
        recordTrace(msg, null, input.pose ?? ROBOT_ACTION_POSE[kind] ?? 'pointer', { method: 'uia-set-value', usesSystemCursor: false, point: handPoint })
        return { summary: msg, shot }
      }
      const execStart = Date.now()
      let res: Win32DirectResult
      try {
        res = isInvoke ? await this.invokeUiElement(query, expectedPhys) : await this.setUiValue(query, setText, expectedPhys)
      } catch (e) {
        const shot = await this.capturedShot(false, capture)
        const msg = `تعذّر اتصال عامل UIA أثناء ${isInvoke ? 'التفعيل المباشر' : 'تعيين القيمة'} («${query}»): ${(e as Error).message}. هذا عطل اتصال بالعامل وليس غيابَ عنصر — لم يُؤكَّد تنفيذ أي أثر، فلا تكرر العملية حتى تتأكد بلقطة جديدة.`
        recordTrace(msg, null, input.pose ?? ROBOT_ACTION_POSE[kind] ?? 'pointer', { method, usesSystemCursor: false, point: handPoint })
        return { summary: msg, shot }
      }
      execMs = Date.now() - execStart
      const fgNote =
        res.fgBefore != null && res.fgAfter != null && res.fgBefore !== res.fgAfter
          ? ` انتقل تركيز النافذة من «${res.fgBefore}» إلى «${res.fgAfter}».`
          : ''
      let statusText = ''
      let ambiguousList = ''
      if (res.status === 'ambiguous') {
        const els = await this.inspectUiElements(45).catch(() => [] as Win32UiElement[])
        const same = els.filter((e) => e.name === query || e.name.toLowerCase() === query.toLowerCase())
        ambiguousList = same.length
          ? `\nالمرشحون المتماثلون:\n${same.map((e) => `  • [${e.role}] «${e.name}» عند [${e.cx}, ${e.cy}]`).join('\n')}\nاستخدم coordinate مباشرة أو element_ref من inspect_ui للتمييز بينهم.`
          : ''
      }
      switch (res.status) {
        case 'invoked':
          statusText = `فُعّل العنصر «${query}» عبر InvokePattern مرة واحدة دون تحريك مؤشر النظام أو النقر الفيزيائي.${fgNote}`
          break
        case 'set':
          statusText = `عُيّنت قيمة الحقل «${query}» عبر ValuePattern دون كتابة فيزيائية ودون إرسال Enter. قراءة لاحقة: «${String(res.readBack ?? '').slice(0, 120)}» — مطابقة للقيمة المطلوبة: ${res.verified ? 'نعم' : 'لا'}.${fgNote}`
          break
        case 'unsupported':
          statusText = isInvoke
            ? `العنصر «${query}» لا يعلن دعم InvokePattern، لذلك لم يُنفَّذ أي تفعيل. البدائل المتاحة: نقرة فيزيائية عند مركزه (coordinate من inspect_ui أو left_click مع target) ستستخدم مؤشر النظام.`
            : `العنصر «${query}» لا يدعم ValuePattern القابل للكتابة، لذلك لم تُغيَّر قيمته. البديل: action=type مع target (كتابة فيزيائية تُحرّك مؤشر النظام عند الحقل) أو left_click في الحقل ثم type.`
          break
        case 'readonly':
          statusText = `الحقل «${query}» يدعم ValuePattern لكنه للقراءة فقط (IsReadOnly)، لذلك لم تُغيَّر قيمته. البديل إن أمكن: type عند الحقل إن كان قابلاً للتحرير بالكيبورد.`
          break
        case 'disabled':
          statusText = `العنصر «${query}» موجود لكنه معطّل حالياً، لذلك لم يُنفَّذ شيء. انتظر تمكينه (wait_for condition=enabled) أو اختر عنصراً آخر.`
          break
        case 'ambiguous':
          statusText = `وُجد أكثر من عنصر مطابق للاسم «${query}»، لذلك لم يُنفَّذ شيء حتى لا يقع الأثر على العنصر الخاطئ.${ambiguousList}`
          break
        case 'stale':
          statusText = `العنصر «${query}» تغيّر موضعه أو زال منذ أخذ المرجع [( ${res.element?.cx ?? ''}, ${res.element?.cy ?? ''} ) ببكسلات فيزيائية]، لذلك لم يُنفَّذ شيء على أي بديل. نفّذ inspect_ui من جديد.`
          break
        case 'notfound':
          statusText = `لا يوجد عنصر واجهة باسم «${query}» في النافذة النشطة «${this.state.activeWindowTitle || 'سطح المكتب'}». نفّذ inspect_ui لرؤية العناصر الحالية الحقيقية ثم أعد المحاولة.`
          break
        case 'timeout':
          statusText = `انتهت مهلة عامل UIA أثناء تنفيذ العملية على «${query}» — تعذّر التأكد هل وقع الأثر أم لا. لا تكرر العملية فوراً؛ خذ screenshot جديدة للتحقق من الحالة أولاً.`
          break
        case 'busy':
          statusText = `عامل UIA ما زال منشغلاً بعملية مباشرة سابقة على «${query}» لم تُؤكَّد نتيجتها بعد، لذلك لم يُنفَّذ شيء جديد. انتظر قليلاً ثم خذ screenshot جديدة للتحقق قبل أي محاولة.`
          break
        default:
          statusText = `فشلت العملية المباشرة على «${query}»: ${res.error || res.status}. لم يُؤكَّد أي أثر.`
      }
      const elPhys = res.element
      const executed = res.status === 'invoked' || res.status === 'set'
      if (elPhys && typeof elPhys.cx === 'number' && typeof elPhys.cy === 'number') {
        const lp = this.toLogical(elPhys.cx, elPhys.cy)
        handPoint = { x: lp.x, y: lp.y, nx: lp.nx, ny: lp.ny }
        if (!handTracked && ['invoked', 'set', 'unsupported', 'readonly', 'disabled', 'stale'].includes(res.status)) {
          floatingHud.trackToPhysical(
            elPhys.cx, elPhys.cy, this.state.screenWidth, this.state.screenHeight, 300, input.pose ?? '', kind,
            executed ? execId : undefined,
            res.status === 'set' ? res.verified === true : undefined
          )
        } else if (handTracked && executed) {
          floatingHud.emitTouch(execId, res.status === 'set' ? res.verified === true : undefined)
        }
      } else if (executed) {
        floatingHud.emitTouch(execId, res.status === 'set' ? res.verified === true : undefined)
      }
      const shotStart = Date.now()
      const shot = await this.shotAfterAction(capture)
      const shotMs = Date.now() - shotStart
      const deltaNow = compareFingerprints(beforeFp, this.frameFp)
      const post = res.post
      const postChanged = res.status === 'invoked' && post ? post.enabled !== res.element?.enabled : false
      directVerified =
        res.status === 'invoked'
          ? deltaNow.changed || postChanged === true
          : res.status === 'set'
            ? res.verified === true
            : undefined
      const verifyNote =
        res.status === 'invoked' || res.status === 'set'
          ? directVerified
            ? ' التحقق: وقع أثر مرئي أو تطابقت قراءة العنصر اللاحقة.'
            : res.status === 'set'
              ? ' التحقق: تعذّر تأكيد مطابقة القيمة من القراءة اللاحقة — راجع اللقطة.'
              : ' التحقق: تعذّر التحقق من أثر مرئي؛ راجع اللقطة قبل أي تكرار.'
          : ''
      recordTrace(statusText, null, input.pose ?? ROBOT_ACTION_POSE[kind] ?? 'pointer', {
        method,
        usesSystemCursor: false,
        verified: directVerified,
        point: handPoint
      })
      const totalMs = Date.now() - actionStartMs
      return {
        summary: `${statusText}${verifyNote} | يد الروبوت: (${this.state.hand.x}, ${this.state.hand.y}) من مصدر ${this.state.hand.source} | مؤشر النظام بقي عند (${shot.cursorX}, ${shot.cursorY}) | ⏱ إيجاد=${findMs}ms تنفيذ=${execMs}ms لقطة=${shotMs}ms إجمالي=${totalMs}ms`,
        shot
      }
    }

    const glideSyncKinds = new Set(['left_click', 'click', 'double_click', 'triple_click', 'right_click', 'middle_click', 'repeat_click', 'left_mouse_down', 'left_mouse_up', 'scroll', 'type'])
    if (target && glideMs > 0 && !input.fast && (glideSyncKinds.has(kind) || (kind === 'mouse_move' && !this.leftButtonDown))) {
      await sleep(glideSyncMs > 0 ? glideSyncMs : glideMs, signal)
    }
    this.assertControl(actionEpoch, signal)

    let summary = ''
    let lastHit: Win32HitResult | null = null
    let reuseLastShot = false

    switch (kind) {
      case 'screenshot': {
        if (Array.isArray(input.regions) && input.regions.length >= 2) {
          const multi = await this.zoomRegionsShot(input.regions)
          recordTrace('لقطة متعددة المناطق', null, 'camera', { method: 'none', usesSystemCursor: false })
          return { summary: multi.note, shot: multi.image }
        }
        const shot = await this.screenshot(true)
        recordTrace('لقطة شاشة', null, 'camera', { method: 'none', usesSystemCursor: false })
        return {
          summary: `لقطة شاشة (${shot.width}×${shot.height}) | مؤشر النظام: (${shot.cursorX}, ${shot.cursorY}) (الصليب الأحمر/السماوي) | يد الروبوت: (${shot.handX}, ${shot.handY}) (المربع الوردي) | النافذة النشطة: «${shot.activeTitle || 'سطح المكتب'}»`,
          shot
        }
      }

      case 'zoom': {
        if (Array.isArray(input.regions) && input.regions.length >= 2) {
          const multi = await this.zoomRegionsShot(input.regions)
          recordTrace('تكبير متعدد المناطق', null, 'search')
          return { summary: multi.note, shot: multi.image }
        }
        const shot = await this.zoomShot(input.region)
        recordTrace('تكبير منطقة', null, 'search')
        return { summary: shot.note, shot: shot.image }
      }

      case 'cursor_position': {
        const c = await win32Worker.call<any>('cursor')
        this.applyScreenSize(c.screenW || this.state.screenWidth, c.screenH || this.state.screenHeight)
        const logPos = this.toLogical(c.x, c.y)
        this.state.cursor = logPos
        this.state.activeWindowTitle = String(c.activeTitle || '')
        this.state.activeWindowProcess = String(c.activeProc || '')
        recordTrace('قراءة موقع المؤشر', null, ROBOT_ACTION_POSE[kind] ?? 'pointer', { method: 'none', usesSystemCursor: false })
        const shot = await this.capturedShot(false, capture)
        return {
          summary: `موقع المؤشر الحالي: (${logPos.x}, ${logPos.y}) | يد الروبوت عند (${this.state.hand.x}, ${this.state.hand.y}) ولم تتغير بهذا الاستعلام | النافذة النشطة: «${this.state.activeWindowTitle || 'سطح المكتب'}»${this.state.activeWindowProcess ? ` (${this.state.activeWindowProcess})` : ''}`,
          shot
        }
      }

      case 'move_sequence': {
        const pts = (input.path ?? [])
          .filter((p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])))
          .slice(0, 24)
        if (!pts.length) throw new Error('أمر move_sequence يتطلب path: [[x,y],...] بنقطة واحدة على الأقل.')
        const dwell = Math.max(0, Math.min(5000, Number(input.repeat_gap_ms ?? input.delay_ms ?? 120) || 0))
        let lastT: ReturnType<DesktopController['toPhysical']> | null = null
        let seqHit: Win32HitResult | null = null
        for (let i = 0; i < pts.length; i++) {
          this.assertControl(actionEpoch, signal)
          const t = this.toPhysical(Number(pts[i][0]), Number(pts[i][1]))
          const dur = input.fast ? 60 : virtualGlideMs(this.state.hand.x, this.state.hand.y, t.clampedX, t.clampedY)
          floatingHud.trackToPhysical(t.physX, t.physY, this.state.screenWidth, this.state.screenHeight, Math.max(80, dur), input.pose ?? '', kind)
          this.setHand(t.clampedX, t.clampedY, t.nx, t.ny, this.leftButtonDown ? 'physical' : 'virtual', this.leftButtonDown)
          if (this.leftButtonDown) {
            const res = await win32Worker.call<{ hit?: Win32HitResult | null }>('move', {
              x: t.physX,
              y: t.physY,
              durationMs: input.fast ? 60 : dur,
              straight: true
            })
            seqHit = res?.hit ?? seqHit
            syncCursorFrom(res)
          } else if (i < pts.length - 1) {
            await sleep(input.fast ? dwell : Math.max(dwell, Math.round(dur * 0.6)), signal)
          }
          lastT = t
        }
        if (lastT) {
          floatingHud.emitTouch(execId)
          recordTrace(`تحريك الروبوت عبر ${pts.length} نقاط بفاصل ${dwell}ms`, seqHit, undefined, {
            method: this.leftButtonDown ? 'physical' : 'none',
            usesSystemCursor: this.leftButtonDown,
            point: { x: lastT.clampedX, y: lastT.clampedY, nx: lastT.nx, ny: lastT.ny },
            source: this.leftButtonDown ? 'physical' : 'virtual'
          })
        }
        if (!this.leftButtonDown) reuseLastShot = true
        summary = `تحرّك الروبوت عبر ${pts.length} نقاط متتابعة في طلب واحد بفاصل ${dwell}ms: ${pts.map((p) => `[${Math.round(Number(p[0]))},${Math.round(Number(p[1]))}]`).join(' ← ')}${this.leftButtonDown ? '' : ' — مؤشر نظام المستخدم لم يتحرك'}`
        break
      }

      case 'click_sequence': {
        const pts = (input.path ?? [])
          .filter((p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])))
          .slice(0, 24)
        if (!pts.length) throw new Error('أمر click_sequence يتطلب path: [[x,y],...] بنقطة واحدة على الأقل.')
        const gap = Math.max(0, Math.min(5000, Number(input.repeat_gap_ms ?? input.delay_ms ?? 250) || 0))
        let lastT: ReturnType<DesktopController['toPhysical']> | null = null
        for (let i = 0; i < pts.length; i++) {
          this.assertControl(actionEpoch, signal)
          const t = this.toPhysical(Number(pts[i][0]), Number(pts[i][1]))
          const dur = input.fast ? 60 : virtualGlideMs(this.state.hand.x, this.state.hand.y, t.clampedX, t.clampedY)
          floatingHud.trackToPhysical(t.physX, t.physY, this.state.screenWidth, this.state.screenHeight, Math.max(80, dur), input.pose ?? '', kind)
          this.setHand(t.clampedX, t.clampedY, t.nx, t.ny, 'virtual', false)
          if (!input.fast) await sleep(dur, signal)
          this.assertControl(actionEpoch, signal)
          const res = await win32Worker.call<{ hit?: Win32HitResult | null }>('click', {
            button: 'left',
            x: t.physX,
            y: t.physY,
            count: 1,
            moveMs: 0
          })
          if (i === 0) lastHit = res?.hit ?? null
          syncCursorFrom(res)
          lastT = t
          if (i + 1 < pts.length && gap > 0) await sleep(gap, signal)
        }
        if (lastT) {
          floatingHud.emitTouch(execId)
          recordTrace(`نقر أيسر متتابع عند ${pts.length} نقاط بفاصل ${gap}ms`, lastHit, undefined, {
            method: 'physical',
            usesSystemCursor: true,
            point: { x: lastT.clampedX, y: lastT.clampedY, nx: lastT.nx, ny: lastT.ny },
            source: 'physical'
          })
        }
        this.state.stats = { ...this.state.stats, clicks: this.state.stats.clicks + pts.length }
        summary = `نُقر بالزر الأيسر عند ${pts.length} نقاط متتابعة في طلب واحد بفاصل ${gap}ms: ${pts.map((p) => `[${Math.round(Number(p[0]))},${Math.round(Number(p[1]))}]`).join(' ← ')}`
        break
      }

      case 'mouse_move': {
        if (!target) throw new Error('أمر mouse_move يتطلب إحداثيات (x, y) أو coordinate: [x, y] أو target.')
        if (this.leftButtonDown) {
          const res = await win32Worker.call<{ hit?: Win32HitResult | null }>('move', {
            x: target.physX,
            y: target.physY,
            durationMs: glideMs, straight: true
          })
          lastHit = res?.hit ?? null
          syncCursorFrom(res)
          floatingHud.emitTouch(execId)
          recordTrace(`تحريك المؤشر أثناء السحب إلى (${target.clampedX}, ${target.clampedY})`, lastHit, undefined, {
            method: 'physical',
            usesSystemCursor: true,
            point: { x: target.clampedX, y: target.clampedY, nx: target.nx, ny: target.ny },
            source: 'physical'
          })
          summary = `تحرّك المؤشر الفيزيائي أثناء الضغط المستمر إلى (${target.clampedX}, ${target.clampedY})${targetMatchedInfo}`
        } else {
          recordTrace(`تحريك يد الروبوت إلى (${target.clampedX}, ${target.clampedY})`, null, undefined, {
            method: 'none',
            usesSystemCursor: false,
            point: { x: target.clampedX, y: target.clampedY, nx: target.nx, ny: target.ny },
            source: 'virtual'
          })
          reuseLastShot = true
          summary = `تحرّكت يد الروبوت (مؤشر التحكم) إلى (${target.clampedX}, ${target.clampedY})${targetMatchedInfo} — مؤشر نظام المستخدم لم يتحرك`
        }
        break
      }

      case 'left_click':
      case 'click': {
        const px = target ? target.physX : -1
        const py = target ? target.physY : -1
        const res = await win32Worker.call<{ hit?: Win32HitResult | null }>('click', {
          button: 'left',
          x: px,
          y: py,
          count: 1,
          moveMs: 0
        })
        lastHit = res?.hit ?? null
        syncCursorFrom(res)
        floatingHud.emitTouch(execId)
        this.state.stats = { ...this.state.stats, clicks: this.state.stats.clicks + 1 }
        if (input.text != null && String(input.text).length > 0) {
          const txt = String(input.text)
          await sleep(35, signal)
          this.assertControl(actionEpoch, signal)
          await this.assertForegroundStable()
          await win32Worker.call(
            'type',
            { text: txt, delayMs: 0, clear: !!input.clear },
            Math.max(12000, txt.length * 25 + 6000)
          )
          if (input.submit) {
            await sleep(25, signal)
            await win32Worker.call('key', { key: 'Return', holdMs: 25 })
          }
          this.state.stats = { ...this.state.stats, chars: this.state.stats.chars + txt.length }
          recordTrace(
            `نقر (${target?.clampedX ?? ''},${target?.clampedY ?? ''}) + كتابة «${txt.slice(0, 35)}»`,
            lastHit
          )
          summary = `نُقر عند (${target?.clampedX ?? this.state.cursor.x}, ${target?.clampedY ?? this.state.cursor.y})${targetMatchedInfo} وكُتب «${txt.slice(0, 50)}»${input.submit ? ' + Enter' : ''}`
        } else {
          recordTrace(
            target ? `نقر أيسر عند (${target.clampedX}, ${target.clampedY})` : 'نقر أيسر في الموضع الحالي',
            lastHit
          )
          summary = target
            ? `نُقر بالزر الأيسر عند (${target.clampedX}, ${target.clampedY})${targetMatchedInfo}`
            : 'نُقر بالزر الأيسر'
        }
        break
      }

      case 'double_click': {
        const px = target ? target.physX : -1
        const py = target ? target.physY : -1
        const res = await win32Worker.call<{ hit?: Win32HitResult | null }>('click', {
          button: 'left',
          x: px,
          y: py,
          count: 2,
          moveMs: 0
        })
        lastHit = res?.hit ?? null
        syncCursorFrom(res)
        floatingHud.emitTouch(execId)
        recordTrace(target ? `نقر مزدوج عند (${target.clampedX}, ${target.clampedY})` : 'نقر مزدوج', lastHit)
        this.state.stats = { ...this.state.stats, clicks: this.state.stats.clicks + 2 }
        summary = target
          ? `نُقر نقراً مزدوجاً عند (${target.clampedX}, ${target.clampedY})${targetMatchedInfo}`
          : 'نُقر نقراً مزدوجاً'
        break
      }

      case 'triple_click': {
        const px = target ? target.physX : -1
        const py = target ? target.physY : -1
        const res = await win32Worker.call<{ hit?: Win32HitResult | null }>('click', {
          button: 'left',
          x: px,
          y: py,
          count: 3,
          moveMs: 0
        })
        lastHit = res?.hit ?? null
        syncCursorFrom(res)
        floatingHud.emitTouch(execId)
        recordTrace(target ? `نقر ثلاثي عند (${target.clampedX}, ${target.clampedY})` : 'نقر ثلاثي', lastHit)
        this.state.stats = { ...this.state.stats, clicks: this.state.stats.clicks + 3 }
        if (input.text != null && String(input.text).length > 0) {
          const txt = String(input.text)
          await sleep(25, signal)
          this.assertControl(actionEpoch, signal)
          await this.assertForegroundStable()
          await win32Worker.call('type', { text: txt, delayMs: 0 }, Math.max(12000, txt.length * 25 + 6000))
          if (input.submit) {
            await sleep(25, signal)
            await win32Worker.call('key', { key: 'Return', holdMs: 25 })
          }
          this.state.stats = { ...this.state.stats, chars: this.state.stats.chars + txt.length }
          summary = `نُقر ثلاثياً عند (${target?.clampedX ?? this.state.cursor.x}, ${target?.clampedY ?? this.state.cursor.y}) واستُبدل النص بـ «${txt.slice(0, 50)}»${input.submit ? ' + Enter' : ''}`
        } else {
          summary = target
            ? `نُقر نقراً ثلاثياً عند (${target.clampedX}, ${target.clampedY})${targetMatchedInfo}`
            : 'نُقر نقراً ثلاثياً'
        }
        break
      }

      case 'right_click': {
        const px = target ? target.physX : -1
        const py = target ? target.physY : -1
        const res = await win32Worker.call<{ hit?: Win32HitResult | null }>('click', {
          button: 'right',
          x: px,
          y: py,
          count: 1,
          moveMs: 0
        })
        lastHit = res?.hit ?? null
        syncCursorFrom(res)
        floatingHud.emitTouch(execId)
        recordTrace(target ? `نقر أيمن عند (${target.clampedX}, ${target.clampedY})` : 'نقر أيمن', lastHit)
        this.state.stats = { ...this.state.stats, clicks: this.state.stats.clicks + 1 }
        summary = target
          ? `نُقر بالزر الأيمن عند (${target.clampedX}, ${target.clampedY})${targetMatchedInfo}`
          : 'نُقر بالزر الأيمن'
        break
      }

      case 'middle_click': {
        const px = target ? target.physX : -1
        const py = target ? target.physY : -1
        const res = await win32Worker.call<{ hit?: Win32HitResult | null }>('click', {
          button: 'middle',
          x: px,
          y: py,
          count: 1,
          moveMs: 0
        })
        lastHit = res?.hit ?? null
        syncCursorFrom(res)
        floatingHud.emitTouch(execId)
        recordTrace(target ? `نقر أوسط عند (${target.clampedX}, ${target.clampedY})` : 'نقر أوسط', lastHit)
        this.state.stats = { ...this.state.stats, clicks: this.state.stats.clicks + 1 }
        summary = target
          ? `نُقر بالزر الأوسط عند (${target.clampedX}, ${target.clampedY})${targetMatchedInfo}`
          : 'نُقر بالزر الأوسط'
        break
      }

      case 'repeat_click': {
        if (!target) throw new Error('أمر repeat_click يتطلب إحداثيات (x, y) أو coordinate: [x, y] أو target.')
        const n = Math.max(1, Math.min(20, Math.round(Number(input.repeat ?? input.amount ?? 3)) || 3))
        const iv = Math.max(0, Math.min(5000, Number(input.repeat_gap_ms ?? input.delay_ms ?? 300) || 0))
        for (let i = 0; i < n; i++) {
          this.assertControl(actionEpoch, signal)
          const res = await win32Worker.call<{ hit?: Win32HitResult | null }>('click', {
            button: 'left',
            x: target.physX,
            y: target.physY,
            count: 1,
            moveMs: 0
          })
          if (i === 0) lastHit = res?.hit ?? null
          syncCursorFrom(res)
          if (i + 1 < n && iv > 0) await sleep(iv, signal)
        }
        floatingHud.emitTouch(execId)
        recordTrace(`نقر أيسر مكرر ${n} مرة عند (${target.clampedX}, ${target.clampedY}) بفاصل ${iv}ms`, lastHit)
        this.state.stats = { ...this.state.stats, clicks: this.state.stats.clicks + n }
        summary = `نُقر بالزر الأيسر ${n} مرة عند (${target.clampedX}, ${target.clampedY})${targetMatchedInfo} بفاصل ${iv}ms بين النقرات`
        break
      }

      case 'left_mouse_down': {
        const px = target ? target.physX : -1
        const py = target ? target.physY : -1
        if (px >= 0) this.parkedUserPhys = await this.currentSystemPhys()
        this.leftButtonDown = true
        try {
          await win32Worker.call('mouseButton', { button: 'left', down: true, x: px, y: py, moveMs: 0 })
        } catch (e) {
          this.leftButtonDown = false
          throw e
        }
        floatingHud.emitTouch(execId)
        recordTrace('ضغط زر الماوس الأيسر باستمرار')
        summary = 'ضُغط زر الماوس الأيسر للأسفل — مؤشر نظام المستخدم محفوظ في مكانه وسيُعاد إليه عند الإفلات'
        break
      }

      case 'left_mouse_up': {
        const px = target ? target.physX : -1
        const py = target ? target.physY : -1
        await win32Worker.call('mouseButton', {
          button: 'left',
          down: false,
          x: px,
          y: py,
          moveMs: 0,
          restoreX: this.parkedUserPhys?.x ?? -1,
          restoreY: this.parkedUserPhys?.y ?? -1
        })
        this.parkedUserPhys = null
        floatingHud.emitTouch(execId)
        this.leftButtonDown = false
        recordTrace('إفلات زر الماوس الأيسر')
        summary = 'أُفلت زر الماوس الأيسر وأُعيد مؤشر نظام المستخدم إلى مكانه'
        break
      }

      case 'left_click_drag':
      case 'drag': {
        if (!target && Array.isArray(input.path) && input.path.length >= 2) {
          const lastP = input.path[input.path.length - 1]
          target = this.toPhysical(Number(lastP?.[0]), Number(lastP?.[1]))
        }
        if (!target) throw new Error('أمر left_click_drag يتطلب إحداثيات النهاية (x, y) أو coordinate: [x, y] أو path من نقطتين على الأقل [[x,y],...].')
        const dragMsTotal = input.fast ? 260 : startTarget ? 520 : 380
        let startPhys: { x: number; y: number }
        let dragStartLogical: { x: number; y: number } | null = null
        const epoch = this.inputEpoch
        let cancelled = false
        const pathPhys =
          Array.isArray(input.path) && input.path.length >= 2
            ? input.path
                .slice(0, 12)
                .map((p) => {
                  const q = this.toPhysical(Number(p?.[0]), Number(p?.[1]))
                  return { x: q.physX, y: q.physY }
                })
                .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
            : null
        if (pathPhys && pathPhys.length >= 2) {
          startPhys = { x: pathPhys[0].x, y: pathPhys[0].y }
          const segDur = Math.max(60, Math.round(dragMsTotal / (pathPhys.length - 1)))
          floatingHud.trackPathToPhysical(
            pathPhys,
            [Math.max(150, glideMs), ...Array.from({ length: pathPhys.length - 1 }, () => segDur)],
            this.state.screenWidth,
            this.state.screenHeight,
            pendingPose ?? input.pose ?? '',
            kind
          )
          if (!input.fast) {
            await sleep(Math.max(150, glideMs), signal).catch(() => {
              cancelled = true
            })
          }
        } else if (startTarget) {
          startPhys = { x: startTarget.physX, y: startTarget.physY }
          floatingHud.trackPathToPhysical(
            [
              { x: startPhys.x, y: startPhys.y },
              { x: target.physX, y: target.physY }
            ],
            [Math.max(150, glideMs), dragMsTotal],
            this.state.screenWidth,
            this.state.screenHeight,
            pendingPose ?? input.pose ?? '',
            kind
          )
          if (!input.fast) {
            await sleep(Math.max(150, glideMs), signal).catch(() => {
              cancelled = true
            })
          }
        } else {
          const hp = this.toPhysical(this.state.hand.x, this.state.hand.y)
          dragStartLogical = { x: hp.clampedX, y: hp.clampedY }
          startPhys = { x: hp.physX, y: hp.physY }
          floatingHud.trackToPhysical(target.physX, target.physY, this.state.screenWidth, this.state.screenHeight, dragMsTotal, pendingPose ?? input.pose ?? '', kind)
        }
        if (signal?.aborted || epoch !== this.inputEpoch || this.state.status === 'paused' || this.state.status === 'takeover') cancelled = true
        let parkedDrag: { x: number; y: number } | null = null
        if (!cancelled) {
          parkedDrag = await this.currentSystemPhys()
          if (signal?.aborted || epoch !== this.inputEpoch || this.state.status === 'paused' || this.state.status === 'takeover') cancelled = true
        }
        if (!cancelled) {
          const parked = parkedDrag
          this.leftButtonDown = true
          try {
            const res =
              pathPhys && pathPhys.length >= 2
                ? await win32Worker.call<any>(
                    'dragPathPoints',
                    {
                      xs: pathPhys.map((p) => p.x),
                      ys: pathPhys.map((p) => p.y),
                      durMs: dragMsTotal,
                      restoreX: parked?.x ?? -1,
                      restoreY: parked?.y ?? -1
                    },
                    dragMsTotal + 6000
                  )
                : await win32Worker.call<any>(
                    'dragPath',
                    {
                      x1: startPhys.x,
                      y1: startPhys.y,
                      x2: target.physX,
                      y2: target.physY,
                      durMs: dragMsTotal,
                      restoreX: parked?.x ?? -1,
                      restoreY: parked?.y ?? -1
                    },
                    dragMsTotal + 6000
                  )
            lastHit = res?.hit ?? null
            syncCursorFrom(res)
          } catch (e) {
            if (signal?.aborted || epoch !== this.inputEpoch || this.state.status === 'paused' || this.state.status === 'takeover') cancelled = true
            else {
              await win32Worker
                .call('mouseButton', {
                  button: 'left',
                  down: false,
                  x: -1,
                  y: -1,
                  restoreX: parked?.x ?? -1,
                  restoreY: parked?.y ?? -1
                })
                .catch(() => {})
              throw e
            }
          } finally {
            this.leftButtonDown = false
          }
        }
        if (cancelled) {
          floatingHud.cancelTracking()
          recordTrace(`أُلغي السحب قبل اكتماله وحُرّر زر الماوس الأيسر`)
          summary = `توقف السحب قبل اكتماله (استلم المستخدم التحكم أو أُوقف الإجراء) وحُرّر زر الماوس؛ مؤشر نظام المستخدم عند (${this.state.cursor.x}, ${this.state.cursor.y}). افحص اللقطة قبل أي سحب جديد.`
          break
        }
        floatingHud.emitTouch(execId)
        recordTrace(`سحب إلى (${target.clampedX}, ${target.clampedY})`)
        this.state.stats = { ...this.state.stats, clicks: this.state.stats.clicks + 1 }
        summary = startTarget
          ? `سُحب من (${startTarget.clampedX}, ${startTarget.clampedY}) إلى (${target.clampedX}, ${target.clampedY}) — أُعيد مؤشر نظام المستخدم إلى مكانه بعد الإفلات`
          : `سُحب من (${dragStartLogical?.x ?? target.clampedX}, ${dragStartLogical?.y ?? target.clampedY}) إلى (${target.clampedX}, ${target.clampedY}) — أُعيد مؤشر نظام المستخدم إلى مكانه بعد الإفلات`
        break
      }

      case 'type': {
        const txt = String(input.text ?? '')
        if (!txt) throw new Error('أمر type يتطلب حقل text غير فارغ.')
        windowNote += await this.dialogNotice()
        if (target) {
          let focused = false
          if (input.target) focused = await this.focusUiTarget(String(input.target))
          if (focused) {
            windowNote += ' [🔒 تركيز مباشر على الحقل — دون تحريك مؤشر النظام]'
            recordTrace('توجّه إلى الحقل بتركيز مباشر قبل الكتابة', null, 'pointer', { usesSystemCursor: false, method: 'none' })
          } else {
            recordTrace(`توجه إلى الحقل قبل الكتابة`, null, 'pointer', { usesSystemCursor: true, method: 'physical' })
            const res = await win32Worker.call<{ hit?: Win32HitResult | null }>('click', {
              button: 'left',
              x: target.physX,
              y: target.physY,
              count: 1,
              moveMs: 0
            })
            lastHit = res?.hit ?? null
            syncCursorFrom(res)
            floatingHud.emitTouch(execId)
            this.state.stats = { ...this.state.stats, clicks: this.state.stats.clicks + 1 }
            await sleep(35, signal)
            if (input.target) {
              const focusedAfterClick = await this.focusUiTarget(String(input.target))
              if (focusedAfterClick) windowNote += ' [🔒 تركيز مباشر على الحقل بعد النقر]'
            }
          }
          this.setPose(ROBOT_ACTION_POSE[kind] ?? 'keyboard', kind, { hasTarget: false })
        }
        this.assertControl(actionEpoch, signal)
        await this.assertForegroundStable()
        await win32Worker.call(
          'type',
          { text: txt, delayMs: 0, clear: !!input.clear },
          Math.max(12000, txt.length * 25 + 6000)
        )
        if (input.submit) {
          await sleep(25, signal)
          await win32Worker.call('key', { key: 'Return', holdMs: 25 })
        }
        this.state.stats = { ...this.state.stats, chars: this.state.stats.chars + txt.length }
        recordTrace(`كتابة: «${txt.slice(0, 40)}»`, lastHit)
        summary = `كُتب النص «${txt.slice(0, 60)}»${targetMatchedInfo}${windowNote}${input.clear ? ' (بعد مسح الحقل)' : ''}${input.submit ? ' + Enter' : ''}`
        break
      }

      case 'key':
      case 'hold_key': {
        const k = String(input.key ?? input.text ?? '').trim()
        if (!k) throw new Error('أمر key يتطلب اسم المفتاح في حقل key أو text (مثال: "Return" أو "ctrl+l").')
        const holdMs =
          kind === 'hold_key'
            ? Math.min(5000, Math.max(80, Number(input.duration || 0.5) * (Number(input.duration) < 20 ? 1000 : 1)))
            : 25
        windowNote += await this.dialogNotice()
        this.assertControl(actionEpoch, signal)
        await this.assertForegroundStable()
        await win32Worker.call('key', { key: k, holdMs })
        if (input.key && input.text && String(input.text).trim() && input.text !== input.key) {
          const txt = String(input.text)
          await sleep(40, signal)
          this.assertControl(actionEpoch, signal)
          await this.assertForegroundStable()
          await win32Worker.call('type', { text: txt, delayMs: 0, clear: !!input.clear }, Math.max(12000, txt.length * 25 + 6000))
          if (input.submit) {
            await sleep(25, signal)
            await win32Worker.call('key', { key: 'Return', holdMs: 25 })
          }
          this.state.stats = { ...this.state.stats, chars: this.state.stats.chars + txt.length }
          recordTrace(`مفتاح ${k} + كتابة «${txt.slice(0, 35)}»`)
          summary = `ضُغط «${k}» ثم كُتب «${txt.slice(0, 50)}»${windowNote}${input.submit ? ' + Enter' : ''}`
        } else {
          if (input.submit && k.toLowerCase() !== 'return' && k.toLowerCase() !== 'enter') {
            await sleep(25, signal)
            await win32Worker.call('key', { key: 'Return', holdMs: 25 })
          }
          recordTrace(`مفتاح: ${k}`)
          summary = `ضُغط المفتاح «${k}»${windowNote}${input.submit ? ' + Enter' : ''}`
        }
        break
      }

      case 'scroll': {
        const dir = input.direction ?? 'down'
        const amt = Math.max(1, Math.min(60, Number(input.amount) || 3))
        const px = target ? target.physX : -1
        const py = target ? target.physY : -1
        await win32Worker.call('scroll', { direction: dir, amount: amt, x: px, y: py, moveMs: 0 })
        if (target) floatingHud.emitTouch(execId)
        recordTrace(`تمرير ${dir} (${amt})`)
        summary = `مُرّر بالاتجاه ${dir} بمقدار ${amt}`
        break
      }

      case 'wait': {
        const rawDur = Number(input.duration ?? 1)
        const waitMs = Math.min(60000, Math.max(100, rawDur <= 60 ? rawDur * 1000 : rawDur))
        recordTrace(`انتظار ${Math.round(waitMs / 100) / 10} ثانية`)
        await sleep(waitMs, signal)
        summary = `انتظر ${Math.round(waitMs / 100) / 10} ثانية`
        break
      }

      default:
        throw new Error(
          `نوع العملية غير معروف: "${kind}". القيم المدعومة: screenshot, inspect_ui, zoom, invoke_element, set_value, wait_for, left_click, double_click, triple_click, right_click, middle_click, repeat_click, move_sequence, click_sequence, mouse_move, left_click_drag, drag, left_mouse_down, left_mouse_up, type, key, hold_key, scroll, wait, cursor_position, batch, clipboard_read, clipboard_write.`
        )
    }

    execMs = Math.max(0, Date.now() - actionStartMs - findMs)
    const settleMs = capture && !input.fast ? (kind === 'type' || kind === 'key' ? 75 : 60) : 0
    await sleep(settleMs, signal)
    const shotStartMs = Date.now()
    const shot = reuseLastShot && this.lastShot ? this.lastShot : await this.shotAfterAction(capture)
    const shotMs = Date.now() - shotStartMs
    const totalMs = Date.now() - actionStartMs

    const delta = capture ? compareFingerprints(beforeFp, this.frameFp) : { changed: true, mad: 0, changedCells: 0 }
    const cycle = this.cycleGuard.observe(kind, delta.changed, { x: target?.clampedX, y: target?.clampedY, sig })

    const lastTrace = this.state.lastAction
    if (lastTrace) {
      lastTrace.changedScreen = capture ? delta.changed : undefined
      lastTrace.ms = totalMs
      lastTrace.timings = { findMs, execMs, settleMs, shotMs, totalMs }
      if (capture && lastTrace.method === 'physical' && POINTER_ACTIONS.has(kind)) lastTrace.verified = delta.changed
    }
    const stuckEligible = POINTER_ACTIONS.has(kind) ? 1 : 3
    const stuck: ComputerStuckState | null =
      !delta.changed && cycle.unchangedRepeats >= stuckEligible
        ? {
            kind,
            x: target?.clampedX,
            y: target?.clampedY,
            repeats: cycle.unchangedRepeats,
            since: this.state.stuck?.since ?? Date.now()
          }
        : null
    this.state = {
      ...this.state,
      lastActions: lastTrace ? [lastTrace, ...this.state.lastActions].slice(0, 6) : this.state.lastActions,
      stuck
    }
    this.broadcast()

    const hitNote =
      lastHit && (lastHit.name || lastHit.role)
        ? ` | النافذة تحت المؤشر: [${lastHit.role}${lastHit.name ? ` «${lastHit.name.slice(0, 45)}»` : ''}]`
        : ''
    const changeNote = delta.changed ? '' : ' | بلا تغيير مرئي على الشاشة'
    const hint = cycle.hint ? `\n${cycle.hint}` : ''
    return {
      summary:
        `${summary}${hitNote}${changeNote} | مؤشر النظام: (${shot.cursorX}, ${shot.cursorY}) | يد الروبوت: (${shot.handX}, ${shot.handY}) | ` +
        `النافذة النشطة: «${shot.activeTitle || 'سطح المكتب'}»${this.state.activeWindowProcess ? ` (${this.state.activeWindowProcess})` : ''} | ⏱ إيجاد=${findMs}ms تنفيذ=${execMs}ms انتظار=${settleMs}ms لقطة=${shotMs}ms إجمالي=${totalMs}ms${hint}`,
      shot
    }
  }

  async listWindows(): Promise<Win32WindowInfo[]> {
    const res = await win32Worker.call<{ windows: Win32WindowInfo[] }>('windows')
    return Array.isArray(res.windows) ? res.windows : []
  }

  async focusWindow(query: string, maximize = false, minimizeStudioFirst = true): Promise<Win32FocusResult> {
    if (minimizeStudioFirst) this.minimizeStudio()
    const res = await win32Worker.call<{
      ok: boolean
      found: boolean
      focused: boolean
      activeTitle: string
      activeProc: string
    }>('focusWindow', { query, maximize })
    const result: Win32FocusResult = {
      ok: !!res.focused,
      found: !!res.found,
      focused: !!res.focused,
      activeTitle: String(res.activeTitle || ''),
      activeProc: String(res.activeProc || '')
    }
    this.state.activeWindowTitle = result.activeTitle
    this.state.activeWindowProcess = result.activeProc
    if (result.ok) {
      if (!windowMatchesQuery(this.state.activeWindowTitle, this.state.activeWindowProcess, query)) {
        this.broadcast()
        return {
          ok: false,
          found: true,
          focused: false,
          activeTitle: this.state.activeWindowTitle,
          activeProc: this.state.activeWindowProcess
        }
      }
    }
    this.broadcast()
    return result
  }

  async ensureWindowFocus(query: string, maximize = false, attempts = 3, gapMs = 450): Promise<Win32FocusResult> {
    let last: Win32FocusResult = { ok: false, found: false, focused: false, activeTitle: '', activeProc: '' }
    for (let i = 0; i < Math.max(1, attempts); i++) {
      last = await this.focusWindow(query, maximize, false)
      if (last.ok) return last
      if (i + 1 < Math.max(1, attempts)) await sleep(gapMs)
    }
    return last
  }

  appQueryHint(appName: string): string {
    return appQueryHint(appName)
  }

  async launchApplication(
    appNameOrPath: string,
    args: string[] = [],
    minimizeStudioFirst = true
  ): Promise<{ ok: boolean; message: string }> {
    return launchApplication(appNameOrPath, args, minimizeStudioFirst, () => this.minimizeStudio())
  }

  snapshot(): ComputerState {
    return { ...this.state, ownerSessionId: this.ownerSessionId }
  }

  broadcast() {
    const now = Date.now()
    if (now - this.lastBroadcastAt >= 16) {
      this.lastBroadcastAt = now
      this.broadcastNow()
      return
    }
    if (!this.broadcastTimer) {
      this.broadcastTimer = setTimeout(() => {
        this.broadcastTimer = null
        this.lastBroadcastAt = Date.now()
        this.broadcastNow()
      }, Math.max(1, 16 - (now - this.lastBroadcastAt)))
    }
  }

  private broadcastNow() {
    const state = this.snapshot()
    send('computer:state', state)
    const studio = getWindow()
    const studioInForeground = !studio || studio.isDestroyed() || (studio.isFocused() && !studio.isMinimized())
    const agentActive =
      this.ownerSessionId !== null ||
      this.state.status === 'thinking' ||
      this.state.status === 'acting' ||
      this.state.status === 'waiting'
    floatingHud.update(state, studioInForeground, agentActive)
  }

  shutdown() {
    this.stopTicker()
    if (this.broadcastTimer) clearTimeout(this.broadcastTimer)
    this.broadcastTimer = null
    this.releasePauseWaiters()
    floatingHud.destroy()
    void this.releaseHeldButtons().finally(() => {
      win32Worker.destroy()
      uiWorker.destroy()
    })
  }
}

export const desktopController = new DesktopController()
