import { BrowserWindow, screen } from 'electron'
import { release } from 'node:os'
import { join } from 'path'
import type { ComputerControlAction, ComputerState, HudPayload, Lang } from '@shared/types'
import { log } from '../logger'
import { hudShouldShow } from './hudRules'

const PET_WIDTH = 108
const PET_HEIGHT = 112
const SPEECH_WIDTH = 268
const SPEECH_HEIGHT = 186
const MENU_WIDTH = 224
const MENU_HEIGHT = 220
const EDGE_GAP = 12
const WINDOWS_CAPTURE_EXCLUSION_BUILD = 19041

class FloatingHudManager {
  private win: BrowserWindow | null = null
  private ready = false
  private shouldShow = false
  private expanded = false
  private speech = false
  private lastState: ComputerState | null = null
  private lang: Lang = 'ar'
  private onCommand: ((action: ComputerControlAction) => void) | null = null

  setCommandHandler(fn: (action: ComputerControlAction) => void) {
    this.onCommand = fn
  }

  command(action: ComputerControlAction) {
    this.onCommand?.(action)
  }

  setLanguage(lang: Lang) {
    if (this.lang === lang) return
    this.lang = lang
    this.push()
  }

  owns(webContents: Electron.WebContents): boolean {
    return this.win?.webContents === webContents
  }

  private bounds(previous?: Electron.Rectangle): Electron.Rectangle {
    const work = screen.getPrimaryDisplay().workArea
    const width = Math.min(this.expanded ? MENU_WIDTH : this.speech ? SPEECH_WIDTH : PET_WIDTH, work.width)
    const height = Math.min(this.expanded ? MENU_HEIGHT : this.speech ? SPEECH_HEIGHT : PET_HEIGHT, work.height)
    const right = work.x + work.width
    const bottom = work.y + work.height
    const anchorX = previous ? previous.x + previous.width : right - EDGE_GAP
    const anchorY = previous ? previous.y + previous.height : bottom - EDGE_GAP
    return {
      x: Math.max(work.x, Math.min(right, anchorX) - width),
      y: Math.max(work.y, Math.min(bottom, anchorY) - height),
      width,
      height
    }
  }

  private ensureWindow(): BrowserWindow {
    if (this.win) return this.win

    const win = new BrowserWindow({
      ...this.bounds(),
      frame: false,
      transparent: true,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      focusable: false,
      show: false,
      hasShadow: false,
      backgroundColor: '#00000000',
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false
      }
    })
    this.win = win

    win.setAlwaysOnTop(true, 'screen-saver')
    if (process.platform === 'win32' && Number(release().split('.')[2]) >= WINDOWS_CAPTURE_EXCLUSION_BUILD) {
      win.setContentProtection(true)
    }

    const fitToScreen = () => win.setBounds(this.bounds(win.getBounds()))
    screen.on('display-metrics-changed', fitToScreen)
    screen.on('display-removed', fitToScreen)
    screen.on('display-added', fitToScreen)
    win.on('closed', () => {
      screen.off('display-metrics-changed', fitToScreen)
      screen.off('display-removed', fitToScreen)
      screen.off('display-added', fitToScreen)
      this.win = null
      this.ready = false
      this.expanded = false
      this.speech = false
    })
    win.setIgnoreMouseEvents(true, { forward: true })
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (event) => event.preventDefault())
    win.webContents.on('did-finish-load', () => {
      this.ready = true
      this.syncVisibility()
    })

    const dev = process.env['ELECTRON_RENDERER_URL']
    const load = dev ? win.loadURL(new URL('/hud.html', dev).href) : win.loadFile(join(__dirname, '../renderer/hud.html'))
    void load.catch((error) => {
      if (win.isDestroyed()) return
      log.warn('تعذّر تحميل روبوت سطح المكتب', String(error))
      win.hide()
      this.ready = false
    })
    return win
  }

  update(state: ComputerState, studioInForeground: boolean) {
    this.lastState = state
    this.shouldShow = hudShouldShow(studioInForeground)
    if (this.shouldShow) this.ensureWindow()
    this.syncVisibility()
  }

  private syncVisibility() {
    const win = this.win
    if (!win || !this.ready) return
    if (this.shouldShow) {
      this.push()
      if (!win.isVisible()) win.showInactive()
    } else if (win.isVisible()) {
      win.hide()
      this.setExpanded(false)
    }
  }

  setExpanded(expanded: boolean) {
    const win = this.win
    if (!win || typeof expanded !== 'boolean' || this.expanded === expanded) return
    const previous = win.getBounds()
    this.expanded = expanded
    win.setBounds(this.bounds(previous))
    this.push()
  }

  setSpeech(speech: boolean) {
    const win = this.win
    if (!win || typeof speech !== 'boolean' || this.speech === speech) return
    const previous = win.getBounds()
    this.speech = speech
    win.setBounds(this.bounds(previous))
  }

  setInteractive(interactive: boolean) {
    const win = this.win
    if (!win || typeof interactive !== 'boolean') return
    win.setIgnoreMouseEvents(!interactive, { forward: true })
  }

  destroy() {
    this.win?.destroy()
  }

  payload(): HudPayload | null {
    if (!this.lastState) return null
    const { status, thought, stuck } = this.lastState
    return { status, thought, stuck: !!stuck, lang: this.lang, expanded: this.expanded }
  }

  private push() {
    const payload = this.payload()
    if (this.ready && payload) this.win?.webContents.send('computer:hud', payload)
  }
}

export const floatingHud = new FloatingHudManager()
