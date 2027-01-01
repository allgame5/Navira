import { spawn, type ChildProcess } from 'node:child_process'
import type { GameState, ImportPick, InstanceContent, Notice, Profile, Progress, UpdatePick } from '../../shared/types.ts'
import { createLogParser, launcherLog, log } from '../core/log.ts'
import type { PlayInfo } from '../core/presence.ts'
import { activeSession } from './accounts.ts'
import { buildCommand } from './command.ts'
import { updateContent as applyUpdates } from './content.ts'
import { listCrashes } from './crashes.ts'
import { importProfiles } from './import/index.ts'
import { install, type InstallRequest, type Installation } from './installer.ts'
import { windowlessJava } from './java.ts'
import { joinArguments } from './join.ts'
import { installModpack } from './modpack.ts'
import { installNavira, updateNavira } from './navira/index.ts'
import { gameDirOf, getProfile, recordSession } from './profiles.ts'
import { clampRam, getSettings } from './settings.ts'
import { adoptOptions, afterGame, beforeGame, gameEnv } from './sync.ts'
import { t } from '../../shared/i18n.ts'
import { parseServer, serverFor } from '../../shared/server.ts'

export interface GameEvents {
  progress(p: Progress | null): void
  state(s: GameState): void
  notice(n: Omit<Notice, 'id' | 'time'>): void
  profilesChanged(): void
}

let events: GameEvents
let job: { key: string; abort: AbortController; launching: PlayInfo | null } | null = null
const running = new Map<string, { profile: Profile; child: ChildProcess; startedAt: number; stopped: boolean }>()

export const initGame = (e: GameEvents): void => void (events = e)

export const runningCount = (): number => running.size

export const getGameStates = (): GameState[] => [
  ...[...running].map(([key, r]): GameState => ({ key, status: 'running', startedAt: r.startedAt })),
  ...(job && !running.has(job.key) ? [{ key: job.key, status: 'preparing' } as const] : [])
]

/** Das zuletzt gestartete Spiel, auch während es noch startet. Reparaturen und reine Downloads zählen nicht. */
export const currentPlay = (): PlayInfo | null => {
  const latest = [...running.values()].at(-1)
  return latest ? { profile: latest.profile, since: latest.startedAt } : (job?.launching ?? null)
}

export const cancelJob = (): void => job?.abort.abort()

/** Meldet Fortschritt höchstens zehnmal pro Sekunde und berechnet die Geschwindigkeit. */
function progressReporter(key: string) {
  let last = { time: 0, stage: '' }
  let window = { time: Date.now(), bytes: 0 }
  let speed = 0
  return (stage: string, p?: { doneBytes: number; totalBytes: number }): void => {
    const now = Date.now()
    if (stage === last.stage && now - last.time < 100) return
    if (stage !== last.stage) launcherLog('INFO', stage)
    last = { time: now, stage }
    if (p && now - window.time >= 1000) {
      speed = Math.max(0, ((p.doneBytes - window.bytes) * 1000) / (now - window.time))
      window = { time: now, bytes: p.doneBytes }
    }
    events.progress({
      key,
      stage,
      percent: p?.totalBytes ? Math.min(100, (p.doneBytes / p.totalBytes) * 100) : 0,
      doneBytes: p?.doneBytes ?? 0,
      totalBytes: p?.totalBytes ?? 0,
      bytesPerSec: p ? speed : 0
    })
  }
}

/** Es läuft immer nur ein Vorgang, damit sich zwei Downloads nicht dieselben Dateien überschreiben. */
async function exclusive<T>(key: string, fn: (signal: AbortSignal) => Promise<T>, launching: PlayInfo | null = null): Promise<T> {
  if (job) throw new Error(t('Es läuft bereits ein Download oder Start. Warte kurz oder brich ihn ab.'))
  const abort = new AbortController()
  job = { key, abort, launching }
  events.state({ key, status: 'preparing' })
  try {
    return await fn(abort.signal)
  } catch (e) {
    if (abort.signal.aborted) throw new Error(t('Abgebrochen.'), { cause: e })
    launcherLog('ERROR', (e as Error).message)
    throw e
  } finally {
    job = null
    events.progress(null)
    const run = running.get(key)
    events.state(run ? { key, status: 'running', startedAt: run.startedAt } : { key, status: 'idle' })
  }
}

const requestFor = (p: Profile): InstallRequest => ({
  mcVersion: p.mcVersion,
  loader: p.loader,
  loaderVersion: p.loaderVersion,
  javaPath: getSettings().javaPath,
  gameDir: gameDirOf(p)
})

export const installVersion = (mcVersion: string): Promise<void> => {
  const key = `version:${mcVersion}`
  return exclusive(key, async (signal) => {
    await install({ mcVersion, loader: 'vanilla', loaderVersion: null, javaPath: getSettings().javaPath }, progressReporter(key), signal)
    events.notice({ kind: 'success', title: t('Minecraft {0} ist installiert', mcVersion), body: t('Du kannst die Version jetzt in einer Instanz nutzen.') })
  })
}

export const installPack = (projectId: string, versionId?: string): Promise<Profile> => {
  const key = `pack:${projectId}`
  return exclusive(key, async (signal) => {
    const profile = await installModpack(projectId, progressReporter(key), signal, versionId)
    events.profilesChanged()
    events.notice({ kind: 'success', title: t('{0} ist installiert', profile.name), body: t('Du findest das Modpack unter Instanzen. Minecraft wird beim ersten Start geladen.') })
    return profile
  })
}

export function assertNotRunning(id: string): void {
  if (getGameStates().some((s) => s.key === id)) throw new Error(t('Die Instanz wird gerade benutzt.'))
}

/** Aktualisiert Mods und andere Inhalte. Währenddessen kann die Instanz nicht starten. */
export const updateContent = async (
  type: InstanceContent, id: string, picks: UpdatePick[], world: string | undefined, discard: (path: string) => Promise<void>
): Promise<void> => {
  assertNotRunning(id)
  const profile = getProfile(id)
  await exclusive(id, async (signal) => {
    const report = progressReporter(id)
    const stage = t('Updates werden geladen')
    report(stage)
    await applyUpdates(type, profile, picks, world, { signal, discard, onProgress: (x) => report(stage, x) })
    events.notice({ kind: 'success', title: picks.length === 1 ? t('1 Update installiert') : t('{0} Updates installiert', picks.length), body: t('Für {0}.', profile.name) })
  })
}

export const importInstances = (picks: ImportPick[], takeOptions: boolean): Promise<Profile[]> =>
  exclusive('import', async (signal) => {
    const { done, failed } = await importProfiles(picks, progressReporter('import'), signal)
    if (takeOptions) adoptOptions(done)
    events.profilesChanged()
    if (failed.length) events.notice({ kind: 'error', title: t('Nicht alles übernommen'), body: failed.join('\n') })
    const [first] = done
    events.notice({
      kind: 'success', title: done.length === 1 ? t('{0} ist übernommen', first!.name) : t('{0} Instanzen übernommen', done.length),
      body: t('Im anderen Launcher bleibt alles, wie es ist. Minecraft wird beim ersten Start geladen.')
    })
    return done
  })

export const installInstance = (id: string): Promise<Profile> => {
  const key = `navira:${id}`
  return exclusive(key, async (signal) => {
    const profile = await installNavira(id, progressReporter(key), signal)
    events.profilesChanged()
    events.notice({ kind: 'success', title: t('{0} ist installiert', profile.name), body: t('Minecraft wird beim ersten Start geladen.') })
    return profile
  })
}

export const updateInstance = (id: string): Promise<void> => {
  const profile = getProfile(id)
  // Unter Windows sind die Mods eines laufenden Spiels gesperrt.
  if (running.has(id)) return Promise.reject(new Error(t('{0} läuft bereits.', profile.name)))
  return exclusive(id, (signal) => updateNavira(profile, progressReporter(id), signal))
}

export const repair = (id: string): Promise<void> => {
  const profile = getProfile(id)
  return exclusive(id, async (signal) => {
    await install({ ...requestFor(profile), fullCheck: true }, progressReporter(id), signal)
    events.notice({ kind: 'success', title: t('{0} ist geprüft', profile.name), body: t('Alle Dateien stimmen mit ihren Prüfsummen überein.') })
  })
}

/** server: Adresse, leer = Hauptmenü, ohne Angabe wie eingestellt */
export const launch = (id: string, server?: string): Promise<void> => {
  const profile = getProfile(id)
  const target = server ?? serverFor(profile, getSettings())
  if (server && !parseServer(server)) return Promise.reject(new Error(t('Das ist keine gültige Serveradresse.')))
  if (running.has(id)) return Promise.reject(new Error(t('{0} läuft bereits.', profile.name)))
  return exclusive(id, async (signal) => {
    const report = progressReporter(id)
    report(t('Anmeldung wird geprüft'))
    await activeSession()
    const installation = await install(requestFor(profile), report, signal)
    if (profile.navira) {
      report(t('Navira-Mods werden geprüft'))
      await updateNavira(profile, report, signal)
    }
    const join = target ? await joinArguments(installation.version, target) : []
    if (!join) {
      const text = t('Minecraft {0} kann nicht direkt einem Server beitreten.', profile.mcVersion)
      if (server) throw new Error(text)
      launcherLog('WARN', text)
    }
    report(t('Einstellungen werden abgeglichen'))
    await beforeGame(profile)
    // Nach einem langen Download erneut holen, damit das Token beim Start sicher gültig ist.
    const session = await activeSession()
    signal.throwIfAborted()
    report(t('Minecraft wird gestartet'))
    await start(profile, installation, session, join ?? [])
  }, { profile, since: Date.now() })
}

async function start(profile: Profile, installation: Installation, session: Awaited<ReturnType<typeof activeSession>>, join: string[]): Promise<void> {
  const settings = getSettings()
  const gameDir = gameDirOf(profile)
  const { jvm, mainClass, game } = buildCommand(installation, session, {
    gameDir,
    ramMb: clampRam(profile.ramMb ?? settings.ramMb),
    jvmArgs: profile.jvmArgs,
    width: settings.width,
    height: settings.height,
    fullscreen: settings.fullscreen
  })
  const child = spawn(windowlessJava(installation.javaPath), [...jvm, mainClass, ...game, ...join], {
    cwd: gameDir,
    env: { ...process.env, ...gameEnv() },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  await new Promise<void>((resolve, reject) => {
    child.once('spawn', resolve)
    child.once('error', (e) => reject(new Error(t('Java konnte nicht gestartet werden: {0}', e.message))))
  })

  const startedAt = Date.now()
  running.set(profile.id, { profile, child, startedAt, stopped: false })
  launcherLog('INFO', t('{0} gestartet ({1}, PID {2})', profile.name, installation.version.id, child.pid))

  const streams = [
    [child.stdout!, createLogParser((e) => log({ ...e, profileId: profile.id }))],
    [child.stderr!, createLogParser((e) => log({ ...e, profileId: profile.id }), 'ERROR')]
  ] as const
  for (const [stream, parser] of streams) {
    stream.setEncoding('utf8').on('data', (c: string) => parser.push(c))
  }
  child.on('error', (e) => launcherLog('ERROR', e.message))
  child.once('close', (code) => {
    streams.forEach(([, parser]) => parser.end())
    void finish(profile, startedAt, code).catch((e) => launcherLog('ERROR', t('Spielende nicht erfasst: {0}', e.message)))
  })
}

async function finish(profile: Profile, startedAt: number, code: number | null): Promise<void> {
  const stopped = running.get(profile.id)?.stopped ?? false
  running.delete(profile.id)
  afterGame(profile)
  const crashed = code !== 0 && !stopped
  launcherLog(crashed ? 'ERROR' : 'INFO', t('{0} beendet (Code {1})', profile.name, code ?? 'unbekannt'))
  recordSession({
    profileId: profile.id,
    profileName: profile.name,
    version: profile.mcVersion,
    start: startedAt,
    durationSec: Math.round((Date.now() - startedAt) / 1000),
    crashed
  })
  events.profilesChanged()
  events.state({ key: profile.id, status: 'idle' })
  if (crashed) {
    const report = (await listCrashes()).find((c) => c.profileId === profile.id && c.time >= startedAt)
    events.notice({
      kind: 'error',
      title: t('{0} ist abgestürzt', profile.name),
      body: report ? t('{0}. Details unter Stats → Abstürze.', report.title) : t('Beendet mit Code {0}. Details unter Stats → Konsole.', code)
    })
  }
}

export function stopGame(id: string): void {
  const run = running.get(id)
  if (!run) return
  run.stopped = true
  run.child.kill()
}
