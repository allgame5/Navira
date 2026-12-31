import { readdir } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { basename, dirname, join, relative, sep } from 'node:path'
import { found, isDir, subfolders, type Found } from './common.ts'
import { guess, head } from './guess.ts'
import { knownName, prettyName } from './names.ts'
import { knownInstance, type Places } from './sources.ts'

/**
 * Findet Instanzen jedes Launchers, auch solcher, die niemand hier kennt. Alle legen am Ende dieselben Dateien von Minecraft an,
 * und daran sind sie zu erkennen.
 */
const MAX_DEPTH = 7
const MAX_FOLDERS = 60_000
const MAX_MS = 25_000
const WORKERS = 16

/** Hier liegt nie eine Instanz, aber oft sehr viel anderes. */
const SKIP = new Set([
  'node_modules', 'cache', 'caches', 'code cache', 'gpucache', 'cache_data', 'service worker', 'indexeddb', 'local storage', 'session storage', 'crashpad', 'logs', 'temp', 'tmp', 'assets', 'libraries', 'natives', 'runtime', 'runtimes',
  'java', 'jre', 'jdk', 'site-packages', 'saves', 'mods', 'config', 'resourcepacks', 'shaderpacks', 'screenshots', 'crash-reports', 'backups', 'packages', 'microsoft', 'google', 'mozilla', 'bravesoftware', 'nvidia', 'nvidia corporation', 'amd', 'intel',
  'adobe', 'spotify', 'discord', 'steam', 'steamapps', 'epic games', 'windows', 'program files', 'program files (x86)', 'programdata', '$recycle.bin', 'system volume information', 'recovery', 'perflogs', 'pip', 'npm', 'npm-cache', 'yarn', 'pnpm',
  'trash', '.trash', '.git', '.svn', '.gradle', '.m2', '.cargo', '.rustup', '.vscode', '.nuget', '.npm', '.ssh', '.gnupg', 'onedrive', 'dropbox', 'pictures', 'music', 'videos', 'bilder', 'musik', 'containers', 'flatpak', 'proc', 'sys', 'dev'
])

/** Nur wo eine davon liegt, lohnt ein genauer Blick. Bei Lunar ist es der Ordner darüber. */
const MARKERS = ['mmc-pack.json', 'minecraftinstance.json', 'instance.json', 'config.json', 'mojo_instance.json', 'bin']

/** Einstellungen von Minecraft, eine Welt oder ein Ordner voller Mods samt config. Server haben das zum Teil auch und zählen nicht. */
export function looksPlayed(dir: string, names: ReadonlySet<string>): boolean {
  if (names.has('server.properties') || names.has('eula.txt')) return false
  if (names.has('options.txt') && /^(key_|renderDistance:|fov:|lang:|music:)/m.test(head(join(dir, 'options.txt'), 8192))) return true
  if (names.has('saves') && subfolders(join(dir, 'saves')).some((w) => existsSync(join(w, 'level.dat')))) return true
  try {
    return names.has('mods') && names.has('config') && readdirSync(join(dir, 'mods')).some((f) => /\.jar$/i.test(f))
  } catch {
    return false
  }
}

/** Der Name steht im Pfad: am liebsten ein bekannter, sonst der erste eigene Ordner. */
export function launcherOf(root: string, dir: string): string {
  const parts = relative(root, dir).split(sep).filter((p) => p && p !== '..')
  if (!parts.length) parts.push(basename(dir))
  const instance = parts.length > 1 ? parts.slice(0, -1) : parts
  return instance.map(knownName).find(Boolean) ?? prettyName(instance.find((p) => !/^(programs|games|spiele|minecraft|\.minecraft)$/i.test(p)) ?? parts[0]!)
}

const NEUTRAL = /^(\.?minecraft|game|instance|files|gamedir|data|client|profile|default)$/i
function nameOf(dir: string, launcher: string): string {
  if (!NEUTRAL.test(basename(dir))) return prettyName(basename(dir)) === launcher ? launcher : basename(dir)
  const above = basename(dirname(dir))
  return NEUTRAL.test(above) || knownName(above) === launcher || prettyName(above) === launcher ? launcher : above
}

export function describeFolder(root: string, dir: string): Found {
  const launcher = launcherOf(root, dir)
  const { sure, name, ...version } = guess(dir)
  return found(launcher, { name: name ?? nameOf(dir, launcher), dir, ...version }, { guessed: !sure })
}

/** Ordner, unter denen Launcher ihre Daten ablegen, mit der Tiefe, bis zu der gesucht wird */
function roots({ platform, home, appData, localData }: Places, drives: string[]): [string, number][] {
  const places: [string, number][] = [[appData, MAX_DEPTH], [localData, MAX_DEPTH], ...['Games', 'Spiele', 'Minecraft', 'Documents', 'Dokumente', 'Desktop', 'Downloads'].map((d): [string, number] => [join(home, d), 5])]
  if (platform === 'linux') places.push([join(home, '.config'), MAX_DEPTH], [join(home, '.var', 'app'), MAX_DEPTH])
  // Direkt im Benutzerordner liegen viele Launcher in einem eigenen Ordner, etwa .lunarclient oder curseforge.
  places.push([home, 5], ...drives.map((d): [string, number] => [d, 4]))
  return [...new Map(places.reverse()).entries()].reverse()
}

export interface Search { places: Places; drives?: string[]; known: Iterable<string>; skip: string[]; signal?: AbortSignal; maxMs?: number }

export async function discover({ places, drives = [], known, skip, signal, maxMs = MAX_MS }: Search): Promise<{ list: Found[]; complete: boolean }> {
  const have = new Set([...known].map((d) => d.toLowerCase()))
  const seen = new Set(skip.map((d) => d.toLowerCase()))
  const list: Found[] = []
  const until = Date.now() + maxMs
  let visited = 0
  let complete = true

  for (const [root, depth] of roots(places, drives)) {
    let level = isDir(root) ? [root] : []
    // Ebene für Ebene: Was naheliegt, kommt zuerst, falls die Zeit nicht reicht.
    for (let d = depth; d >= 0 && level.length; d--) {
      const next: string[] = []
      let at = 0
      const work = async (): Promise<void> => {
        while (at < level.length) {
          const dir = level[at++]!
          const key = dir.toLowerCase()
          if (seen.has(key)) continue
          if (signal?.aborted || Date.now() > until || visited >= MAX_FOLDERS) { complete = false; return }
          seen.add(key)
          visited++
          const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
          const names = new Set(entries.map((e) => e.name))
          if (have.has(key)) continue
          const instance = dir === root || !(MARKERS.some((m) => names.has(m)) || basename(dirname(dir)) === 'profiles') ? null : safely(() => knownInstance(dir))
          if (instance) {
            // PolyMC und seine Ableger schreiben dieselben Dateien wie Prism. Der Ordner sagt, wer es wirklich ist.
            const launcher = instance.launcher === 'Prism Launcher' ? launcherOf(root, dir) : instance.launcher
            if (!have.has(instance.dir.toLowerCase())) list.push({ ...instance, launcher })
            have.add(instance.dir.toLowerCase())
            continue
          }
          const played = dir !== root && looksPlayed(dir, names)
          if (played) {
            const f = safely(() => describeFolder(root, dir))
            if (f) list.push(f)
            have.add(key)
          }
          // Unter .minecraft können weitere Instanzen liegen, etwa in versions oder home.
          for (const e of entries) {
            const lower = e.name.toLowerCase()
            if (e.isDirectory() && !SKIP.has(lower) && !(root === dir && places.home === root && ['library', 'appdata', 'applications'].includes(lower))) next.push(join(dir, e.name))
          }
        }
      }
      await Promise.all(Array.from({ length: WORKERS }, work))
      if (!complete) return { list, complete }
      level = next
    }
  }
  return { list, complete }
}

function safely<T>(work: () => T): T | null {
  try {
    return work()
  } catch {
    return null
  }
}

/** Weitere Laufwerke unter Windows, etwa D:\ */
export function otherDrives(platform: NodeJS.Platform): string[] {
  if (platform !== 'win32') return []
  return [...'DEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => `${l}:\\`).filter(isDir)
}
