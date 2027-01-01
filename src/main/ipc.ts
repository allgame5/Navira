import { app, dialog, ipcMain, shell, type BrowserWindow, type OpenDialogOptions } from 'electron'
import { randomUUID } from 'node:crypto'
import { copyFile, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import type { Api, Events, IpcResult } from '../shared/types.ts'
import { API_METHODS } from '../shared/types.ts'
import { paths } from './core/paths.ts'
import { clearLogs, getLogs } from './core/log.ts'
import { sharedDir } from './naviracore/index.ts'
import * as accounts from './services/accounts.ts'
import { MS_CLIENT_ID } from './services/auth-config.ts'
import * as content from './services/content.ts'
import * as info from './services/content-info.ts'
import * as crashes from './services/crashes.ts'
import { linkDiscord, syncDiscord, unlinkDiscord } from './services/discord.ts'
import * as game from './services/game.ts'
import * as imports from './services/import/index.ts'
import * as java from './services/java.ts'
import { listLoaderVersions } from './services/loaders.ts'
import { controlMedia, getMedia, syncMedia } from './services/media/index.ts'
import * as manifest from './services/manifest.ts'
import { listNews } from './services/news.ts'
import { listNavira } from './services/navira/index.ts'
import * as profiles from './services/profiles.ts'
import * as settings from './services/settings.ts'
import * as socials from './services/socials.ts'
import * as sync from './services/sync.ts'
import * as updater from './services/updater.ts'
import * as wardrobe from './services/wardrobe.ts'
import { t } from '../shared/i18n.ts'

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
      syncMedia()
      if (patch.socials !== undefined) socials.syncSocials()
      sync.pokeSync()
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
    setFavorite: async (id, favorite) => {
      profiles.setFavorite(id, favorite)
      profilesChanged()
    },
    deleteProfile: async (id, trashFiles) => {
      if (game.getGameStates().some((s) => s.key === id)) throw new Error(t('Die Instanz wird gerade benutzt.'))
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
        title: t('Bild wählen'),
        properties: ['openFile'],
        filters: [{ name: t('Bilder'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'avif'] }]
      })
      if (!source) return null
      const name = `${randomUUID()}${extname(source).toLowerCase()}`
      await copyFile(source, join(paths.images, name))
      return `file:${name}`
    },
    pickFolder: () => pick({ title: t('Spielordner wählen'), properties: ['openDirectory', 'createDirectory'] }),

    listImports: () => imports.listImports(),
    discoverImports: () => imports.discoverImports(),
    pickImportFolder: async () => {
      const dir = await pick({ title: t('Ordner einer Instanz oder eines Launchers wählen'), properties: ['openDirectory', 'showHiddenFiles'] })
      return dir ? imports.inspectFolder(dir) : null
    },
    importProfiles: (picks, takeOptions) => game.importInstances(picks, takeOptions),

    listNavira: (refresh) => listNavira(refresh),
    installNavira: (id) => game.installInstance(id),
    updateNavira: (id) => game.updateInstance(id),

    listVersions: (refresh) => manifest.listVersions(refresh),
    listLoaderVersions: (loader, v) => listLoaderVersions(loader, v),
    installVersion: (v) => game.installVersion(v),

    launch: async (id, server) => {
      await game.launch(id, server)
      if (settings.getSettings().minimizeOnLaunch) window().minimize()
    },
    listServers: async (id) => sync.listServers(id ? [profiles.getProfile(id)] : profiles.listProfiles()),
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
        title: t('Java-Programmdatei wählen (bin/java)'),
        properties: ['openFile'],
        filters: process.platform === 'win32' ? [{ name: 'Java', extensions: ['exe'] }] : []
      })
      if (!file) return null
      if (!/^javaw?(\.exe)?$/i.test(basename(file))) throw new Error(t('Bitte wähle die Datei „java“ im bin-Ordner deiner Java-Installation.'))
      const install = await java.inspectJava(file)
      if (!install) throw new Error(t('Diese Datei ist keine funktionierende Java-Installation.'))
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

    searchContent: (type, query, id, offset, filter) => content.searchContent(type, query, id ? profiles.getProfile(id) : null, offset, filter),
    getProject: (type, projectId, id) => info.getProject(type, projectId, id ? profiles.getProfile(id) : null),
    planInstall: (type, projectId, id, versionId, world) => content.planInstall(type, projectId, profiles.getProfile(id), versionId, world),
    installContent: (type, projectId, id, world, versionId) => {
      // Eine andere Version ersetzt eine Datei, die Minecraft vielleicht gerade benutzt.
      if (versionId) game.assertNotRunning(id)
      return content.installContent(type, projectId, profiles.getProfile(id), world, versionId, { discard: (path) => shell.trashItem(path) })
    },
    installModpack: (projectId, versionId) => game.installPack(projectId, versionId),
    listContent: (type, id, world) => content.listContent(type, profiles.getProfile(id), world),
    toggleContent: (type, id, file, world) => content.toggleContent(type, profiles.getProfile(id), file, world),
    removeContent: (type, id, file, world) => shell.trashItem(content.contentFile(type, profiles.getProfile(id), file, world)),
    inspectContent: (type, id, world) => info.inspectContent(type, profiles.getProfile(id), world),
    checkContentUpdates: (type, id, world) => info.checkUpdates(type, profiles.getProfile(id), world),
    updateContent: (type, id, picks, world) => game.updateContent(type, id, picks, world, (path) => shell.trashItem(path)),
    holdContent: (type, id, file, hold, world) => content.holdContent(type, profiles.getProfile(id), file, hold, world),
    listWorlds: (id) => content.listWorlds(profiles.getProfile(id)),

    getSocials: async () => socials.getSocials(),
    socialsEnable: async () => {
      sync.assertNoWaitingKey()
      await socials.enableSocials()
      sync.pokeSync()
    },
    socialsReconnect: async () => socials.reconnect(),
    socialsHistory: async (id) => socials.loadHistory(id),
    socialsRead: async (id) => socials.markRead(id),
    socialsTyping: async (id) => socials.sendTyping(id),
    socialsSend: (id, text, image) => socials.sendMessage(id, text, image),
    socialsImage: (id, key) => socials.loadImage(id, key),
    socialsSkin: (id) => socials.loadSkin(id),
    socialsTrust: async (id) => {
      socials.trustFriend(id)
      sync.pokeSync()
    },
    socialsCode: async (id) => socials.safetyCode(id),
    socialsAdd: async (name) => socials.addFriend(name),
    socialsAccept: async (id) => socials.acceptFriend(id),
    socialsRemove: async (id) => socials.removeFriend(id),

    getSync: async () => sync.getSync(),
    syncOn: () => sync.turnOn(),
    syncJoin: (code) => sync.joinSync(code),
    syncCode: async () => sync.showCode(),
    syncOff: () => sync.turnOff(),
    syncReset: () => sync.resetSync(),
    syncErase: () => sync.eraseSync(),
    openSharedFolder: async () => {
      const error = await shell.openPath(sharedDir())
      if (error) throw new Error(error)
    },

    getTheme: async () => sync.getTheme(),
    setTheme: async (theme) => sync.setTheme(theme),

    getWardrobe: async () => wardrobe.getWardrobe(),
    refreshWardrobe: () => wardrobe.refreshWardrobe(),
    addLook: async (name, skin) => wardrobe.addLook(name, skin),
    pickLook: async () => {
      const file = await pick({ title: t('Skin wählen'), properties: ['openFile'], filters: [{ name: t('Skin als PNG'), extensions: ['png'] }] })
      return file ? wardrobe.addLookFile(file, basename(file, extname(file))) : null
    },
    addLookOf: (player) => wardrobe.addLookOf(player),
    updateLook: async (id, patch) => wardrobe.updateLook(id, patch),
    duplicateLook: async (id) => wardrobe.duplicateLook(id),
    deleteLook: async (id) => wardrobe.deleteLook(id),
    wearLook: (id) => wardrobe.wearLook(id),

    getMedia: async () => getMedia(),
    controlMedia: (command, position) => controlMedia(command, position),
    listNews: (refresh) => listNews(refresh),
    linkDiscord: () => linkDiscord(),
    unlinkDiscord: async () => unlinkDiscord(),

    getUpdateState: async () => updater.getUpdateState(),
    checkForUpdate: () => updater.checkForUpdate(),
    installUpdate: () => updater.installUpdate(),
    cancelUpdate: async () => updater.cancelUpdate(),

    rendererReady: async () => rendererReady(),
    openExternal: async (url) => {
      if (new URL(url).protocol !== 'https:') throw new Error(t('Nur https-Links werden geöffnet.'))
      await shell.openExternal(url)
    },
    windowMinimize: async () => window().minimize(),
    windowToggleMaximize: async () => (window().isMaximized() ? window().unmaximize() : window().maximize()),
    windowClose: async () => window().close()
  }

  for (const method of API_METHODS) {
    ipcMain.handle(method, async (event, ...args: unknown[]): Promise<IpcResult> => {
      if (!isTrusted(event.senderFrame?.url ?? '')) return { ok: false, error: t('Zugriff verweigert.') }
      try {
        return { ok: true, data: await (api[method] as (...a: unknown[]) => Promise<unknown>)(...args) }
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) }
      }
    })
  }
}
