import { app, dialog, ipcMain, shell, type BrowserWindow, type OpenDialogOptions } from 'electron'
import { randomUUID } from 'node:crypto'
import { copyFile, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import type { Api, Events, IpcResult } from '../shared/types.ts'
import { API_METHODS } from '../shared/types.ts'
import { paths } from './core/paths.ts'
import { clearLogs, getLogs } from './core/log.ts'
import * as accounts from './services/accounts.ts'
import { MS_CLIENT_ID } from './services/auth-config.ts'
import * as crashes from './services/crashes.ts'
import { syncDiscord } from './services/discord.ts'
import * as game from './services/game.ts'
import * as java from './services/java.ts'
import * as manifest from './services/manifest.ts'
import * as mods from './services/mods.ts'
import * as profiles from './services/profiles.ts'
import * as settings from './services/settings.ts'
import * as updater from './services/updater.ts'

interface Context {
  window(): BrowserWindow
  emit<K extends keyof Events>(event: K, payload: Events[K]): void
  isTrusted(url: string): boolean
  rendererReady(): void
}

export function registerIpc({ window, emit, isTrusted, rendererReady }: Context): void {
  const profilesChanged = (): void => {
    emit('profiles', profiles.listProfiles())
    syncDiscord()
  }

  const pick = async (options: OpenDialogOptions): Promise<string | null> => {
    const { canceled, filePaths } = await dialog.showOpenDialog(window(), options)
    return canceled ? null : (filePaths[0] ?? null)
  }

  const api: Api = {
    getSystemInfo: async () => ({
      totalRamMb: settings.totalRamMb(),
      dataDir: paths.root,
      appVersion: app.getVersion(),
      builtInClientId: MS_CLIENT_ID !== ''
    }),

    getSettings: async () => settings.getSettings(),
    updateSettings: async (patch) => {
      const next = settings.updateSettings(patch)
      syncDiscord()
      return next
    },

    listProfiles: async () => profiles.listProfiles(),
    createProfile: async (input) => {
      const profile = profiles.createProfile(input)
      profilesChanged()
      return profile
    },
    updateProfile: async (id, input) => {
      const profile = profiles.updateProfile(id, input)
      profilesChanged()
      return profile
    },
    deleteProfile: async (id, trashFiles) => {
      if (game.getGameStates().some((s) => s.key === id)) throw new Error('Das Profil wird gerade benutzt.')
      const profile = profiles.getProfile(id)
      // Eigene Ordner des Nutzers bleiben immer liegen; verwaltete wandern in den Papierkorb.
      if (trashFiles && !profile.gameDir) await shell.trashItem(profiles.gameDirOf(profile))
      profiles.deleteProfile(id)
      profilesChanged()
    },
    openProfileFolder: async (id) => {
      const error = await shell.openPath(profiles.gameDirOf(profiles.getProfile(id)))
      if (error) throw new Error(error)
    },
    pickImage: async () => {
      const source = await pick({
        title: 'Profilbild wählen',
        properties: ['openFile'],
        filters: [{ name: 'Bilder', extensions: ['png', 'jpg', 'jpeg', 'webp', 'avif'] }]
      })
      if (!source) return null
      const name = `${randomUUID()}${extname(source).toLowerCase()}`
      await copyFile(source, join(paths.images, name))
      return `file:${name}`
    },
    pickFolder: () => pick({ title: 'Spielordner wählen', properties: ['openDirectory', 'createDirectory'] }),

    listVersions: (refresh) => manifest.listVersions(refresh),
    listFabricLoaders: (v) => manifest.listFabricLoaders(v),
    installVersion: (v) => game.installVersion(v),

    launch: async (id) => {
      await game.launch(id)
      if (settings.getSettings().minimizeOnLaunch) window().minimize()
    },
    repair: (id) => game.repair(id),
    cancelJob: async () => game.cancelJob(),
    stopGame: async (id) => game.stopGame(id),
    getGameStates: async () => game.getGameStates(),

    listAccounts: async () => accounts.listAccounts(),
    login: async () => {
      const account = await accounts.login(settings.getSettings().msClientId || MS_CLIENT_ID, (p) => emit('loginPhase', p))
      window().show()
      window().focus()
      return account
    },
    cancelLogin: async () => accounts.cancelLogin(),
    selectAccount: async (uuid) => accounts.selectAccount(uuid),
    removeAccount: async (uuid) => accounts.removeAccount(uuid),

    listJava: () => java.listJava(),
    pickJava: async () => {
      const file = await pick({
        title: 'Java-Programmdatei wählen (bin/java)',
        properties: ['openFile'],
        filters: process.platform === 'win32' ? [{ name: 'Java', extensions: ['exe'] }] : []
      })
      if (!file) return null
      if (!/^javaw?(\.exe)?$/i.test(basename(file))) throw new Error('Bitte wähle die Datei „java“ im bin-Ordner deiner Java-Installation.')
      const install = await java.inspectJava(file)
      if (!install) throw new Error('Diese Datei ist keine funktionierende Java-Installation.')
      return install
    },

    getLogs: async () => getLogs(),
    clearLogs: async () => clearLogs(),
    exportLogs: async () => {
      const { filePath } = await dialog.showSaveDialog(window(), {
        defaultPath: join(app.getPath('documents'), `navira-log-${new Date().toISOString().slice(0, 10)}.txt`)
      })
      if (!filePath) return null
      const text = getLogs().map((l) => `${new Date(l.time).toISOString()} [${l.source}/${l.level}] ${l.text}`)
      await writeFile(filePath, text.join('\n'))
      return filePath
    },
    listCrashes: () => crashes.listCrashes(),
    readCrash: (path) => crashes.readCrash(path),
    listSessions: async () => profiles.listSessions(),

    searchMods: (query, id, offset) => mods.searchMods(query, profiles.getProfile(id), offset),
    installMod: (projectId, id) => mods.installMod(projectId, profiles.getProfile(id)),
    listMods: (id) => mods.listMods(profiles.getProfile(id)),
    toggleMod: (id, file) => mods.toggleMod(profiles.getProfile(id), file),
    removeMod: (id, file) => shell.trashItem(mods.modFile(profiles.getProfile(id), file)),

    getUpdateState: async () => updater.getUpdateState(),
    checkForUpdate: () => updater.checkForUpdate(),
    installUpdate: () => updater.installUpdate(),
    cancelUpdate: async () => updater.cancelUpdate(),

    rendererReady: async () => rendererReady(),
    openExternal: async (url) => {
      if (new URL(url).protocol !== 'https:') throw new Error('Nur https-Links werden geöffnet.')
      await shell.openExternal(url)
    },
    windowMinimize: async () => window().minimize(),
    windowToggleMaximize: async () => (window().isMaximized() ? window().unmaximize() : window().maximize()),
    windowClose: async () => window().close()
  }

  for (const method of API_METHODS) {
    ipcMain.handle(method, async (event, ...args: unknown[]): Promise<IpcResult> => {
      if (!isTrusted(event.senderFrame?.url ?? '')) return { ok: false, error: 'Zugriff verweigert.' }
      try {
        return { ok: true, data: await (api[method] as (...a: unknown[]) => Promise<unknown>)(...args) }
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) }
      }
    })
  }
}
