/**
 * Desktop shell (macOS / Windows).
 *
 * The built client is served from a tiny loopback server instead of file://,
 * so BrowserRouter works and the app has a real http://localhost origin, which
 * the API's CORS list and Neon Auth can trust.
 */
const { app, BrowserWindow, Menu, shell } = require('electron')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const PORT = 47321 // add http://localhost:47321 to the server's CLIENT_URL
const DIST = path.join(__dirname, '..', 'dist')
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
}

function serve(request, response) {
  const { pathname } = new URL(request.url, 'http://localhost')
  let file = path.join(DIST, path.normalize(decodeURIComponent(pathname)))
  // unknown paths (client-side routes) fall back to index.html
  if (!file.startsWith(DIST + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    file = path.join(DIST, 'index.html')
  }
  response.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' })
  fs.createReadStream(file).pipe(response)
}

function startServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer(serve)
    server.once('error', reject)
    server.listen(PORT, 'localhost', () => resolve(`http://localhost:${PORT}`))
  })
}

let appUrl = ''
let mainWindow = null

const REPO = 'https://github.com/JackByteBack/ai-whiteboard'

function buildMenu() {
  const isMac = process.platform === 'darwin'
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    { role: 'fileMenu' },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    {
      label: 'Go',
      submenu: [
        { label: 'Back', accelerator: 'CmdOrCtrl+[', click: () => mainWindow?.webContents.navigationHistory.goBack() },
        { label: 'Forward', accelerator: 'CmdOrCtrl+]', click: () => mainWindow?.webContents.navigationHistory.goForward() },
        { type: 'separator' },
        { label: 'Home', accelerator: 'CmdOrCtrl+Shift+H', click: () => mainWindow?.loadURL(appUrl) },
      ],
    },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        { label: 'Documentation', click: () => shell.openExternal(`${REPO}#readme`) },
        { label: 'Report an Issue', click: () => shell.openExternal(`${REPO}/issues`) },
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 720,
    minHeight: 660,
    autoHideMenuBar: false,
    backgroundColor: '#ffffff',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  })

  const openOutside = (url) => {
    if (/^https?:/.test(url)) shell.openExternal(url)
  }
  window.webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin === appUrl) return
    event.preventDefault()
    openOutside(url)
  })

  window.loadURL(appUrl)
  mainWindow = window
  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null
  })
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows()
    if (window) {
      if (window.isMinimized()) window.restore()
      window.focus()
    }
  })

  app.whenReady().then(async () => {
    try {
      appUrl = process.env.ELECTRON_START_URL
        ? new URL(process.env.ELECTRON_START_URL).origin
        : await startServer()
    } catch (error) {
      const { dialog } = require('electron')
      dialog.showErrorBox('AI Whiteboard could not start', `Port ${PORT} is unavailable.\n${error.message}`)
      app.quit()
      return
    }
    buildMenu()
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
