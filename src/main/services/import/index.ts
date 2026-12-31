import { createHash, randomUUID } from 'node:crypto'
import { readdir, rm } from 'node:fs/promises'
import { join, sep } from 'node:path'
import { t } from '../../../shared/i18n.ts'
import type { ImportCandidate, ImportPick, Profile } from '../../../shared/types.ts'
import { delay, type DownloadProgress } from '../../core/http.ts'
import { launcherLog } from '../../core/log.ts'
import { paths } from '../../core/paths.ts'
import { listLoaderVersions, pickLoaderVersion } from '../loaders.ts'
import { latestRelease, listVersions } from '../manifest.ts'
import { addProfile, listProfiles, newProfile } from '../profiles.ts'
import { totalRamMb } from '../settings.ts'
import { copyGameDir } from './copy.ts'
import { discover, otherDrives } from './discover.ts'
import { defaultPlaces, findAll, inspect, type Found } from './sources.ts'

const IMAGES = ['campfire', 'bridge', 'city', 'camp', 'coral', 'bamboo', 'autumn', 'dropper']
/** So viele übernommene Instanzen kommen gleich auf die Startseite. */
const PINNED = 3
/** Ohne Internet soll die Suche nicht hängen. */
const LATEST_WAIT_MS = 4000

/** Die Oberfläche nennt nur diese Kennungen, nie einen Pfad. */
const candidates = new Map<string, Found>()

const idOf = (f: Found): string => createHash('sha256').update(`${f.dir}|${f.name}|${f.mcVersion}|${f.loader}`.toLowerCase()).digest('hex').slice(0, 24)

const count = async (dir: string, fits: (name: string) => boolean): Promise<number> =>
  (await readdir(dir).catch((): string[] => [])).filter(fits).length

async function describe(list: Found[]): Promise<ImportCandidate[]> {
  const taken = new Set(listProfiles().map((p) => p.importedFrom))
  const own = list.filter((f) => !(f.dir + sep).startsWith(paths.root + sep)).map((f) => ({ ...f, id: idOf(f) }))
  const versions = new Set((await soon(listVersions(), [])).map((v) => v.id))
  // Manche alten Launcher kennen Versionen, die es bei Mojang nicht gibt. Dann wählt der Nutzer eine.
  for (const f of own) if (versions.size && !versions.has(f.mcVersion)) f.mcVersion = ''
  own.sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || a.name.localeCompare(b.name))
  return Promise.all(own.map(async ({ id, ...f }): Promise<ImportCandidate> => {
    candidates.set(id, f)
    return {
      id, launcher: f.launcher, name: f.name, mcVersion: f.mcVersion, guessed: !!f.guessed, loader: f.loader, lastPlayed: f.lastPlayed, imported: taken.has(id),
      mods: f.loader === 'vanilla' ? 0 : f.modFiles ? f.modFiles.length : await count(f.modsDir ?? join(f.dir, 'mods'), (n) => /\.jar(\.disabled)?$/i.test(n)),
      worlds: await count(join(f.dir, 'saves'), (n) => !n.startsWith('.'))
    }
  }))
}

const soon = <T>(work: Promise<T>, otherwise: T): Promise<T> => Promise.race([work.catch(() => otherwise), delay(LATEST_WAIT_MS).then(() => otherwise)])
const latest = (): Promise<string | null> => soon(latestRelease(), null)

/** Instanzen anderer Launcher auf diesem PC, zuletzt gespielte zuerst */
export const listImports = async (): Promise<ImportCandidate[]> => describe(await findAll(await latest(), undefined, (text) => launcherLog('WARN', text)))

let searching: Promise<ImportCandidate[]> | null = null

/** Alles, was die gezielte Suche nicht findet. Läuft sie schon, warten beide auf dasselbe Ergebnis. */
export function discoverImports(): Promise<ImportCandidate[]> {
  searching ??= (async () => {
    const places = defaultPlaces()
    const known = [...new Set([...candidates.values()].flatMap((f) => [f.dir, ...(f.modsDir ? [f.modsDir] : [])]))]
    const { list, complete } = await discover({ places, drives: otherDrives(places.platform), known, skip: [paths.root, ...['Nivra Launcher', 'Basalt Launcher'].map((n) => join(places.appData, n)), ...listProfiles().flatMap((p) => p.gameDir ?? [])] })
    if (!complete) launcherLog('INFO', t('Suche nach Instanzen nach einem Teil der Ordner beendet, sie dauerte zu lange.'))
    return describe(list)
  })().finally(() => { searching = null })
  return searching
}

/** Ein Ordner, den die Suche nicht kennt */
export async function inspectFolder(dir: string): Promise<ImportCandidate[]> {
  const list = await describe(await inspect(dir, await latest()))
  if (!list.length) throw new Error(t('In diesem Ordner steckt keine Instanz, die der Launcher erkennt. Wähle den Ordner der Instanz oder den mit allen Instanzen.'))
  return list
}

/** Gibt es genau diese Loader-Version nicht mehr, gilt die neueste. Ohne Internet bleibt die Angabe stehen. */
async function loaderVersion(f: Found): Promise<string | null> {
  if (f.loader === 'vanilla' || !f.loaderVersion) return null
  try {
    if (!(await listLoaderVersions(f.loader, f.mcVersion)).length) return f.loaderVersion
  } catch {
    return f.loaderVersion
  }
  return pickLoaderVersion(f.loader, f.mcVersion, f.loaderVersion).catch(() => null)
}

async function importOne(id: string, f: Found, favorite: boolean, index: number, signal: AbortSignal, report: (p: DownloadProgress) => void): Promise<Profile> {
  const profile = newProfile({
    name: f.name.trim().slice(0, 60) || f.mcVersion,
    subtitle: f.launcher ? t('Übernommen von {0}', f.launcher) : '',
    mcVersion: f.mcVersion,
    loader: f.loader,
    loaderVersion: await loaderVersion(f),
    ramMb: f.ramMb && Math.min(f.ramMb, Math.floor(totalRamMb() * 0.75)),
    image: `preset:${IMAGES[index % IMAGES.length]}`,
    gameDir: null,
    jvmArgs: f.jvmArgs,
    group: f.launcher || null,
    shared: null,
    server: null
  }, { id: randomUUID(), favorite, importedFrom: id, lastPlayed: f.lastPlayed, playTimeSec: Math.round(f.playTimeSec) })
  const dir = join(paths.instances, profile.id)
  try {
    await copyGameDir(f.dir, dir, f.loader, signal, report, f)
    return addProfile(profile)
  } catch (e) {
    // Der Ordner gehört nur dieser halben Kopie.
    await rm(dir, { recursive: true, force: true })
    throw e
  }
}

/** Kopiert Instanzen nacheinander herüber. Klappt eine nicht, geht es mit den übrigen weiter. */
export async function importProfiles(
  picks: ImportPick[], report: (stage: string, p?: DownloadProgress) => void, signal: AbortSignal
): Promise<{ done: Profile[]; failed: string[] }> {
  const picked = picks.flatMap(({ id, mcVersion }) => {
    const f = candidates.get(id)
    return f ? [[id, { ...f, mcVersion: (f.guessed || !f.mcVersion) && mcVersion ? String(mcVersion) : f.mcVersion }] as const] : []
  })
  if (!picked.length) throw new Error(t('Wähle zuerst mindestens eine Instanz aus.'))
  const done: Profile[] = []
  const failed: string[] = []
  const offset = listProfiles().length
  for (const [id, f] of picked) {
    const stage = t('{0} wird kopiert', f.name)
    report(stage)
    try {
      done.push(await importOne(id, f, done.length < PINNED, offset + done.length, signal, (p) => p.totalBytes > 0 && report(stage, p)))
    } catch (e) {
      // Was schon fertig ist, bleibt auch beim Abbrechen.
      if (signal.aborted) break
      launcherLog('ERROR', `${f.name}: ${(e as Error).message}`)
      failed.push(`${f.name}: ${(e as Error).message}`)
    }
  }
  if (!done.length) {
    signal.throwIfAborted()
    throw new Error(failed.join('\n'))
  }
  return { done, failed }
}
