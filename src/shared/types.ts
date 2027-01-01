import type { SyncState } from '../main/naviracore/state.ts'
import type { Theme } from './brand.ts'
import type { Language } from './i18n.ts'

export type { SyncStatus } from '../main/naviracore/state.ts'

export interface SyncInfo extends SyncState {
  /** Auf diesem PC eingeschaltet, auch wenn der Server gerade nicht erreichbar ist */
  on: boolean
  /** Hier ausgeschaltet, der Sync-Code ist aber noch bekannt: Einschalten geht ohne Eingabe. */
  paused: boolean
}

export const LOADERS = ['vanilla', 'fabric', 'forge', 'neoforge', 'quilt'] as const
export type Loader = (typeof LOADERS)[number]

export const LOADER_NAMES: Record<Loader, string> = {
  vanilla: 'Vanilla', fabric: 'Fabric', forge: 'Forge', neoforge: 'NeoForge', quilt: 'Quilt'
}

export interface Profile {
  id: string
  name: string
  subtitle: string
  mcVersion: string
  loader: Loader
  /** null = immer die neueste stabile Version des Loaders */
  loaderVersion: string | null
  /** null = globaler Standardwert aus den Einstellungen */
  ramMb: number | null
  /** "preset:<name>" (mitgeliefert) oder "file:<datei>" (eigenes Bild) */
  image: string
  /** null = eigener Ordner unter instances/<id> */
  gameDir: string | null
  jvmArgs: string
  /** Erscheint auf der Startseite */
  favorite: boolean
  /** Von Navira veröffentlichte Instanz: Kennung aus dem Repository Navira_Instances */
  navira: { id: string; published: string } | null
  /** Modpack von Modrinth, aus dem die Instanz entstanden ist */
  pack: { projectId: string; title: string; version: string } | null
  /** Kennung der Instanz in einem anderen Launcher, aus der diese kopiert wurde */
  importedFrom: string | null
  /** Eigene Sortierung unter Instanzen, bei übernommenen der Name des Launchers */
  group: string | null
  /** Macht bei Tasten, Einstellungen und Serverliste mit. null = ja, außer bei Modpacks */
  shared: boolean | null
  /** Server, dem Launch gleich beitritt. null = wie in den Einstellungen, leer = Hauptmenü */
  server: string | null
  createdAt: number
  lastPlayed: number | null
  playTimeSec: number
}

export type ProfileInput = Pick<
  Profile,
  'name' | 'subtitle' | 'mcVersion' | 'loader' | 'loaderVersion' | 'ramMb' | 'image' | 'gameDir' | 'jvmArgs' | 'group' | 'shared' | 'server'
>

/** Instanz eines anderen Launchers, die sich übernehmen lässt */
export interface ImportCandidate {
  id: string
  /** Leer, wenn der Ordner zu keinem bekannten Launcher gehört */
  launcher: string
  name: string
  /** Leer, wenn sie unbekannt ist und gewählt werden muss */
  mcVersion: string
  /** Nur geschätzt, sollte änderbar sein */
  guessed: boolean
  loader: Loader
  mods: number
  worlds: number
  lastPlayed: number | null
  /** Schon einmal übernommen */
  imported: boolean
}

export interface ImportPick {
  id: string
  /** Nur nötig, wenn der andere Launcher die Version nicht verrät */
  mcVersion?: string
}

/** Instanz aus dem Katalog von Navira */
export interface NaviraOffer {
  id: string
  name: string
  subtitle: string
  mcVersion: string
  loader: Loader
  image: string
  published: string
  mods: string[]
  /** null = nicht installiert */
  profileId: string | null
  /** Im Katalog hat sich seit der Installation etwas geändert. */
  outdated: boolean
}

/** Eintrag aus der Serverliste von Minecraft */
export interface ServerEntry { name: string; address: string }

export interface Settings {
  ramMb: number
  javaPath: string | null
  msClientId: string
  width: number
  height: number
  fullscreen: boolean
  minimizeOnLaunch: boolean
  discordPresence: boolean
  showSnapshots: boolean
  language: Language
  /** NaviraSocials im Launcher verbinden */
  socials: boolean
  /** Minecraft-Einstellungen und Tasten in allen Instanzen gleich halten */
  sharedOptions: boolean
  /** Serverliste in allen Instanzen gleich halten */
  sharedServers: boolean
  /** Resource Packs und Shader in allen Instanzen bereitlegen */
  sharedPacks: boolean
  /** Launch tritt gleich serverAddress bei, statt ins Hauptmenü zu führen */
  joinServer: boolean
  serverAddress: string
  /** Zuletzt von Hand eingegebene Adresse */
  lastServer: string
  activeProfileId: string | null
  lastSeenRelease: string | null
  /** Die Einrichtungshilfe nach der Installation ist erledigt. */
  setupDone: boolean
  /** Zeigt Musik und Videos, die gerade auf dem PC laufen. */
  nowPlaying: boolean
  /** Klänge beim Klicken */
  uiSounds: boolean
  /** Verknüpftes Discord-Konto */
  discordUser: { id: string; name: string; avatar: string | null } | null
}

export interface Account {
  uuid: string
  name: string
  skinUrl: string | null
  active: boolean
  /** Grund, warum eine neue Anmeldung nötig ist, sonst null */
  loginError: string | null
}

export interface UpdateState {
  status: 'idle' | 'unsupported' | 'checking' | 'current' | 'available' | 'downloading' | 'ready' | 'error'
  version: string | null
  notes: string
  percent: number
  bytesPerSec: number
  message: string | null
}

export interface BootStatus {
  text: string
  percent: number
  done: boolean
}

export interface McVersion {
  id: string
  type: 'release' | 'snapshot' | 'old_beta' | 'old_alpha'
  releaseTime: string
  installed: boolean
  loaders: Loader[]
}

export interface LoaderVersion {
  version: string
  stable: boolean
}

export interface JavaInstall {
  path: string
  version: string
  major: number
  arch: string
  managed: boolean
}

export interface Progress {
  /** Profil-ID, "version:<id>", "navira:<id>", "pack:<projekt>" oder "import" */
  key: string
  stage: string
  percent: number
  doneBytes: number
  totalBytes: number
  bytesPerSec: number
}

export type GameStatus = 'idle' | 'preparing' | 'running'

export interface GameState {
  key: string
  status: GameStatus
  startedAt?: number
}

export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR' | 'FATAL'

export interface LogLine {
  id: number
  time: number
  level: LogLevel
  source: string
  profileId: string | null
  text: string
}

export interface CrashReport {
  path: string
  file: string
  profileId: string
  profileName: string
  time: number
  title: string
}

export interface PlaySession {
  profileId: string
  profileName: string
  version: string
  start: number
  durationSec: number
  crashed: boolean
}

export interface Notice {
  id: string
  /** message = Nachricht aus NaviraSocials */
  kind: 'info' | 'success' | 'error' | 'message'
  title: string
  body: string
  time: number
  friendId?: string
}

export const CONTENT_TYPES = ['mod', 'modpack', 'resourcepack', 'shader', 'datapack'] as const
export type ContentType = (typeof CONTENT_TYPES)[number]
/** Inhalte, die in eine vorhandene Instanz kommen; ein Modpack wird dagegen eine eigene. */
export type InstanceContent = Exclude<ContentType, 'modpack'>

export interface ContentHit {
  id: string
  title: string
  description: string
  author: string
  downloads: number
  iconUrl: string | null
  categories: string[]
  updated: string
}

export const SORT_ORDERS = ['relevance', 'downloads', 'follows', 'newest', 'updated'] as const
export type SortOrder = (typeof SORT_ORDERS)[number]

export interface SearchFilter {
  sort: SortOrder
  /** Alle gewählten Kategorien müssen passen */
  categories: string[]
  /** Nur bei Modpacks, sonst gibt die Instanz Version und Loader vor */
  mcVersion?: string
  loader?: Loader
}

export type VersionType = 'release' | 'beta' | 'alpha'

export interface ProjectVersion {
  id: string
  number: string
  type: VersionType
  published: string
  size: number
  mcVersions: string[]
  changelog: string
}

/** Alles, was die Übersicht zu einem Projekt zeigt */
export interface ProjectDetails {
  id: string
  title: string
  author: string
  description: string
  /** Markdown, teils mit HTML */
  body: string
  iconUrl: string | null
  url: string
  sourceUrl: string | null
  issuesUrl: string | null
  categories: string[]
  downloads: number
  follows: number
  published: string
  updated: string
  license: string
  gallery: { url: string; title: string }[]
  /** Nur was zur Instanz passt, neueste zuerst */
  versions: ProjectVersion[]
}

/** Was eine Installation alles lädt. Das erste Element ist das gewählte Projekt. */
export interface InstallPlan {
  items: { projectId: string; title: string; iconUrl: string | null; version: string; size: number }[]
  /** Namen installierter Mods, die sich nicht damit vertragen */
  conflicts: string[]
}

export interface InstalledContent {
  file: string
  title: string
  projectId: string | null
  enabled: boolean
  size: number
  /** Wird bei „Alle aktualisieren“ ausgelassen */
  hold: boolean
}

/** Angaben zu einer installierten Datei, von Modrinth oder aus der Datei selbst */
export interface ContentInfo {
  file: string
  /** null = nicht auf Modrinth gefunden */
  projectId: string | null
  title: string
  description: string
  iconUrl: string | null
  version: string
  versionId: string | null
  categories: string[]
  /** Projekte, ohne die diese Mod nicht läuft */
  needs: string[]
  /** Davon nicht installiert */
  missing: { projectId: string; title: string }[]
  /** Gehört zu einer Navira-Instanz und wird mit ihr aktualisiert */
  managed: boolean
}

export interface ContentUpdate {
  file: string
  projectId: string
  title: string
  iconUrl: string | null
  current: string
  next: ProjectVersion
  /** Alle Versionen seit der installierten, neueste zuerst */
  changes: ProjectVersion[]
}

export interface UpdatePick {
  file: string
  versionId: string
}

/** setup = auf diesem PC gibt es noch keinen Schlüssel für NaviraSocials */
export type SocialsStatus = 'off' | 'setup' | 'connecting' | 'ready' | 'failed' | 'outdated'

export interface SocialsFriend {
  id: string
  name: string
  online: boolean
  activity: string
  server: string
  lastSeen: number
  unread: number
  typing: boolean
  /** Der Schlüssel hat sich geändert und muss bestätigt werden. */
  keyChanged: boolean
}

export interface SocialsMessage {
  id: number
  text: string
  image: { id: string; key: string } | null
  at: number
  mine: boolean
}

export interface SocialsChat {
  messages: SocialsMessage[]
  loaded: boolean
  more: boolean
}

export interface SocialsState {
  status: SocialsStatus
  message: string | null
  friends: SocialsFriend[]
  incoming: { id: string; name: string }[]
  outgoing: { id: string; name: string }[]
  chats: Record<string, SocialsChat>
}

/** Ein Outfit in der Garderobe: Skin, Armbreite und Cape */
export interface Look {
  id: string
  name: string
  /** Schmale Arme */
  slim: boolean
  /** Kennung des Capes, null = ohne */
  cape: string | null
  /** Skin als Data-URL */
  image: string
}

export type LookPatch = Partial<Pick<Look, 'name' | 'slim' | 'cape'>>

export interface Cape {
  id: string
  name: string
  image: string
  active: boolean
}

export interface WardrobeState {
  looks: Look[]
  /** Outfit, das gerade angezogen ist */
  worn: string | null
  /** Capes des angemeldeten Kontos */
  capes: Cape[]
}

/** Was gerade auf dem PC läuft. position gilt für den Zeitpunkt at. */
export interface Media {
  title: string
  artist: string
  app: string
  playing: boolean
  position: number
  duration: number
  /** Der Player lässt sich an eine andere Stelle setzen. */
  seek: boolean
  cover: string | null
  at: number
}

export const MEDIA_COMMANDS = ['toggle', 'next', 'previous', 'seek'] as const
export type MediaCommand = (typeof MEDIA_COMMANDS)[number]

export interface NewsItem {
  id: string
  source: 'navira' | 'minecraft' | 'snapshot'
  label: string
  title: string
  text: string
  date: string
  image: string | null
  url: string | null
}

export interface SystemInfo {
  totalRamMb: number
  dataDir: string
  appVersion: string
  builtInClientId: boolean
}

export interface Api {
  getSystemInfo(): Promise<SystemInfo>

  getSettings(): Promise<Settings>
  updateSettings(patch: Partial<Settings>): Promise<Settings>

  listProfiles(): Promise<Profile[]>
  createProfile(input: ProfileInput): Promise<Profile>
  updateProfile(id: string, input: ProfileInput): Promise<Profile>
  setFavorite(id: string, favorite: boolean): Promise<void>
  deleteProfile(id: string, trashFiles: boolean): Promise<void>
  openProfileFolder(id: string): Promise<void>
  pickImage(): Promise<string | null>
  pickFolder(): Promise<string | null>

  /** Sucht Instanzen anderer Launcher auf diesem PC. */
  listImports(): Promise<ImportCandidate[]>
  /** Durchsucht danach den ganzen PC nach Instanzen unbekannter Launcher. Dauert bis zu einer halben Minute. */
  discoverImports(): Promise<ImportCandidate[]>
  /** Fragt nach einem Ordner und sucht darin. null = abgebrochen */
  pickImportFolder(): Promise<ImportCandidate[] | null>
  /** takeOptions: Tasten und Einstellungen der ersten gelten danach in allen Instanzen. */
  importProfiles(picks: ImportPick[], takeOptions: boolean): Promise<Profile[]>

  listNavira(refresh?: boolean): Promise<NaviraOffer[]>
  installNavira(id: string): Promise<Profile>
  updateNavira(profileId: string): Promise<void>

  listVersions(refresh?: boolean): Promise<McVersion[]>
  listLoaderVersions(loader: Loader, mcVersion: string): Promise<LoaderVersion[]>
  installVersion(mcVersion: string): Promise<void>

  /** server: Adresse, leer = Hauptmenü. Ohne Angabe gilt, was für die Instanz oder in den Einstellungen gewählt ist. */
  launch(profileId: string, server?: string): Promise<void>
  /** Bekannte Server der Instanz, null = aus allen Instanzen */
  listServers(profileId: string | null): Promise<ServerEntry[]>
  repair(profileId: string): Promise<void>
  cancelJob(): Promise<void>
  stopGame(profileId: string): Promise<void>
  getGameStates(): Promise<GameState[]>

  listAccounts(): Promise<Account[]>
  login(): Promise<Account>
  cancelLogin(): Promise<void>
  selectAccount(uuid: string): Promise<void>
  removeAccount(uuid: string): Promise<void>

  listJava(): Promise<JavaInstall[]>
  pickJava(): Promise<JavaInstall | null>

  getLogs(): Promise<LogLine[]>
  clearLogs(): Promise<void>
  exportLogs(): Promise<string | null>
  listCrashes(): Promise<CrashReport[]>
  readCrash(path: string): Promise<string>
  listSessions(): Promise<PlaySession[]>

  /** profileId = null durchsucht alles, sonst nur Passendes für die Instanz */
  searchContent(type: ContentType, query: string, profileId: string | null, offset: number, filter: SearchFilter): Promise<{ hits: ContentHit[]; total: number }>
  getProject(type: ContentType, projectId: string, profileId: string | null): Promise<ProjectDetails>
  planInstall(type: InstanceContent, projectId: string, profileId: string, versionId?: string, world?: string): Promise<InstallPlan>
  /** world ist nur bei Datapacks nötig. Ohne versionId kommt die neueste passende Version. Eine andere Version ersetzt die installierte. */
  installContent(type: InstanceContent, projectId: string, profileId: string, world?: string, versionId?: string): Promise<string[]>
  installModpack(projectId: string, versionId?: string): Promise<Profile>
  listContent(type: InstanceContent, profileId: string, world?: string): Promise<InstalledContent[]>
  toggleContent(type: InstanceContent, profileId: string, file: string, world?: string): Promise<void>
  removeContent(type: InstanceContent, profileId: string, file: string, world?: string): Promise<void>
  /** Sucht die Dateien auf Modrinth. Dauert länger als listContent. */
  inspectContent(type: InstanceContent, profileId: string, world?: string): Promise<ContentInfo[]>
  checkContentUpdates(type: InstanceContent, profileId: string, world?: string): Promise<ContentUpdate[]>
  updateContent(type: InstanceContent, profileId: string, picks: UpdatePick[], world?: string): Promise<void>
  holdContent(type: InstanceContent, profileId: string, file: string, hold: boolean, world?: string): Promise<void>
  listWorlds(profileId: string): Promise<string[]>

  getSocials(): Promise<SocialsState>
  socialsEnable(): Promise<void>
  socialsReconnect(): Promise<void>
  socialsHistory(friendId: string): Promise<void>
  socialsRead(friendId: string): Promise<void>
  socialsTyping(friendId: string): Promise<void>
  socialsSend(friendId: string, text: string, image?: Uint8Array): Promise<void>
  socialsImage(id: string, key: string): Promise<string>
  socialsSkin(playerId: string): Promise<string | null>
  socialsTrust(friendId: string): Promise<void>
  socialsCode(friendId: string): Promise<string>
  socialsAdd(name: string): Promise<void>
  socialsAccept(id: string): Promise<void>
  socialsRemove(id: string): Promise<void>

  getSync(): Promise<SyncInfo>
  /** Schaltet den Abgleich ein. Entsteht dabei ein neuer Sync-Code, kommt er zurück. */
  syncOn(): Promise<string | null>
  /** Verbindet diesen PC mit einem vorhandenen Stand. */
  syncJoin(code: string): Promise<void>
  syncCode(): Promise<string>
  /** Schaltet den Abgleich nur auf diesem PC aus. */
  syncOff(): Promise<void>
  /** Sync-Code verloren: löscht den Stand auf dem Server, beginnt mit diesem PC neu und gibt den neuen Code zurück. */
  syncReset(): Promise<string>
  /** Löscht den Stand auf dem Server. */
  syncErase(): Promise<void>
  openSharedFolder(): Promise<void>

  /** Design für Launcher und Mods */
  getTheme(): Promise<Theme>
  setTheme(theme: Theme): Promise<void>

  getWardrobe(): Promise<WardrobeState>
  /** Holt Skin und Capes des Kontos von Mojang. */
  refreshWardrobe(): Promise<WardrobeState>
  addLook(name: string, skin: Uint8Array): Promise<WardrobeState>
  /** Fragt nach einer PNG-Datei. null = abgebrochen */
  pickLook(): Promise<WardrobeState | null>
  addLookOf(player: string): Promise<WardrobeState>
  updateLook(id: string, patch: LookPatch): Promise<WardrobeState>
  duplicateLook(id: string): Promise<WardrobeState>
  deleteLook(id: string): Promise<WardrobeState>
  wearLook(id: string): Promise<WardrobeState>

  getMedia(): Promise<Media | null>
  /** position in Sekunden, nur für seek */
  controlMedia(command: MediaCommand, position?: number): Promise<void>

  listNews(refresh?: boolean): Promise<NewsItem[]>

  linkDiscord(): Promise<Settings>
  unlinkDiscord(): Promise<Settings>

  getUpdateState(): Promise<UpdateState>
  checkForUpdate(): Promise<UpdateState>
  installUpdate(): Promise<void>
  cancelUpdate(): Promise<void>

  /** Meldet dem Ladescreen, dass die Oberfläche bereit ist */
  rendererReady(): Promise<void>
  openExternal(url: string): Promise<void>
  windowMinimize(): Promise<void>
  windowToggleMaximize(): Promise<void>
  windowClose(): Promise<void>
}

export const API_METHODS = [
  'getSystemInfo', 'getSettings', 'updateSettings',
  'listProfiles', 'createProfile', 'updateProfile', 'setFavorite', 'deleteProfile', 'openProfileFolder', 'pickImage', 'pickFolder',
  'listImports', 'discoverImports', 'pickImportFolder', 'importProfiles',
  'listNavira', 'installNavira', 'updateNavira',
  'listVersions', 'listLoaderVersions', 'installVersion',
  'launch', 'listServers', 'repair', 'cancelJob', 'stopGame', 'getGameStates',
  'listAccounts', 'login', 'cancelLogin', 'selectAccount', 'removeAccount',
  'listJava', 'pickJava',
  'getLogs', 'clearLogs', 'exportLogs', 'listCrashes', 'readCrash', 'listSessions',
  'searchContent', 'installContent', 'installModpack', 'listContent', 'toggleContent', 'removeContent', 'listWorlds',
  'getProject', 'planInstall', 'inspectContent', 'checkContentUpdates', 'updateContent', 'holdContent',
  'getSocials', 'socialsEnable', 'socialsReconnect', 'socialsHistory', 'socialsRead', 'socialsTyping', 'socialsSend',
  'socialsImage', 'socialsSkin', 'socialsTrust', 'socialsCode', 'socialsAdd', 'socialsAccept', 'socialsRemove',
  'getSync', 'syncOn', 'syncJoin', 'syncCode', 'syncOff', 'syncReset', 'syncErase', 'openSharedFolder', 'getTheme', 'setTheme',
  'getWardrobe', 'refreshWardrobe', 'addLook', 'pickLook', 'addLookOf', 'updateLook', 'duplicateLook', 'deleteLook', 'wearLook',
  'getMedia', 'controlMedia', 'listNews', 'linkDiscord', 'unlinkDiscord',
  'getUpdateState', 'checkForUpdate', 'installUpdate', 'cancelUpdate',
  'rendererReady', 'openExternal', 'windowMinimize', 'windowToggleMaximize', 'windowClose'
] as const satisfies readonly (keyof Api)[]

/** browser = wartet auf Microsoft, finishing = Xbox- und Minecraft-Profil werden geladen */
export type LoginPhase = 'browser' | 'finishing'

export interface Events {
  progress: Progress | null
  gameState: GameState
  logs: LogLine[]
  notice: Notice
  accounts: Account[]
  profiles: Profile[]
  navira: NaviraOffer[]
  maximized: boolean
  update: UpdateState
  boot: BootStatus
  loginPhase: LoginPhase
  socials: SocialsState
  sync: SyncInfo
  settings: Settings
  theme: Theme
  wardrobe: WardrobeState
  media: Media | null
}

export const EVENT_NAMES = [
  'progress', 'gameState', 'logs', 'notice', 'accounts', 'profiles', 'navira', 'maximized', 'update', 'boot', 'loginPhase', 'socials', 'sync', 'settings', 'theme', 'wardrobe', 'media'
] as const satisfies readonly (keyof Events)[]

export interface Bridge {
  api: Api
  on<K extends keyof Events>(event: K, handler: (payload: Events[K]) => void): () => void
}

export type IpcResult = { ok: true; data: unknown } | { ok: false; error: string }
