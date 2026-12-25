import { app, dialog, net, protocol, type BrowserWindow } from 'electron'
import { randomUUID } from 'node:crypto'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { APP_NAME } from '../shared/brand.ts'
import type { Events, Notice } from '../shared/types.ts'
import { delay } from './core/http.ts'
import { launcherLog, setLogSink } from './core/log.ts'
import { migrateData } from './core/migrate.ts'
import { initPaths, paths } from './core/paths.ts'
import { registerIpc } from './ipc.ts'
import { refreshExpiring, setAccountListener } from './services/accounts.ts'
import { syncDiscord } from './services/discord.ts'
import { getGameStates, initGame, runningCount } from './services/game.ts'
import { latestRelease } from './services/manifest.ts'
import { listProfiles } from './services/profiles.ts'
import { getSettings, updateSettings } from './services/settings.ts'
import { checkForUpdate, initUpdater } from './services/updater.ts'
import { createMainWindow, fadeIn, isTrusted, loadMain, openSplash } from './windows.ts'

const TOKEN_CHECK_MS = 30 * 60_000
/** Frühere Namen des Launchers, der jüngste zuerst: Es werden nur Daten aus dem ersten Treffer übernommen. */
const FORMER_NAMES = ['Nivra Launcher', 'Basalt Launcher']
/** So lange bleibt jeder Schritt im Ladescreen mindestens lesbar. */
const MIN_STEP_MS = 450

let win: BrowserWindow | null = null
let visible = false

protocol.registerSchemesAsPrivileged([{ scheme: 'navira-img', privileges: { standard: true, secure: true, supportFetchAPI: true } }])

function emit<K extends keyof Events>(event: K, payload: Events[K]): void {
  if (win && !win.isDestroyed()) win.webContents.send(event, payload)
}

const notify = (n: Omit<Notice, 'id' | 'time'>): void => emit('notice', { ...n, id: randomUUID(), time: Date.now() })

/** Legt den Datenordner fest und holt vorhandene Daten vom alten Namen herüber. */
function prepareData(): void {
  const custom = process.env.NAVIRA_DATA_DIR
  if (custom) app.setPath('userData', custom)
  else for (const name of FORMER_NAMES) migrateData(join(app.getPath('appData'), name), app.getPath('userData'))
}

function createMain(): BrowserWindow {
  const main = createMainWindow()
  main.on('maximize', () => emit('maximized', true))
  main.on('unmaximize', () => emit('maximized', false))
  main.on('close', (e) => {
    // Solange Minecraft läuft, im Hintergrund bleiben, damit Spielzeit und Logs vollständig sind.
    if (runningCount() > 0) {
      e.preventDefault()
      main.hide()
    }
  })
  return main
}

async function checkForRelease(): Promise<void> {
  const latest = await latestRelease()
  const seen = getSettings().lastSeenRelease
  if (seen === latest) return
  updateSettings({ lastSeenRelease: latest })
  if (seen) notify({ kind: 'info', title: `Minecraft ${latest} ist da`, body: 'Lege unter Versions ein Profil dafür an.' })
}

function connectServices(rendererReady: () => void): void {
  protocol.handle('navira-img', (req) =>
    net.fetch(pathToFileURL(join(paths.images, basename(decodeURIComponent(new URL(req.url).pathname)))).href)
  )
  setLogSink((batch) => emit('logs', batch))
  setAccountListener((list) => emit('accounts', list))
  initUpdater((s) => emit('update', s), () => getGameStates().length > 0)
  initGame({
    progress: (p) => emit('progress', p),
    state: (s) => {
      emit('gameState', s)
      syncDiscord()
      if (s.status === 'idle' && runningCount() === 0 && visible && win && !win.isVisible()) app.quit()
    },
    notice: notify,
    profilesChanged: () => emit('profiles', listProfiles())
  })
  registerIpc({ window: () => win!, emit, isTrusted, rendererReady })
}

/** Ladescreen zeigen, alles vorbereiten, dann Login-Screen oder Hauptansicht einblenden. */
async function boot(): Promise<void> {
  const splash = await openSplash()
  // Kein Schritt darf den Start aufhalten: Fehler und langsame Server laufen im Hintergrund weiter.
  const step = async (text: string, percent: number, maxMs: number, work: () => Promise<unknown>): Promise<void> => {
    splash.status(text, percent)
    const safe = work().catch((e: Error) => launcherLog('WARN', `${text} ${e.message}`))
    await Promise.all([Promise.race([safe, delay(maxMs)]), delay(MIN_STEP_MS)])
  }

  initPaths(app.getPath('userData'))
  let rendererReady = (): void => {}
  const ready = new Promise<void>((resolve) => (rendererReady = resolve))
  connectServices(() => rendererReady())
  launcherLog('INFO', `${APP_NAME} ${app.getVersion()} gestartet`)

  await step('Prüfe Updates…', 25, 5000, checkForUpdate)
  await step('Prüfe Anmeldung…', 55, 10_000, refreshExpiring)
  win = createMain()
  await step('Lade Profile…', 85, 15_000, async () => {
    await loadMain(win!)
    await ready
  })
  await splash.close()
  visible = true
  await fadeIn(win)
  syncDiscord()

  setInterval(() => void refreshExpiring(), TOKEN_CHECK_MS)
  checkForRelease().catch((e: Error) => launcherLog('WARN', `Versionsprüfung nicht möglich: ${e.message}`))
}

function fail(e: unknown): void {
  dialog.showErrorBox(`${APP_NAME} kann nicht starten`, e instanceof Error ? e.message : String(e))
  app.exit(1)
}

try {
  prepareData()
  if (!app.requestSingleInstanceLock()) {
    app.quit()
  } else {
    app.on('second-instance', () => {
      if (!visible || !win) return
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    })
    app.on('window-all-closed', () => {
      // Zwischen Ladescreen und Hauptfenster ist kurz kein Fenster sichtbar, aber die App läuft weiter.
      if (visible) app.quit()
    })
    app.whenReady().then(boot).catch(fail)
  }
} catch (e) {
  fail(new Error(`Die Daten des bisherigen Launchers konnten nicht übernommen werden. Schließe den alten Launcher und Minecraft und starte erneut.\n\n${(e as Error).message}`))
}
