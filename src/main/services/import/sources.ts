import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { copyFile, mkdtemp, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join } from 'node:path'
import type { Loader } from '../../../shared/types.ts'

/** Instanz eines anderen Launchers. Gelesen wird nur, dort ändert sich nichts. */
export interface Found {
  launcher: string
  name: string
  /** Spielordner mit mods, saves, options.txt … */
  dir: string
  mcVersion: string
  loader: Loader
  loaderVersion: string | null
  ramMb: number | null
  jvmArgs: string
  lastPlayed: number | null
  playTimeSec: number
}

type Json = Record<string, any>
type Core = Pick<Found, 'name' | 'dir' | 'mcVersion' | 'loader' | 'loaderVersion'>

const found = (launcher: string, core: Core, extra: Partial<Found> = {}): Found => ({
  launcher, ramMb: null, jvmArgs: '', lastPlayed: null, playTimeSec: 0, ...core, ...extra
})

const readJson = (...path: string[]): Json | null => {
  try {
    return JSON.parse(readFileSync(join(...path), 'utf8').replace(/^\uFEFF/, '')) as Json
  } catch {
    return null
  }
}

const isDir = (path: string): boolean => {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

const subfolders = (dir: string): string[] => {
  try {
    return readdirSync(dir).map((name) => join(dir, name)).filter(isDir)
  } catch {
    return []
  }
}

/** Sekunden, Millisekunden oder Datum. Manche Launcher schreiben 1970, wenn nie gespielt wurde. */
function time(value: unknown): number | null {
  const n = typeof value === 'string' && !/^\d+$/.test(value) ? Date.parse(value) : Number(value)
  const ms = n < 1e11 ? n * 1000 : n
  return ms > Date.UTC(2009, 0) ? ms : null
}

const loaderOf = (text: string): Loader =>
  /neoforge/i.test(text) ? 'neoforge' : /quilt/i.test(text) ? 'quilt' : /fabric/i.test(text) ? 'fabric' : /forge/i.test(text) ? 'forge' : 'vanilla'

/** Den Speicher stellt der Launcher selbst ein. */
const cleanArgs = (args: unknown): string => String(args ?? '').split(/\s+/).filter((a) => a && !/^-Xm[sxn]/.test(a)).join(' ')

// ---------------------------------------------------------------- Prism, PolyMC und MultiMC

const COMPONENTS: Record<string, Loader> = {
  'net.fabricmc.fabric-loader': 'fabric', 'org.quiltmc.quilt-loader': 'quilt', 'net.minecraftforge': 'forge', 'net.neoforged': 'neoforge'
}

export function readIni(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of text.split(/\r?\n/)) {
    const at = line.indexOf('=')
    if (at < 1 || line.startsWith('[')) continue
    const value = line.slice(at + 1).trim().replace(/^"(.*)"$/, '$1')
    out[line.slice(0, at).trim()] = value
      .replace(/\\(?:x([0-9a-f]{1,4})|(.))/gi, (_, hex: string | undefined, c: string) => (hex ? String.fromCharCode(parseInt(hex, 16)) : c === 'n' ? '\n' : c === 't' ? '\t' : c))
  }
  return out
}

function prism(dir: string, launcher = 'Prism Launcher'): Found | null {
  const components = readJson(dir, 'mmc-pack.json')?.components as Json[] | undefined
  const mcVersion = components?.find((c) => c.uid === 'net.minecraft')?.version
  if (!components || !mcVersion) return null
  const mod = components.find((c) => c.uid in COMPONENTS)
  let cfg: Record<string, string> = {}
  try {
    cfg = readIni(readFileSync(join(dir, 'instance.cfg'), 'utf8'))
  } catch { /* der Name kommt dann vom Ordner */ }
  const gameDir = [join(dir, 'minecraft'), join(dir, '.minecraft')].find(isDir)
  if (!gameDir) return null
  return found(launcher, {
    name: cfg.name || basename(dir), dir: gameDir, mcVersion, loader: mod ? COMPONENTS[mod.uid]! : 'vanilla', loaderVersion: mod?.version ?? null
  }, {
    ramMb: cfg.OverrideMemory === 'true' ? Number(cfg.MaxMemAlloc) || null : null,
    jvmArgs: cfg.OverrideJavaArgs === 'true' ? cleanArgs(cfg.JvmArgs) : '',
    lastPlayed: time(cfg.lastLaunchTime),
    playTimeSec: Number(cfg.totalTimePlayed) || 0
  })
}

function prismRoot(root: string, launcher: string): Found[] {
  const cfg = ['prismlauncher.cfg', 'polymc.cfg', 'multimc.cfg'].map((f) => join(root, f)).find(existsSync)
  const custom = cfg ? readIni(readFileSync(cfg, 'utf8')).InstanceDir : undefined
  const dir = custom ? (isAbsolute(custom) ? custom : join(root, custom)) : join(root, 'instances')
  return subfolders(dir).flatMap((d) => prism(d, launcher) ?? [])
}

// ---------------------------------------------------------------- CurseForge

function curseforge(dir: string): Found | null {
  const o = readJson(dir, 'minecraftinstance.json')
  const mcVersion = o?.gameVersion || o?.baseModLoader?.minecraftVersion
  if (!o || !mcVersion) return null
  const id = String(o.baseModLoader?.name ?? '')
  const loader = loaderOf(id)
  // „forge-47.2.0“, „neoforge-21.1.95“, „fabric-0.16.9-1.21.4“
  const version = id.replace(/^[a-z]+-/i, '').replace(`-${mcVersion}`, '')
  return found('CurseForge', { name: o.name || basename(dir), dir, mcVersion, loader, loaderVersion: loader === 'vanilla' ? null : version || null }, {
    ramMb: o.isMemoryOverride ? Number(o.allocatedMemory) || null : null, lastPlayed: time(o.lastPlayed)
  })
}

// ---------------------------------------------------------------- ATLauncher

function atlauncher(dir: string): Found | null {
  const o = readJson(dir, 'instance.json')
  if (!o?.launcher || typeof o.id !== 'string') return null
  const { name, loaderVersion: l, maximumMemory, javaArguments } = o.launcher as Json
  const loader = loaderOf(String(l?.type ?? ''))
  return found('ATLauncher', { name: name || basename(dir), dir, mcVersion: o.id, loader, loaderVersion: loader === 'vanilla' ? null : (l?.version ?? null) }, {
    ramMb: Number(maximumMemory) || null, jvmArgs: cleanArgs(javaArguments), lastPlayed: time(o.launcher.lastPlayed)
  })
}

// ---------------------------------------------------------------- Modrinth App

/** Die App speichert ihre Instanzen in einer SQLite-Datenbank. Gelesen wird eine Kopie, denn die App kann gerade offen sein. */
async function modrinth(root: string): Promise<Found[]> {
  const db = join(root, 'app.db')
  const sqlite = process.getBuiltinModule('node:sqlite')
  if (!existsSync(db) || !sqlite) return []
  const temp = await mkdtemp(join(tmpdir(), 'navira-import-'))
  try {
    for (const end of ['', '-wal']) if (existsSync(db + end)) await copyFile(db + end, join(temp, `app.db${end}`))
    const data = new sqlite.DatabaseSync(join(temp, 'app.db'))
    try {
      const has = (table: string): boolean => !!data.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table)
      // Seit Ende 2026 stehen Version und Loader in einer eigenen Tabelle.
      const sql = has('instances')
        ? `SELECT i.path, i.name, s.game_version AS mc, s.loader, s.loader_version AS version, i.last_played AS last, i.submitted_time_played + i.recent_time_played AS played
           FROM instances i JOIN instance_content_sets s ON s.id = i.applied_content_set_id`
        : `SELECT path, name, game_version AS mc, mod_loader AS loader, mod_loader_version AS version, last_played AS last, submitted_time_played + recent_time_played AS played FROM profiles`
      let home = root
      try {
        home = String((data.prepare('SELECT custom_dir FROM settings').get() as Json | undefined)?.custom_dir || root)
      } catch { /* ältere Versionen kennen keinen eigenen Ordner */ }
      return (data.prepare(sql).all() as Json[]).flatMap((r) => {
        const dir = join(home, 'profiles', r.path)
        if (!isDir(dir)) return []
        const loader = loaderOf(String(r.loader))
        return found('Modrinth App', { name: r.name, dir, mcVersion: r.mc, loader, loaderVersion: loader === 'vanilla' ? null : r.version }, { lastPlayed: time(r.last), playTimeSec: Number(r.played) || 0 })
      })
    } finally {
      data.close()
    }
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}

// ---------------------------------------------------------------- Minecraft Launcher von Mojang

/** Aus dem Namen einer installierten Version, etwa „fabric-loader-0.16.9-1.21.4“ oder „1.20.1-forge-47.2.0“ */
export function parseVersionId(id: string, inherits?: string): Pick<Found, 'mcVersion' | 'loader' | 'loaderVersion'> | null {
  const meta = /^(fabric|quilt)-loader-(.+?)-(\d[\w.]*(?:-(?:pre|rc|snapshot)[\w.-]*)?)$/.exec(id)
  if (meta) return { loader: meta[1] as Loader, loaderVersion: meta[2]!, mcVersion: inherits ?? meta[3]! }
  const forge = /^(\d[\w.]*?)-forge-?(.+)$/i.exec(id)
  if (forge) return { loader: 'forge', loaderVersion: forge[2]!.replace(`${forge[1]}-`, ''), mcVersion: inherits ?? forge[1]! }
  const neo = /^neoforge-(.+)$/.exec(id)
  if (neo) return inherits ? { loader: 'neoforge', loaderVersion: neo[1]!, mcVersion: inherits } : null
  if (inherits) return { loader: 'vanilla', loaderVersion: null, mcVersion: inherits }
  return /^\d/.test(id) ? { loader: 'vanilla', loaderVersion: null, mcVersion: id } : null
}

const NAMES: Record<string, string> = { 'latest-release': 'Latest Release', 'latest-snapshot': 'Latest Snapshot' }

function official(root: string, latest: string | null): Found[] {
  const files = ['launcher_profiles.json', 'launcher_profiles_microsoft_store.json'].map((f) => readJson(root, f)?.profiles as Record<string, Json> | undefined)
  const profiles = Object.assign({}, ...files) as Record<string, Json>
  return Object.values(profiles).flatMap((p) => {
    const lastPlayed = time(p.lastUsed)
    // Die Standardprofile gibt es immer, auch wenn nie jemand damit gespielt hat.
    if (!lastPlayed && p.type !== 'custom') return []
    const id = String(p.lastVersionId ?? '')
    const inherits = readJson(root, 'versions', id, `${id}.json`)?.inheritsFrom as string | undefined
    const version = id === 'latest-release' ? (latest ? parseVersionId(latest) : null) : parseVersionId(id, inherits)
    const dir = p.gameDir || root
    return version && isDir(dir) ? found('Minecraft Launcher', { name: p.name || NAMES[p.type] || id, dir, ...version }, { lastPlayed }) : []
  })
}

// ---------------------------------------------------------------- Irgendein Spielordner

/** Ohne Angaben eines Launchers verrät das letzte Protokoll, womit gespielt wurde. */
export function parseLog(text: string): Pick<Found, 'mcVersion' | 'loader' | 'loaderVersion'> | null {
  const meta = /Loading Minecraft (\S+) with (Fabric|Quilt) Loader (\S+)/.exec(text)
  if (meta) return { mcVersion: meta[1]!, loader: loaderOf(meta[2]!), loaderVersion: meta[3]! }
  const mc = /--fml\.mcVersion,? (\d[\w.]*)/.exec(text)?.[1]
  const neo = /--fml\.neoForgeVersion,? ([\w.-]+)/.exec(text)?.[1]
  const forge = /--fml\.forgeVersion,? ([\w.-]+)/.exec(text)?.[1]
  if (mc && (neo ?? forge)) return { mcVersion: mc, loader: neo ? 'neoforge' : 'forge', loaderVersion: neo ?? forge! }
  return null
}

const isGameDir = (dir: string): boolean => ['mods', 'saves', 'options.txt'].some((f) => existsSync(join(dir, f)))

function plain(dir: string): Found | null {
  if (!isGameDir(dir)) return null
  let log = ''
  try {
    log = readFileSync(join(dir, 'logs', 'latest.log'), 'utf8').slice(0, 200_000)
  } catch { /* noch nie gestartet */ }
  const version = parseLog(log)
  const name = /^\.?minecraft$/i.test(basename(dir)) ? basename(dirname(dir)) : basename(dir)
  return version && found('', { name, dir, ...version })
}

// ---------------------------------------------------------------- Suchen

/** Eine Instanz, der Ordner eines Launchers oder ein Ordner voller Instanzen */
export async function inspect(dir: string, latest: string | null): Promise<Found[]> {
  const single = prism(dir) ?? curseforge(dir) ?? atlauncher(dir)
  if (single) return [single]
  const whole = [...(await modrinth(dir)), ...official(dir, latest)]
  if (whole.length) return whole
  const root = ['prismlauncher.cfg', 'polymc.cfg', 'multimc.cfg'].some((f) => existsSync(join(dir, f))) ? prismRoot(dir, 'Prism Launcher') : []
  if (root.length) return root
  const own = plain(dir)
  if (own) return [own]
  const one = (d: string): Found | null => prism(d) ?? curseforge(d) ?? atlauncher(d) ?? plain(d)
  for (const place of [dir, join(dir, 'instances'), join(dir, 'Instances'), join(dir, 'minecraft', 'Instances'), join(dir, 'profiles')]) {
    const list = subfolders(place).flatMap((d) => one(d) ?? [])
    if (list.length) return list
  }
  return []
}

export interface Places { platform: NodeJS.Platform; home: string; appData: string; localData: string }

export function defaultPlaces(): Places {
  const home = homedir()
  if (process.platform === 'win32') return { platform: 'win32', home, appData: process.env.APPDATA ?? join(home, 'AppData', 'Roaming'), localData: process.env.LOCALAPPDATA ?? join(home, 'AppData', 'Local') }
  if (process.platform === 'darwin') return { platform: 'darwin', home, appData: join(home, 'Library', 'Application Support'), localData: join(home, 'Library', 'Application Support') }
  const data = process.env.XDG_DATA_HOME ?? join(home, '.local', 'share')
  return { platform: 'linux', home, appData: data, localData: data }
}

/** Sucht an den üblichen Orten. Ein Launcher, der sich nicht lesen lässt, hält die anderen nicht auf. */
export async function findAll(latest: string | null, places = defaultPlaces(), warn: (text: string) => void = () => {}): Promise<Found[]> {
  const { platform, home, appData } = places
  const flatpak = (id: string, ...rest: string[]): string => join(home, '.var', 'app', id, ...rest)
  const minecraft = platform === 'win32' ? join(appData, '.minecraft') : platform === 'darwin' ? join(appData, 'minecraft') : join(home, '.minecraft')
  const searches: (() => Found[] | Promise<Found[]>)[] = [
    ...[join(appData, 'PrismLauncher'), flatpak('org.prismlauncher.PrismLauncher', 'data', 'PrismLauncher')].map((d) => () => prismRoot(d, 'Prism Launcher')),
    ...[join(appData, 'PolyMC'), flatpak('org.polymc.PolyMC', 'data', 'PolyMC')].map((d) => () => prismRoot(d, 'PolyMC')),
    () => prismRoot(join(appData, 'multimc'), 'MultiMC'),
    ...[join(home, 'curseforge', 'minecraft', 'Instances'), join(home, 'Documents', 'curseforge', 'minecraft', 'Instances'), join(home, 'Documents', 'Curse', 'Minecraft', 'Instances')]
      .map((d) => () => subfolders(d).flatMap((x) => curseforge(x) ?? [])),
    ...[join(appData, 'ModrinthApp'), join(appData, 'com.modrinth.theseus'), flatpak('com.modrinth.ModrinthApp', 'data', 'ModrinthApp')].map((d) => () => modrinth(d)),
    ...[join(appData, 'ATLauncher'), join(appData, 'atlauncher'), flatpak('com.atlauncher.ATLauncher', 'data')].map((d) => () => subfolders(join(d, 'instances')).flatMap((x) => atlauncher(x) ?? [])),
    ...[minecraft, flatpak('com.mojang.Minecraft', '.minecraft'), flatpak('com.mojang.Minecraft', 'data', 'minecraft')].map((d) => () => official(d, latest))
  ]
  const lists = await Promise.all(searches.map(async (search) => {
    try {
      return await search()
    } catch (e) {
      warn((e as Error).message)
      return []
    }
  }))
  return unique(lists.flat())
}

const keyOf = (f: Found): string => `${f.dir}|${f.name}|${f.mcVersion}|${f.loader}`.toLowerCase()
export const unique = (list: Found[]): Found[] => [...new Map(list.map((f) => [keyOf(f), f])).values()]
