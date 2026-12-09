import { handleAccountLink } from './account'
import { BrowserWindow, app, dialog } from 'electron'
import { autoUpdater } from 'electron-updater'
import { join } from 'path'
import { flushAll, getWindow, send, setActivitySink, setWindow } from './bus'
import { ensureFingerprint } from './env/fingerprint'
import { registerIpc } from './ipc'
import { initLogger, log } from './logger'
import { preview } from './preview/index'
import { desktopController } from './desktop/controller'
import { floatingHud } from './desktop/floatingHud'
import { flushPreviewCookies } from './preview/logins'
import { initIntegrations, shutdownIntegrations } from './integrations/hub'
import { flushOnQuit } from './store/db'
import { scheduleAccountChatPull } from './accountSync'
import { ensureMadarProvider, getSettings, syncOpencodeCatalog, refreshProviderCatalogs, warmSecrets } from './store/providers'
import { allLive } from './agent/session'
import { processes } from './tools/processes'
import { ensureRoot } from './workspace/projects'
import { openExternalUrl } from './util/openExternal'

app.commandLine.appendSwitch('force-ui-direction', 'ltr')

const RTL_LOCALE = /^(ar|he|fa|ur|yi|dv|ps|sd|ug|ckb)\b/i

const singleInstance = app.requestSingleInstanceLock()
if (!singleInstance) app.quit()

const startupAt = performance.now()
let winRef: BrowserWindow | null = null
let runtimeInitialized = false

const ZOOM_STEP = 0.5
const ZOOM_MIN = -3
const ZOOM_MAX = 4

function zoomIntent(input: Electron.Input): number | null {
  if (input.type !== 'keyDown' || input.alt || (!input.control && !input.meta)) return null
  if (input.key === '=' || input.key === '+') return 1
  if (input.key === '-') return -1
  if (input.key === '0') return 0
  return null
}

function applyZoom(intent: number) {
  const win = winRef
  if (!win || win.isDestroyed() || win.webContents.isDestroyed()) return
  const level = intent === 0 ? 0 : win.webContents.getZoomLevel() + intent * ZOOM_STEP
  win.webContents.setZoomLevel(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, level)))
}

function checkForUpdates() {
  if (!app.isPackaged) return
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('update-downloaded', (info) => log.info(`تحديث جاهز للتثبيت عند الخروج: ${info.version}`))
  autoUpdater.on('error', (e) => log.warn('تعذّر فحص التحديثات', String(e)))
  void autoUpdater.checkForUpdatesAndNotify().catch((e) => log.warn('تعذّر فحص التحديثات', String(e)))
}

function initializeRuntime() {
  checkForUpdates()
  scheduleAccountChatPull()
  try { ensureRoot() } catch (e) { log.error('تعذّر إنشاء مساحة العمل', String(e)) }
  try { if (ensureMadarProvider()) send('providers:changed', null) } catch (e) { log.warn('تعذّر إضافة نموذج مدار الافتراضي', String(e)) }
  try { syncOpencodeCatalog() } catch (e) { log.warn('تعذّر تحديث كتالوج OpenCode Go', String(e)) }
  try { warmSecrets() } catch (e) { log.warn('تعذّر تهيئة المفاتيح', String(e)) }
  try { initIntegrations() } catch (e) { log.warn('تعذّر استعادة التكاملات', String(e)) }
  void refreshProviderCatalogs()
    .then((changed) => { if (changed) send('providers:changed', null) })
    .catch((e) => log.warn('تعذّر تحديث كتالوجات المزوّدين', String(e)))
  void ensureFingerprint().catch((e) => log.warn('فشل فحص البيئة', String(e)))
}

function watchZoomShortcuts(win: BrowserWindow) {
  win.webContents.on('before-input-event', (event, input) => {
    const intent = zoomIntent(input)
    if (intent === null) return
    event.preventDefault()
    applyZoom(intent)
  })
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1040,
    minHeight: 640,
    backgroundColor: '#1d1d1d',
    title: 'NT Studio',
    icon: join(app.getAppPath(), 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    show: false,
    frame: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  setWindow(win)
  winRef = win
  preview.attach(win)
  watchZoomShortcuts(win)
  win.once('ready-to-show', () => {
    win.show()
    log.info(`startup: main window visible in ${Math.round(performance.now() - startupAt)}ms`)
    if (runtimeInitialized) return
    runtimeInitialized = true
    setTimeout(initializeRuntime, 250)
  })
  const broadcastMax = (v: boolean) => send('window:state', { maximized: v })
  win.on('maximize', () => broadcastMax(true))
  win.on('unmaximize', () => broadcastMax(false))
  const syncDesktopHud = () => desktopController.broadcast()
  win.on('focus', syncDesktopHud)
  win.on('blur', syncDesktopHud)
  win.on('minimize', syncDesktopHud)
  win.on('restore', syncDesktopHud)
  win.webContents.setWindowOpenHandler(({ url }) => {
    void openExternalUrl(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    const devUrl = process.env['ELECTRON_RENDERER_URL']
    const allowed = devUrl ? url.startsWith(devUrl) : url === win.webContents.getURL()
    if (!allowed) e.preventDefault()
  })
  win.on('closed', () => {
    if (getWindow() === win) setWindow(null)
    preview.detach()
    if (winRef === win) winRef = null
    floatingHud.destroy()
  })
  if (process.env['ELECTRON_RENDERER_URL']) void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

app.whenReady().then(() => {
  if (!singleInstance) return
  initLogger(app.getPath('userData'), app.isPackaged)
  if (RTL_LOCALE.test(app.getLocale())) {
    log.info(`لغة النظام RTL (${app.getLocale()}): فُرض اتجاه الواجهة LTR لمنع عكس موضع المعاينة`)
  }
  try {
    registerIpc()
  } catch (e) {
    log.error('تعذّر تهيئة التطبيق (قاعدة البيانات)', String(e))
    dialog.showErrorBox('تعذّر فتح قاعدة البيانات', `${String(e)}\n\nراجع ملفات السجل في مجلد بيانات التطبيق ثم أعد المحاولة.`)
    app.quit()
    return
  }
  try { floatingHud.setLanguage(getSettings().language) } catch (e) { log.warn('تعذّر قراءة لغة الواجهة', String(e)) }
  setActivitySink((event) => floatingHud.onAgentEvent(event))
  if (app.isPackaged) app.setAsDefaultProtocolClient('nt-studio')
  else app.setAsDefaultProtocolClient('nt-studio', process.execPath, [app.getAppPath()])
  createWindow()
  const initialLink = process.argv.find((arg) => arg.startsWith('nt-studio://'))
  if (initialLink) void handleAccountLink(initialLink)
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('second-instance', (_event, argv) => {
  const link = argv.find((arg) => arg.startsWith('nt-studio://'))
  if (link) void app.whenReady().then(() => handleAccountLink(link))
  const w = winRef
  if (w && !w.isDestroyed()) {
    if (w.isMinimized()) w.restore()
    w.focus()
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

let quitFlushed = false
app.on('before-quit', (e) => {
  flushAll()
  for (const s of allLive()) s.save()
  processes.killAll()
  desktopController.shutdown()
  shutdownIntegrations()
  flushOnQuit()
  if (quitFlushed) return
  e.preventDefault()
  quitFlushed = true
  void (async () => {
    await Promise.allSettled([flushPreviewCookies().catch(() => {})])
    app.quit()
  })()
})

let crashCount = 0
let crashWindowStart = 0
process.on('uncaughtException', (e) => {
  const now = Date.now()
  if (now - crashWindowStart > 10_000) { crashWindowStart = now; crashCount = 0 }
  if (++crashCount > 20) {
    try { app.exit(1) } catch { process.exit(1) }
    return
  }
  try { log.error('uncaughtException', String(e?.stack ?? e)) } catch {}
})
process.on('unhandledRejection', (e) => log.error('unhandledRejection', String((e as Error)?.stack ?? e)))
