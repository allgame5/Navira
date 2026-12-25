export type Loader = 'vanilla' | 'fabric'

export interface Profile {
  id: string
  name: string
  subtitle: string
  mcVersion: string
  loader: Loader
  /** null = immer die neueste stabile Fabric-Version */
  fabricVersion: string | null
  /** null = globaler Standardwert aus den Einstellungen */
  ramMb: number | null
  /** "preset:<name>" (mitgeliefert) oder "file:<datei>" (eigenes Bild) */
  image: string
  /** null = eigener Ordner unter instances/<id> */
  gameDir: string | null
  jvmArgs: string
  createdAt: number
  lastPlayed: number | null
  playTimeSec: number
}

export type ProfileInput = Pick<
  Profile,
  'name' | 'subtitle' | 'mcVersion' | 'loader' | 'fabricVersion' | 'ramMb' | 'image' | 'gameDir' | 'jvmArgs'
>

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
  activeProfileId: string | null
  lastSeenRelease: string | null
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
  fabric: boolean
}

export interface FabricLoader {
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
  /** Profil-ID oder "version:<id>" bei reiner Installation */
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
  kind: 'info' | 'success' | 'error'
  title: string
  body: string
  time: number
}

export interface ModHit {
  id: string
  title: string
  description: string
  author: string
  downloads: number
  iconUrl: string | null
}

export interface InstalledMod {
  file: string
  title: string
  projectId: string | null
  enabled: boolean
  size: number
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
  deleteProfile(id: string, trashFiles: boolean): Promise<void>
  openProfileFolder(id: string): Promise<void>
  pickImage(): Promise<string | null>
  pickFolder(): Promise<string | null>

  listVersions(refresh?: boolean): Promise<McVersion[]>
  listFabricLoaders(mcVersion: string): Promise<FabricLoader[]>
  installVersion(mcVersion: string): Promise<void>

  launch(profileId: string): Promise<void>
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

  searchMods(query: string, profileId: string, offset: number): Promise<{ hits: ModHit[]; total: number }>
  installMod(projectId: string, profileId: string): Promise<string[]>
  listMods(profileId: string): Promise<InstalledMod[]>
  toggleMod(profileId: string, file: string): Promise<void>
  removeMod(profileId: string, file: string): Promise<void>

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
  'listProfiles', 'createProfile', 'updateProfile', 'deleteProfile', 'openProfileFolder', 'pickImage', 'pickFolder',
  'listVersions', 'listFabricLoaders', 'installVersion',
  'launch', 'repair', 'cancelJob', 'stopGame', 'getGameStates',
  'listAccounts', 'login', 'cancelLogin', 'selectAccount', 'removeAccount',
  'listJava', 'pickJava',
  'getLogs', 'clearLogs', 'exportLogs', 'listCrashes', 'readCrash', 'listSessions',
  'searchMods', 'installMod', 'listMods', 'toggleMod', 'removeMod',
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
  maximized: boolean
  update: UpdateState
  boot: BootStatus
  loginPhase: LoginPhase
}

export const EVENT_NAMES = [
  'progress', 'gameState', 'logs', 'notice', 'accounts', 'profiles', 'maximized', 'update', 'boot', 'loginPhase'
] as const satisfies readonly (keyof Events)[]

export interface Bridge {
  api: Api
  on<K extends keyof Events>(event: K, handler: (payload: Events[K]) => void): () => void
}

export type IpcResult = { ok: true; data: unknown } | { ok: false; error: string }
