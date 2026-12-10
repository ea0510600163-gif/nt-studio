import { BrowserWindow, screen, systemPreferences } from 'electron'
import { release } from 'node:os'
import { join } from 'path'
import type { AgentEvent, ComputerControlAction, ComputerState, HudMotion, HudPayload, Lang } from '@shared/types'
import { log } from '../logger'
import { HudConversation } from './hudConversation'
import { clamp, entryPoint, hudLayout, hudShouldShow, hudTipOffset, hudTrackingPose, resolveContact, PET_HEIGHT, PET_WIDTH, type HudPoint } from './hudRules'

const WINDOWS_CAPTURE_EXCLUSION_BUILD = 19041
const ENTRY_MS = 1450
const TICK_MS = 16

class FloatingHudManager {
  private win: BrowserWindow | null = null
  private ready = false
  private foreground = true
  private visible = false
  private hiddenTimer: ReturnType<typeof setTimeout> | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private entryAt = 0
  private animKind: 'track' | 'entry' | null = null
  private animFrom: HudPoint = { x: 0, y: 0 }
  private animTo: HudPoint = { x: 0, y: 0 }
  private animStart = 0
  private animDur = 0
  private animPath: HudPoint[] | null = null
  private animSegDurs: number[] = []
  private trackGen = 0
  private hover = false
  private expanded = false
  private readable = false
  private drag: HudPoint | null = null
  private home: HudPoint | null = null
  private position: HudPoint | null = null
  private work: Electron.Rectangle | null = null
  private frame: Electron.Rectangle | null = null
  private motion: HudMotion = { centerX: PET_WIDTH / 2, panelBelow: false, lean: 0, speed: 0, look: { x: 0, y: 0 }, face: 1 }
  private contactFlipped = false
  private pendingTouch: { gen: number; id: string; verified?: boolean } | null = null
  private panelHeight = 0
  private state: ComputerState | null = null
  private chat = new HudConversation()
  private lang: Lang = 'ar'
  private handler?: (action: ComputerControlAction) => void
  private previous = ''

  setCommandHandler(handler: (action: ComputerControlAction) => void) { this.handler = handler }
  command(action: ComputerControlAction) { this.handler?.(action) }
  owns(contents: Electron.WebContents) { return this.win?.webContents === contents }
  isCurrentAsk(id: string) { return !!id && this.chat.ask?.[0] === id }

  setLanguage(lang: Lang) {
    this.lang = lang
    this.push()
  }

  clearConversation() {
    this.chat.clear()
    if (this.readable) {
      this.readable = false
      this.win?.setFocusable(false)
    }
    this.applyHitTest()
    this.push()
  }

  dropSession(id: string) {
    if (id && this.chat.sessionId === id) this.clearConversation()
  }

  selectSession(id: string) {
    if (!id || this.state?.ownerSessionId || this.chat.ask || this.chat.isRunning) return
    this.chat.select(id)
    if (this.readable) {
      this.readable = false
      this.win?.setFocusable(false)
    }
    this.applyHitTest()
    this.push()
  }

  onAgentEvent(event: AgentEvent) {
    if (!this.chat.apply(event, this.state?.ownerSessionId)) return
    const readable = !!this.chat.ask
    if (this.readable !== readable) {
      this.readable = readable
      this.win?.setFocusable(readable)
      this.applyHitTest()
    }
    this.push()
  }

  private destination(): HudPoint {
    const work = this.work!
    return this.home ?? { x: work.x + work.width - PET_WIDTH / 2 - 12, y: work.y + work.height - PET_HEIGHT / 2 - 12 }
  }

  private hasEntered = false

  private ensureWindow() {
    if (this.win && !this.win.isDestroyed()) return
    this.win = null
    this.work = screen.getPrimaryDisplay().workArea
    this.position = this.destination()
    const win = new BrowserWindow({
      ...hudLayout(this.work, this.position, 0).bounds,
      frame: false, transparent: true, resizable: false, minimizable: false, maximizable: false,
      fullscreenable: false, skipTaskbar: true, focusable: this.readable, show: false, hasShadow: false,
      backgroundColor: '#00000000',
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'), sandbox: true, contextIsolation: true,
        nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required'
      }
    })
    this.win = win
    win.setAlwaysOnTop(true, 'screen-saver')
    if (process.platform === 'win32' && Number(release().split('.')[2]) >= WINDOWS_CAPTURE_EXCLUSION_BUILD) win.setContentProtection(true)
    win.setIgnoreMouseEvents(true, { forward: true })
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (event) => event.preventDefault())
    const fit = () => {
      this.work = screen.getPrimaryDisplay().workArea
      this.place(this.position ?? this.destination())
    }
    screen.on('display-metrics-changed', fit)
    screen.on('display-removed', fit)
    screen.on('display-added', fit)
    win.on('closed', () => {
      screen.off('display-metrics-changed', fit)
      screen.off('display-removed', fit)
      screen.off('display-added', fit)
      this.win = null
      this.ready = false
      this.frame = null
      this.hover = false
      this.drag = null
      this.panelHeight = 0
      this.expanded = false
      this.hasEntered = false
      this.previous = ''
      this.stopMotion()
    })
    win.webContents.on('render-process-gone', () => {
      this.drag = null
      this.ready = false
      this.stopMotion()
      this.applyHitTest()
    })
    win.webContents.on('did-finish-load', () => {
      this.ready = true
      this.syncVisibility()
    })
    const dev = process.env['ELECTRON_RENDERER_URL']
    const load = dev ? win.loadURL(new URL('/hud.html', dev).href) : win.loadFile(join(__dirname, '../renderer/hud.html'))
    void load.catch((error) => {
      log.warn('تعذّر تحميل روبوت سطح المكتب', String(error))
      if (!win.isDestroyed()) win.destroy()
    })
  }

  update(state: ComputerState, studioInForeground: boolean, agentActive = false) {
    if (state.ownerSessionId && state.ownerSessionId !== this.chat.sessionId) {
      this.chat.select(state.ownerSessionId)
      this.readable = false
      this.win?.setFocusable(false)
      this.applyHitTest()
    }
    const leavingStudio = this.foreground && !studioInForeground
    this.foreground = studioInForeground
    this.state = state
    this.visible = hudShouldShow(studioInForeground, agentActive)
    if (this.visible) this.ensureWindow()
    if (leavingStudio && this.win?.isVisible() && this.animKind !== 'track' && !this.expanded && !this.readable && !this.drag) this.beginEntry()
    this.syncVisibility()
  }

  private syncVisibility() {
    const win = this.win
    if (!win || !this.ready) return
    if (!this.visible || this.hiddenTimer) {
      if (win.isVisible()) win.hide()
      this.stopMotion()
      this.drag = null
      this.expanded = false
      this.hover = false
      win.setIgnoreMouseEvents(true, { forward: true })
      this.previous = ''
      return
    }
    if (!win.isVisible()) {
      this.beginEntry()
      win.showInactive()
    }
    this.push()
  }

  private beginEntry() {
    if (this.entryAt || this.animKind === 'track') {
      this.startMotion()
      return
    }
    if (this.hasEntered) {
      if (this.work) this.place(this.destination(), this.position)
      return
    }
    this.hasEntered = true
    this.entryAt = systemPreferences.getAnimationSettings().prefersReducedMotion ? 0 : performance.now()
    this.tick()
    if (this.entryAt) this.startMotion()
  }

  private tipPoint(physX: number, physY: number, physW: number, physH: number): HudPoint {
    const bounds = screen.getPrimaryDisplay().bounds
    return {
      x: bounds.x + (clamp(physX, 0, physW) / physW) * bounds.width,
      y: bounds.y + (clamp(physY, 0, physH) / physH) * bounds.height
    }
  }

  private resolveTip(physX: number, physY: number, physW: number, physH: number, pose: string, kind: string, from: HudPoint) {
    return resolveContact(this.tipPoint(physX, physY, physW, physH), from, hudTrackingPose(kind, pose), this.work ?? undefined)
  }

  trackToPhysical(physX: number, physY: number, physW: number, physH: number, durMs: number, pose: string, kind: string, touchId?: string, touchVerified?: boolean) {
    if (!this.work || ![physX, physY, physW, physH].every(Number.isFinite) || physW <= 0 || physH <= 0) return
    if (this.expanded || this.readable || this.drag) {
      if (touchId) this.emitTouch(touchId, touchVerified)
      return
    }
    const from = this.position ?? this.destination()
    this.trackGen++
    this.entryAt = 0
    this.animKind = 'track'
    this.animPath = null
    this.animFrom = from
    const resolved = this.resolveTip(physX, physY, physW, physH, pose, kind, from)
    this.contactFlipped = resolved.flipped
    this.motion = { ...this.motion, face: resolved.flipped ? -1 : 1 }
    this.pendingTouch = touchId ? { gen: this.trackGen, id: touchId, verified: touchVerified } : null
    this.animTo = resolved.center
    this.animStart = performance.now()
    this.animDur = systemPreferences.getAnimationSettings().prefersReducedMotion
      ? 1
      : Math.max(80, Math.min(1500, durMs || 200))
    this.applyHitTest()
    this.startMotion()
    this.tick()
  }

  trackPathToPhysical(
    points: { x: number; y: number }[],
    dursMs: number[],
    physW: number,
    physH: number,
    pose: string,
    kind: string,
    touchId?: string,
    touchVerified?: boolean
  ) {
    if (!this.work || points.length < 1 || physW <= 0 || physH <= 0) return
    if (!points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)) || !dursMs.every((d) => Number.isFinite(d))) return
    if (this.expanded || this.readable || this.drag) {
      if (touchId) this.emitTouch(touchId, touchVerified)
      return
    }
    const from = this.position ?? this.destination()
    this.trackGen++
    this.entryAt = 0
    this.animKind = 'track'
    const reduced = systemPreferences.getAnimationSettings().prefersReducedMotion
    const last = points[points.length - 1]
    const resolved = this.resolveTip(last.x, last.y, physW, physH, pose, kind, from)
    this.contactFlipped = resolved.flipped
    this.motion = { ...this.motion, face: resolved.flipped ? -1 : 1 }
    this.pendingTouch = touchId ? { gen: this.trackGen, id: touchId, verified: touchVerified } : null
    const trackPose = hudTrackingPose(kind, pose)
    const centers = points.map((p) => {
      const tip = this.tipPoint(p.x, p.y, physW, physH)
      const off = hudTipOffset(trackPose, resolved.flipped)
      return { x: tip.x - off.x, y: tip.y - off.y }
    })
    this.animPath = [from, ...centers]
    this.animSegDurs = dursMs.map((d) => (reduced ? 1 : Math.max(60, Math.min(1500, d || 200))))
    while (this.animSegDurs.length < centers.length) this.animSegDurs.push(200)
    this.animFrom = from
    this.animTo = centers[centers.length - 1]
    this.animStart = performance.now()
    this.animDur = this.animSegDurs.reduce((a, b) => a + b, 0)
    this.applyHitTest()
    this.startMotion()
    this.tick()
  }

  cancelTracking() {
    this.trackGen++
    this.animKind = null
    this.animPath = null
    this.pendingTouch = null
    this.contactFlipped = false
    this.motion = { ...this.motion, face: 1 }
    this.entryAt = 0
    this.applyHitTest()
    this.stopMotion()
  }

  emitTouch(execId: string, verified?: boolean) {
    if (!execId || !this.win || this.win.isDestroyed() || !this.ready || !this.visible) return
    this.win.webContents.send('computer:hudMotion', { ...this.motion, touchId: execId, touchVerified: verified })
  }

  private startMotion() {
    if (!this.timer && this.ready && this.visible && !this.hiddenTimer) {
      this.timer = setInterval(() => this.tick(), TICK_MS)
    }
  }

  private stopMotion() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.entryAt = 0
    this.animKind = null
    this.applyHitTest()
  }

  private tick() {
    if (!this.work || this.drag || this.expanded || this.readable) {
      this.stopMotion()
      return
    }
    const previous = this.position
    if (this.animKind === 'track' && this.animDur > 0) {
      const gen = this.trackGen
      const elapsed = performance.now() - this.animStart
      let point = this.animTo
      let done = elapsed >= this.animDur
      if (this.animPath && this.animPath.length > 1) {
        let rest = elapsed
        point = this.animPath[this.animPath.length - 1]
        for (let i = 0; i < this.animSegDurs.length; i++) {
          const segDur = this.animSegDurs[i]
          const a = this.animPath[i]
          const b = this.animPath[i + 1]
          if (!a || !b) break
          const local = clamp(rest / Math.max(1, segDur), 0, 1)
          const e = local * local * local * (local * (local * 6 - 15) + 10)
          point = { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e }
          if (rest < segDur) break
          rest -= segDur
        }
      } else {
        const t = clamp(elapsed / this.animDur, 0, 1)
        const e = t * t * t * (t * (t * 6 - 15) + 10)
        point = {
          x: this.animFrom.x + (this.animTo.x - this.animFrom.x) * e,
          y: this.animFrom.y + (this.animTo.y - this.animFrom.y) * e
        }
      }
      this.place(point, previous, true)
      if (gen !== this.trackGen) return
      if (done) {
        const pending = this.pendingTouch
        this.pendingTouch = null
        this.hover = false
        this.animKind = null
        this.animPath = null
        this.stopMotion()
        this.applyHitTest()
        this.push()
        if (pending && pending.gen === this.trackGen) this.emitTouch(pending.id, pending.verified)
      }
      return
    }
    if (this.entryAt) {
      const progress = (performance.now() - this.entryAt) / ENTRY_MS
      const point = entryPoint(this.work, this.destination(), progress)
      if (progress >= 1) this.entryAt = 0
      this.place(point, previous)
      if (!this.entryAt) {
        this.hover = false
        this.animKind = null
        this.stopMotion()
        this.applyHitTest()
        this.push()
      }
      return
    }
    this.stopMotion()
  }

  private place(point: HudPoint, previous: HudPoint | null = null, reach = false) {
    if (!this.work || !this.win || this.win.isDestroyed()) return
    const laid = hudLayout(this.work, point, this.panelHeight, reach)
    const bounds = laid.bounds
    const centerX = laid.centerX
    const panelBelow = laid.panelBelow
    if (reach && !this.entryAt) {
      const bodyH = Math.min(PET_HEIGHT, this.work.height)
      const actualX = bounds.x + centerX
      const actualY = panelBelow ? bounds.y + bodyH / 2 : bounds.y + bounds.height - bodyH / 2
      const dx = Math.round(point.x - actualX)
      const dy = Math.round(point.y - actualY)
      if (dx !== 0 || dy !== 0) {
        bounds.x += dx
        bounds.y += dy
      }
    }
    if (this.entryAt) bounds.x += Math.round(Math.max(0, point.x - (this.work.x + this.work.width - PET_WIDTH / 2)))
    const dx = previous ? point.x - previous.x : 0
    const dy = previous ? point.y - previous.y : 0
    const next: HudMotion = {
      centerX, panelBelow, lean: Math.round(clamp(dx * 0.6, -16, 16)),
      speed: Math.min(1, Math.round(Math.hypot(dx, dy)) / 16),
      look: {
        x: Math.abs(dx) > 1 ? Math.sign(dx) : this.motion.look.x,
        y: Math.abs(dy) > 1 ? Math.sign(dy) : this.motion.look.y
      },
      face: reach && !this.entryAt ? (this.contactFlipped ? -1 : 1) : this.motion.face
    }
    this.position = point
    const old = this.frame
    if (!old || old.width !== bounds.width || old.height !== bounds.height) this.win.setBounds(bounds)
    else if (old.x !== bounds.x || old.y !== bounds.y) this.win.setPosition(bounds.x, bounds.y)
    this.frame = bounds
    if (next.centerX !== this.motion.centerX || next.panelBelow !== this.motion.panelBelow || next.lean !== this.motion.lean ||
        next.speed !== this.motion.speed || next.look.x !== this.motion.look.x || next.look.y !== this.motion.look.y ||
        next.face !== this.motion.face) {
      this.motion = next
      if (this.ready) this.win.webContents.send('computer:hudMotion', next)
    }
  }

  setPanelHeight(height: number) {
    if (!Number.isFinite(height)) return
    const next = clamp(Math.ceil(height / 8) * 8, 0, 320)
    if (next === this.panelHeight) return
    this.panelHeight = next
    if (this.position) this.place(this.position)
  }

  setExpanded(value: boolean) {
    if (typeof value !== 'boolean' || this.expanded === value) return
    this.expanded = value
    this.applyHitTest()
    if (value) this.stopMotion()
    this.push()
  }

  setInteractive(value: boolean) {
    if (typeof value !== 'boolean') return
    this.hover = value
    this.applyHitTest()
  }

  private applyHitTest() {
    if (!this.win || this.win.isDestroyed()) return
    this.win.setIgnoreMouseEvents(!this.drag && !this.expanded && !this.readable && (this.animKind === 'track' || !this.hover), { forward: true })
  }

  dragStart(x: number, y: number) {
    if (!this.work || !this.frame || !Number.isFinite(x) || !Number.isFinite(y)) return
    this.stopMotion()
    const cx = this.frame.x + this.motion.centerX
    const cy = this.frame.y + PET_HEIGHT / 2 + (this.motion.panelBelow ? 0 : this.frame.height - PET_HEIGHT)
    this.drag = { x: x - cx, y: y - cy }
    this.applyHitTest()
    this.push()
  }

  dragMove(x: number, y: number) {
    if (!this.drag || !this.work || !Number.isFinite(x) || !Number.isFinite(y)) return
    const w = this.work
    this.home = {
      x: clamp(x - this.drag.x, w.x + PET_WIDTH / 2, w.x + w.width - PET_WIDTH / 2),
      y: clamp(y - this.drag.y, w.y + PET_HEIGHT / 2, w.y + w.height - PET_HEIGHT / 2)
    }
    this.place(this.home, this.position)
  }

  dragEnd() {
    this.drag = null
    this.applyHitTest()
    if (this.position) this.place(this.position)
  }

  hideTemporarily() {
    if (this.hiddenTimer) clearTimeout(this.hiddenTimer)
    this.hiddenTimer = setTimeout(() => {
      this.hiddenTimer = null
      this.syncVisibility()
    }, 60_000)
    this.syncVisibility()
  }

  payload(): HudPayload | null {
    if (!this.state) return null
    const { status, thought, lastAction, stuck, ownerSessionId } = this.state
    const ask = this.chat.ask
    const protectedStatus = status === 'paused' || status === 'takeover'
    const desktopToolNow = !this.chat.tool || this.chat.tool === 'computer' || this.chat.tool === 'progress'
    const showAction = !!lastAction && desktopToolNow && !protectedStatus && this.chat.status === 'acting'
    return {
      status: protectedStatus ? status : ask ? 'waiting' : ownerSessionId && !this.chat.tool ? status : this.chat.status,
      thought: ownerSessionId || protectedStatus ? thought : '',
      activity: this.chat.activity, tool: this.chat.tool,
      message: ask?.[1] ?? this.chat.message, turn: this.chat.turn, askId: ask?.[0] ?? '',
      stuck: !!stuck, lang: this.lang, expanded: this.expanded, desktopActive: !!ownerSessionId,
      windowTitle: this.state.activeWindowTitle ?? '',
      action: showAction
        ? {
            kind: lastAction.kind,
            pose: lastAction.pose ?? '',
            id: lastAction.execId ?? lastAction.id,
            method: lastAction.method,
            usesSystemCursor: lastAction.usesSystemCursor,
            verified: lastAction.verified
          }
        : null,
      enter: !!this.entryAt, ...this.motion
    }
  }

  private push() {
    if (!this.ready || !this.visible || this.hiddenTimer) return
    const payload = this.payload()
    if (!payload) return
    const key = JSON.stringify(payload)
    if (key === this.previous) return
    this.previous = key
    this.win?.webContents.send('computer:hud', payload)
  }

  destroy() {
    if (this.hiddenTimer) clearTimeout(this.hiddenTimer)
    this.hiddenTimer = null
    this.stopMotion()
    this.win?.destroy()
  }
}

export const floatingHud = new FloatingHudManager()
