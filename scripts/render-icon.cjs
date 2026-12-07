const { app, BrowserWindow } = require('electron')
const path = require('node:path')
const fs = require('node:fs')

app.disableHardwareAcceleration()

app.whenReady().then(async () => {
  const svg = 'file:///' + path.resolve('build/icon.svg').replace(/\\/g, '/')
  const win = new BrowserWindow({
    width: 1024,
    height: 1024,
    show: false,
    frame: false,
    transparent: true,
    webPreferences: { offscreen: true }
  })
  await win.loadURL(svg)
  win.setContentSize(1024, 1024)
  await new Promise((r) => setTimeout(r, 800))
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: 1024, height: 1024 })
  fs.writeFileSync(path.resolve('build/icon-1024.png'), img.toPNG())
  console.log('rendered', img.getSize())
  app.quit()
})
