import { app } from 'electron'
import electronUpdater from 'electron-updater'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { UpdateState } from '../../shared/types.ts'
import { launcherLog } from '../core/log.ts'
import { describeUpdateError, plainNotes } from '../core/update-info.ts'
import { t } from '../../shared/i18n.ts'

const { autoUpdater, CancellationToken } = electronUpdater

let state: UpdateState = { status: 'idle', version: null, notes: '', percent: 0, bytesPerSec: 0, message: null }
let publish: (s: UpdateState) => void = () => {}
let isBusy: () => boolean = () => false
let download: InstanceType<typeof CancellationToken> | null = null
let checking: Promise<UpdateState> | null = null

const set = (patch: Partial<UpdateState>): UpdateState => {
  state = { ...state, ...patch }
  publish(state)
  return state
}

export const getUpdateState = (): UpdateState => state

export function initUpdater(onChange: typeof publish, busy: typeof isBusy): void {
  publish = onChange
  isBusy = busy
  autoUpdater.logger = null
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('download-progress', (p) => set({ percent: p.percent, bytesPerSec: p.bytesPerSecond }))
  // Fehler kommen zusätzlich über die Promises an; ohne Listener würde das Ereignis die App beenden.
  autoUpdater.on('error', (e) => launcherLog('WARN', t('Updater: {0}', describeUpdateError(e).message)))
}

/** Updates gibt es nur in der gebauten App, für die beim Bauen ein GitHub-Repository eingetragen war. */
function unsupportedReason(): string | null {
  if (!app.isPackaged) return t('Updates gibt es nur in der installierten App, nicht im Entwicklungsmodus.')
  if (!existsSync(join(process.resourcesPath, 'app-update.yml'))) return t('Für diese Version ist kein Update-Kanal eingerichtet.')
  return null
}

/** Sucht nach einer neuen Version. Wirft nie, damit der Launcher in jedem Fall startet. */
export function checkForUpdate(): Promise<UpdateState> {
  if (state.status === 'downloading' || state.status === 'ready') return Promise.resolve(state)
  return (checking ??= check().finally(() => (checking = null)))
}

async function check(): Promise<UpdateState> {
  const unsupported = unsupportedReason()
  if (unsupported) return set({ status: 'unsupported', message: unsupported })
  set({ status: 'checking', message: null })
  try {
    const result = await autoUpdater.checkForUpdates()
    if (!result?.isUpdateAvailable) return set({ status: 'current', version: null, message: t('Du hast die neueste Version.') })
    const { version, releaseNotes } = result.updateInfo
    launcherLog('INFO', t('Update {0} ist verfügbar', version))
    return set({ status: 'available', version, notes: plainNotes(releaseNotes), percent: 0 })
  } catch (e) {
    const { noRelease, message } = describeUpdateError(e)
    return set({ status: noRelease ? 'current' : 'error', version: null, message })
  }
}

/** Lädt das Update und startet danach den Installer. Läuft Minecraft noch, wartet die Installation. */
export async function installUpdate(): Promise<void> {
  if (state.status === 'ready') return apply(true)
  if (!state.version || state.status === 'downloading') return
  download = new CancellationToken()
  set({ status: 'downloading', percent: 0, bytesPerSec: 0, message: null })
  try {
    // electron-updater prüft die Datei gegen den SHA-512-Wert aus der latest.yml.
    await autoUpdater.downloadUpdate(download)
  } catch (e) {
    if (download.cancelled) set({ status: 'available', message: null })
    else set({ status: 'error', message: describeUpdateError(e).message })
    return
  } finally {
    download = null
  }
  set({ status: 'ready', percent: 100 })
  apply(false)
}

export const cancelUpdate = (): void => download?.cancel()

function apply(byUser: boolean): void {
  if (isBusy()) {
    if (byUser) throw new Error(t('Beende zuerst Minecraft und laufende Downloads.'))
    return
  }
  launcherLog('INFO', t('Update {0} wird installiert', state.version))
  autoUpdater.quitAndInstall(true, true)
}
