import { safeStorage } from 'electron'
import { existsSync, mkdirSync, readFileSync, watch, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { THEMES, type Theme } from '../../shared/brand.ts'
import { t } from '../../shared/i18n.ts'
import { parseServer } from '../../shared/server.ts'
import type { Notice, Profile, ServerEntry, Settings, SyncInfo } from '../../shared/types.ts'
import { delay } from '../core/http.ts'
import { addSecret, launcherLog } from '../core/log.ts'
import { paths } from '../core/paths.ts'
import {
  applyOptions, changeShared, exportKeys, formatSyncCode, GameLink, harvestOptions, importKeys, loadSyncCode, loadSyncState, newSyncCode, parseSyncCode,
  readAllShared, readShared, saveSyncCode, saveSyncState, seedOptions, sharedDir, sharesOptions, SyncClient, syncKey, SyncServer, writeAllShared, type Values
} from '../naviracore/index.ts'
import { writeStartOptions } from './fast-options.ts'
import { readState } from './navira/files.ts'
import { gameDirOf, listProfiles } from './profiles.ts'
import { getSettings, updateSettings } from './settings.ts'
import { applyPacks, harvestPacks, type Packs } from './shared-packs.ts'
import { applyServers, harvestServers, readServers, sharedServers, type Server } from './shared-servers.ts'
import { CORE_SERVER } from './sync-config.ts'
import { activeUuid, joinMojang, keyFolder, reconnect } from './socials.ts'

/**
 * Anbindung an NaviraCORE: Abgleich zwischen PCs, gemeinsames Design und die Leitung zu laufenden Spielen.
 * Der Ordner naviracore/ ist eine Kopie von launcher/ aus https://github.com/allgame5/NaviraCORE. Änderungen gehören dorthin.
 */

const CHECK_MS = 60_000
/** Ein langsamer Server darf den Spielstart nicht aufhalten. */
const LAUNCH_WAIT_MS = 4000
/** Alles andere hängt am PC, etwa Arbeitsspeicher, Java oder Fenstergröße. */
const LAUNCHER_KEYS = ['language', 'minimizeOnLaunch', 'discordPresence', 'showSnapshots', 'fullscreen', 'socials', 'sharedOptions', 'sharedServers', 'sharedPacks', 'joinServer', 'serverAddress'] as const satisfies readonly (keyof Settings)[]
const LAUNCHER = 'launcher#'

interface Events {
  state(s: SyncInfo): void
  settings(s: Settings): void
  theme(a: Theme): void
  notice(n: Omit<Notice, 'id' | 'time'>): void
  playing(): boolean
}

let events: Events
let client: SyncClient | null = null
let account = ''
let askedFor = ''
const OFF = { status: 'off', remote: false, last: null } as const

/** Meldungen von NaviraCORE aus laufenden Spielen */
const link = new GameLink({
  joined: (mods) => launcherLog('INFO', t('Mit dem Spiel verbunden: {0}', Object.entries(mods).map(([id, v]) => `${id} ${v}`).join(', '))),
  changed: () => {
    events.theme(getTheme())
    pokeSync()
  }
})
export const gameEnv = (): Record<string, string> => link.env

export const getSync = (): SyncInfo => ({ ...(client?.state ?? { ...OFF, status: CORE_SERVER ? 'off' : 'unavailable' }), on: !!codeOf(account), paused: !!pausedCode(account) })

/** Der Code darf in keinem Log auftauchen. */
function codeOf(uuid: string): string | null {
  const code = loadSyncCode(uuid)
  if (code) {
    addSecret(code)
    addSecret(formatSyncCode(code))
  }
  return code
}

// ---------------------------------------------------------------- Ausgeschaltet, aber nicht vergessen

const pausedFile = (): string => join(paths.config, 'sync-paused.bin')
let paused: Record<string, string> | null = null

function loadPaused(): Record<string, string> {
  try {
    return (paused ??= JSON.parse(safeStorage.decryptString(readFileSync(pausedFile()))) as Record<string, string>)
  } catch {
    return (paused = {})
  }
}

function pausedCode(uuid: string): string | null {
  return (uuid && loadPaused()[uuid]) || null
}

/** Verschlüsselt über das Betriebssystem. Geht das nicht, muss der Code beim Einschalten eben eingegeben werden. */
function pauseCode(uuid: string, code: string | null): void {
  const { [uuid]: before, ...rest } = loadPaused()
  if (!before && !code) return
  paused = code && safeStorage.isEncryptionAvailable() ? { ...rest, [uuid]: code } : rest
  if (safeStorage.isEncryptionAvailable()) writeFileSync(pausedFile(), safeStorage.encryptString(JSON.stringify(paused)))
}

// ---------------------------------------------------------------- Werte auf diesem PC

function socialsKeys(uuid: string): Values {
  try {
    return exportKeys(keyFolder(uuid))
  } catch (e) {
    launcherLog('WARN', `Sync: ${(e as Error).message}`)
    return {}
  }
}

function readLocal(uuid: string): Values {
  const settings = getSettings()
  return {
    ...readAllShared(),
    ...socialsKeys(uuid),
    ...Object.fromEntries(LAUNCHER_KEYS.map((k) => [LAUNCHER + k, settings[k]]))
  }
}

function writeLocal(uuid: string, values: Values): string[] {
  const rest = Object.fromEntries(Object.entries(values).filter(([id]) => id.includes('.json#')))
  const held = writeAllShared(rest)
  const launcher: Partial<Settings> = {}
  const socials: Values = {}
  for (const [id, v] of Object.entries(values)) {
    if (id in rest) continue
    const key = LAUNCHER_KEYS.find((k) => LAUNCHER + k === id)
    if (key && typeof v === typeof getSettings()[key]) Object.assign(launcher, { [key]: v })
    else if (id.startsWith('socials#')) socials[id] = v
    // Werte einer neueren Launcher-Version bleiben unangetastet im gemeinsamen Stand.
    else held.push(id)
  }
  if (Object.keys(launcher).length) events.settings(updateSettings(launcher))
  if (Object.keys(socials).length) {
    // Die Mod liest ihren Schlüssel nur beim Start. Ein Wechsel mitten im Spiel würde sie durcheinanderbringen.
    if (events.playing()) held.push(...Object.keys(socials))
    else {
      try {
        if (importKeys(keyFolder(uuid), socials)) reconnect()
      } catch (e) {
        launcherLog('WARN', `Sync: ${(e as Error).message}`)
        held.push(...Object.keys(socials))
      }
    }
  }
  return held
}

// ---------------------------------------------------------------- Verbindung

export function initSync(e: Events): void {
  events = e
  setInterval(pokeSync, CHECK_MS).unref()
  link.start().catch((err: Error) => launcherLog('WARN', `NaviraCORE: ${err.message}`))
  watchFolder()
}

export const pokeSync = (): void => client?.poke()

// ---------------------------------------------------------------- Aussehen

export function getTheme(): Theme {
  const { theme } = readShared('design.json')
  return typeof theme === 'string' && Object.hasOwn(THEMES, theme) ? (theme as Theme) : 'winter'
}

export function setTheme(theme: Theme): void {
  if (!Object.hasOwn(THEMES, theme)) throw new Error(t('Dieses Design gibt es nicht.'))
  changeShared('design.json', { theme })
  events.theme(theme)
  pokeSync()
}

/** Verbindet oder trennt, je nach Anmeldung. */
export function startSync(): void {
  const uuid = activeUuid()
  if (uuid === account) return
  client?.close()
  client = null
  account = uuid
  if (!uuid || !CORE_SERVER) return events.state(getSync())
  client = new SyncClient({
    server: new SyncServer(CORE_SERVER),
    uuid,
    login: (serverId) => joinMojang(serverId, !!process.env.NAVIRA_CORE_SERVER?.startsWith('localhost')),
    key: () => {
      const code = codeOf(uuid)
      return code ? syncKey(code, uuid) : null
    },
    load: loadSyncState,
    save: saveSyncState,
    readLocal: () => readLocal(uuid),
    writeLocal: (values) => writeLocal(uuid, values),
    state: () => {
      const s = getSync()
      events.state(s)
      if (s.status !== 'setup' || !s.remote || s.paused || askedFor === uuid) return
      askedFor = uuid
      events.notice({ kind: 'info', title: t('Deine Einstellungen liegen bereit'), body: t('Gib unter Einstellungen → Sync deinen Sync-Code ein, dann ist hier alles wie auf deinem anderen PC.') })
    },
    erased: () => {
      saveSyncCode(uuid, null, CORE_SERVER)
      pauseCode(uuid, null)
      askedFor = uuid
      events.notice({ kind: 'info', title: t('Sync ist aus'), body: t('Die Daten auf dem Server wurden gelöscht. Auf diesem PC bleibt alles, wie es ist.') })
      void client?.run()
    },
    warn: (text) => launcherLog('WARN', `Sync: ${text}`)
  })
  client.connect()
}

/** Bemerkt sofort, wenn eine Mod etwas in den gemeinsamen Ordner schreibt. */
function watchFolder(): void {
  const changed = (): void => {
    events.theme(getTheme())
    pokeSync()
  }
  try {
    mkdirSync(join(sharedDir(), 'mods'), { recursive: true })
    for (const dir of [sharedDir(), join(sharedDir(), 'mods')]) watch(dir, changed).on('error', () => {})
  } catch (e) {
    // Ohne Beobachtung greift die Prüfung jede Minute.
    launcherLog('WARN', `Sync: ${(e as Error).message}`)
  }
}

function connected(): SyncClient {
  if (!client?.connected) throw new Error(t('Der Sync-Server ist gerade nicht erreichbar.'))
  return client
}

/** Schaltet ein: mit dem hier schon bekannten Code oder, wenn auf dem Server noch nichts liegt, mit einem neuen. */
export async function turnOn(): Promise<string | null> {
  const c = connected()
  const paused = pausedCode(account)
  if (paused) {
    saveSyncCode(account, paused, CORE_SERVER)
    pauseCode(account, null)
    await c.run()
    return null
  }
  if (c.remote.rev > 0) throw new Error(t('Auf dem Server liegen schon deine Einstellungen. Gib den Sync-Code von deinem anderen PC ein.'))
  return create(c)
}

async function create(c: SyncClient): Promise<string> {
  const code = newSyncCode()
  saveSyncCode(account, code, CORE_SERVER)
  await c.run()
  return formatSyncCode(code)
}

export async function joinSync(input: string): Promise<void> {
  const c = connected()
  const code = parseSyncCode(input)
  if (!code) throw new Error(t('Der Sync-Code ist nicht vollständig oder enthält einen Tippfehler.'))
  if (syncKey(code, account).kid !== c.remote.kid) throw new Error(t('Dieser Sync-Code gehört nicht zu diesem Minecraft-Account.'))
  saveSyncCode(account, code, CORE_SERVER)
  pauseCode(account, null)
  await c.run()
}

export function showCode(): string {
  const code = codeOf(account)
  if (!code) throw new Error(t('Auf diesem PC ist kein Sync-Code gespeichert.'))
  return formatSyncCode(code)
}

/** Der Code bleibt hier gespeichert, damit Einschalten später ohne Eingabe geht. */
export async function turnOff(): Promise<void> {
  pauseCode(account, codeOf(account))
  await forget()
}

async function forget(): Promise<void> {
  saveSyncCode(account, null, CORE_SERVER)
  saveSyncState(null)
  await client?.run()
}

export async function eraseSync(): Promise<void> {
  await connected().erase()
  pauseCode(account, null)
  await forget()
}

export async function resetSync(): Promise<string> {
  await eraseSync()
  return create(connected())
}

/** Ein neuer Schlüssel würde den vorhandenen verdrängen, der noch auf den Sync-Code wartet. */
export function assertNoWaitingKey(): void {
  if (client?.state.remote && !codeOf(account)) {
    throw new Error(t('Du hast schon einen Schlüssel auf einem anderen PC. Schalte zuerst unter Einstellungen → Sync den Abgleich ein.'))
  }
}

// ---------------------------------------------------------------- Minecraft

/** Modpacks bringen eigene Einstellungen mit, eigene Spielordner gehören dem Nutzer. */
const joins = (p: Profile): boolean => !p.gameDir && (p.shared ?? !p.pack)
const shares = (p: Profile): boolean => getSettings().sharedOptions && joins(p) && sharesOptions(p.mcVersion)
const sharesServers = (p: Profile): boolean => getSettings().sharedServers && joins(p)
/** Übernommene Instanzen bringen oft Dutzende Packs mit, die sonst überall auftauchen würden. */
const sharesPacks = (p: Profile): boolean => getSettings().sharedPacks && joins(p) && (p.shared === true || !p.importedFrom)

/** Stand beim letzten Start. Der Unterschied danach ist das, was in dieser Instanz geändert wurde. */
interface SharedMemory { servers?: Server[]; packs?: Packs }
const memoryFile = (dir: string): string => join(dir, '.navira-shared.json')

function loadMemory(dir: string): SharedMemory {
  try {
    return JSON.parse(readFileSync(memoryFile(dir), 'utf8')) as SharedMemory
  } catch {
    return {}
  }
}

/** Serverliste und Packs: erst Änderungen dieser Instanz einsammeln, vor dem Start auch den gemeinsamen Stand hineinlegen */
function shareData(p: Profile, starting: boolean): void {
  const dir = gameDirOf(p)
  const memory = loadMemory(dir)
  const next = { ...memory }
  if (sharesServers(p)) {
    careful(() => {
      harvestServers(dir, memory.servers)
      if (starting) next.servers = applyServers(dir)
    })
  }
  if (sharesPacks(p)) {
    careful(() => {
      harvestPacks(dir, memory.packs)
      if (starting) next.packs = applyPacks(dir, memory.packs)
    })
  }
  if (starting) careful(() => writeFileSync(memoryFile(dir), JSON.stringify(next)))
}

const careful = (work: () => void): void => {
  try {
    work()
  } catch (e) {
    launcherLog('WARN', t('Minecraft-Einstellungen nicht abgeglichen: {0}', (e as Error).message))
  }
}

/** Macht die Tasten und Einstellungen der ersten passenden Instanz zu denen für alle. */
export function adoptOptions(profiles: Profile[]): void {
  const from = profiles.find((p) => shares(p) && existsSync(join(gameDirOf(p), 'options.txt')))
  if (!from) return
  careful(() => {
    // Gegenüber einem leeren Stand gilt jede Einstellung als geändert.
    writeFileSync(join(gameDirOf(from), '.navira-options.json'), '{}')
    harvestOptions(gameDirOf(from))
  })
  pokeSync()
}

export async function beforeGame(profile: Profile): Promise<void> {
  if (client?.connected) await Promise.race([client.run(), delay(LAUNCH_WAIT_MS)])
  shareData(profile, true)
  const dir = gameDirOf(profile)
  const preset = profile.navira ? (await readState(dir)).options : undefined
  if (!shares(profile)) return careful(() => { if (preset) writeStartOptions(dir, profile.mcVersion, preset) })
  careful(() => {
    harvestOptions(dir)
    const recent = listProfiles().filter(shares).sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))
    recent.some((p) => seedOptions(gameDirOf(p)))
    writeStartOptions(dir, profile.mcVersion, preset)
    applyOptions(dir)
  })
}

/** Gemeinsame Serverliste und die der Instanzen, ohne Farbcodes in den Namen */
export function listServers(profiles: Profile[]): ServerEntry[] {
  const all = [...(getSettings().sharedServers ? sharedServers() : []), ...profiles.flatMap((p) => {
    try {
      return readServers(gameDirOf(p))
    } catch {
      return []
    }
  })]
  const valid = all.flatMap((s) => { const at = parseServer(s.ip); return at ? [{ name: s.name.replace(/§./g, '').trim() || at.address, address: at.address }] : [] })
  return [...new Map(valid.reverse().map((s) => [s.address.toLowerCase(), s])).values()].reverse()
}

export function afterGame(profile: Profile): void {
  shareData(profile, false)
  if (shares(profile)) careful(() => harvestOptions(gameDirOf(profile)))
  pokeSync()
}
