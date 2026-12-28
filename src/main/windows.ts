import { BrowserWindow, shell } from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { BootStatus } from '../shared/types.ts'
import { delay } from './core/http.ts'
import { t } from '../shared/i18n.ts'

const DEV_URL = process.env.ELECTRON_RENDERER_URL
const FADE_MS = 260

const rendererFile = (name: string): string => join(import.meta.dirname, '../renderer', name)
const load = (win: BrowserWindow, page: string): Promise<void> =>
  DEV_URL ? win.loadURL(`${DEV_URL}/${page}`) : win.loadFile(rendererFile(page))

const webPreferences = {
  preload: join(import.meta.dirname, '../preload/index.cjs'),
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false
}

/** Nur das Hauptfenster darf Backend-Methoden aufrufen. */
export const isTrusted = (url: string): boolean =>
  DEV_URL ? url.startsWith(DEV_URL) : url.split(/[?#]/)[0] === pathToFileURL(rendererFile('index.html')).href

export interface Splash {
  status(text: string, percent: number): void
  close(): Promise<void>
}

export async function openSplash(): Promise<Splash> {
  // Transparent, damit die Karte eigene große Radien und einen weichen Schatten haben kann.
  const win = new BrowserWindow({
    width: 420, height: 440, show: false, frame: false, transparent: true, hasShadow: false,
    resizable: false, maximizable: false, minimizable: false, fullscreenable: false, closable: false, webPreferences
  })
  const send = (s: BootStatus): void => {
    if (!win.isDestroyed()) win.webContents.send('boot', s)
  }
  await load(win, 'splash.html')
  win.show()
  return {
    status: (text, percent) => send({ text, percent, done: false }),
    close: async () => {
      send({ text: t('Bereit'), percent: 100, done: true })
      await delay(FADE_MS + 120)
      if (!win.isDestroyed()) win.destroy()
    }
  }
}

export function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1240,
    height: 780,
    minWidth: 980,
    minHeight: 640,
    show: false,
    // Rahmenlos; Windows 11 und macOS runden die Ecken und zeichnen den Schatten selbst.
    frame: false,
    roundedCorners: true,
    backgroundColor: '#0b0e14',
    webPreferences
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => {
    if (!isTrusted(e.url)) e.preventDefault()
  })
  return win
}

export const loadMain = (win: BrowserWindow): Promise<void> => load(win, 'index.html')

export async function fadeIn(win: BrowserWindow): Promise<void> {
  win.setOpacity(0)
  win.show()
  const start = Date.now()
  for (let t = 0; t < 1 && !win.isDestroyed(); ) {
    await delay(16)
    t = Math.min(1, (Date.now() - start) / FADE_MS)
    if (!win.isDestroyed()) win.setOpacity(1 - (1 - t) ** 2)
  }
}
