import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { copyFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { Loader } from '../../../shared/types.ts'

/** Instanz eines anderen Launchers. Gelesen wird nur, dort ändert sich nichts. */
export interface Found {
  launcher: string
  name: string
  /** Spielordner mit mods, saves, options.txt … */
  dir: string
  /** Ordner mit den Mods, wenn er nicht „mods“ im Spielordner ist */
  modsDir?: string
  /** Genau diese Mods, wenn im Ordner auch welche liegen, die nur im anderen Launcher laufen */
  modFiles?: string[]
  /** Leer, wenn der andere Launcher sie nicht verrät. Dann fragt die Oberfläche. */
  mcVersion: string
  /** Version oder Loader sind nur geschätzt. Die Oberfläche lässt sie ändern. */
  guessed?: boolean
  loader: Loader
  loaderVersion: string | null
  ramMb: number | null
  jvmArgs: string
  lastPlayed: number | null
  playTimeSec: number
}

export type Json = Record<string, any>
export type Version = Pick<Found, 'mcVersion' | 'loader' | 'loaderVersion'>
export type Core = Pick<Found, 'name' | 'dir'> & Version

export const found = (launcher: string, core: Core, extra: Partial<Found> = {}): Found => ({
  launcher, ramMb: null, jvmArgs: '', lastPlayed: null, playTimeSec: 0, ...core, ...extra
})

export const readJson = (...path: string[]): Json | null => {
  try {
    return JSON.parse(readFileSync(join(...path), 'utf8').replace(/^\uFEFF/, '')) as Json
  } catch {
    return null
  }
}

export const isDir = (path: string): boolean => {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

export const subfolders = (dir: string): string[] => {
  try {
    return readdirSync(dir).map((name) => join(dir, name)).filter(isDir)
  } catch {
    return []
  }
}

export interface Database {
  has(table: string): boolean
  rows(sql: string, ...args: string[]): Json[]
}

/** Liest eine SQLite-Datenbank. Geöffnet wird eine Kopie, denn der andere Launcher kann gerade laufen. */
export async function readDatabase<T>(file: string, read: (db: Database) => T): Promise<T | null> {
  const sqlite = process.getBuiltinModule('node:sqlite')
  if (!existsSync(file) || !sqlite) return null
  const temp = await mkdtemp(join(tmpdir(), 'navira-import-'))
  let db: DatabaseSync | undefined
  try {
    for (const end of ['', '-wal']) if (existsSync(file + end)) await copyFile(file + end, join(temp, basename(file) + end))
    db = new sqlite.DatabaseSync(join(temp, basename(file)))
    const rows = (sql: string, ...args: string[]): Json[] => db!.prepare(sql).all(...args) as Json[]
    return read({ rows, has: (table) => rows("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", table).length > 0 })
  } finally {
    db?.close()
    await rm(temp, { recursive: true, force: true })
  }
}

/** Sekunden, Millisekunden oder Datum. Manche Launcher schreiben 1970, wenn nie gespielt wurde. */
export function time(value: unknown): number | null {
  const n = typeof value === 'string' && !/^\d+$/.test(value) ? Date.parse(value) : Number(value)
  const ms = n < 1e11 ? n * 1000 : n
  return ms > Date.UTC(2009, 0) ? ms : null
}

export const loaderOf = (text: string): Loader =>
  /neoforge/i.test(text) ? 'neoforge' : /quilt/i.test(text) ? 'quilt' : /fabric/i.test(text) ? 'fabric' : /forge/i.test(text) ? 'forge' : 'vanilla'

/** Den Speicher stellt der Launcher selbst ein. */
export const cleanArgs = (args: unknown): string => String(args ?? '').split(/\s+/).filter((a) => a && !/^-Xm[sxn]/.test(a)).join(' ')

export const isGameDir = (dir: string): boolean => ['mods', 'saves', 'options.txt'].some((f) => existsSync(join(dir, f)))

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

/** Java-Properties, mit „=“ oder „:“ getrennt. raw = ohne die Schreibweise mit doppelten Rückstrichen */
export function readProps(path: string, raw = false): Record<string, string> {
  try {
    return Object.fromEntries(readFileSync(path, 'utf8').split(/\r?\n/).flatMap((line) => {
      const m = /^\s*([\w.-]+)\s*[=:]\s?(.*)$/.exec(line)
      return m ? [[m[1]!, (raw ? m[2]! : m[2]!.replace(/\\(.)/g, '$1')).trim()]] : []
    }))
  } catch {
    return {}
  }
}

// ---------------------------------------------------------------- Welche Version, welcher Loader

/** Aus dem Namen einer installierten Version, etwa „fabric-loader-0.16.9-1.21.4“ oder „1.20.1-forge-47.2.0“ */
export function parseVersionId(id: string, inherits?: string): Version | null {
  const meta = /^(fabric|quilt)-loader-(.+?)-(\d[\w.]*(?:-(?:pre|rc|snapshot)[\w.-]*)?)$/.exec(id)
  if (meta) return { loader: meta[1] as Loader, loaderVersion: meta[2]!, mcVersion: inherits ?? meta[3]! }
  const forge = /^(\d[\w.]*?)-forge-?(.+)$/i.exec(id)
  if (forge) return { loader: 'forge', loaderVersion: forge[2]!.replace(`${forge[1]}-`, ''), mcVersion: inherits ?? forge[1]! }
  const neo = /^neoforge-(.+)$/.exec(id)
  if (neo) return inherits ? { loader: 'neoforge', loaderVersion: neo[1]!, mcVersion: inherits } : null
  if (inherits) return { loader: 'vanilla', loaderVersion: null, mcVersion: inherits }
  return /^\d/.test(id) ? { loader: 'vanilla', loaderVersion: null, mcVersion: id } : null
}

/** Ohne Angaben eines Launchers verrät das letzte Protokoll, womit gespielt wurde. */
export function parseLog(text: string): Version | null {
  const meta = /Loading Minecraft (\S+) with (Fabric|Quilt) Loader (\S+)/.exec(text)
  if (meta) return { mcVersion: meta[1]!, loader: loaderOf(meta[2]!), loaderVersion: meta[3]! }
  const mc = /--fml\.mcVersion,? (\d[\w.]*)/.exec(text)?.[1]
  const neo = /--fml\.neoForgeVersion,? ([\w.-]+)/.exec(text)?.[1]
  const forge = /--fml\.forgeVersion,? ([\w.-]+)/.exec(text)?.[1]
  if (mc && (neo ?? forge)) return { mcVersion: mc, loader: neo ? 'neoforge' : 'forge', loaderVersion: neo ?? forge! }
  return null
}

const LIBRARIES: [RegExp, Loader][] = [
  [/^org\.quiltmc:quilt-loader:(.+)$/, 'quilt'], [/^net\.fabricmc:fabric-loader:(.+)$/, 'fabric'],
  [/^net\.neoforged:neoforge:([^:]+)/, 'neoforge'], [/^net\.minecraftforge:(?:forge|minecraftforge|fmlloader):([^:]+)/, 'forge']
]

/** Liest eine Versionsdatei. Viele Launcher fassen Minecraft und Loader darin zusammen, der Name sagt dann nichts mehr. */
export function describeVersion(json: Json | null, id: string): Version | null {
  if (!json) return parseVersionId(id)
  // HMCL hebt die Bestandteile einzeln auf.
  const patch = (name: string): string | undefined => (json.patches as Json[] | undefined)?.find((p) => p.id === name)?.version
  const args = [...(Array.isArray(json.arguments?.game) ? json.arguments.game : []), ...String(json.minecraftArguments ?? '').split(' ')].filter((a): a is string => typeof a === 'string')
  const arg = (name: string): string | undefined => { const at = args.indexOf(name); return at < 0 ? undefined : args[at + 1] }
  const libraries = ((json.libraries as Json[] | undefined) ?? []).map((l) => String(l.name))
  const named = parseVersionId(id, json.inheritsFrom)
  const mcVersion = patch('game') ?? json.inheritsFrom ?? arg('--fml.mcVersion') ??
    libraries.map((l) => /^net\.fabricmc:intermediary:(.+)$/.exec(l)?.[1]).find(Boolean) ?? named?.mcVersion ?? (typeof json.jar === 'string' ? json.jar : undefined)
  if (!mcVersion) return null
  for (const [pattern, loader] of LIBRARIES) {
    const version = patch(loader) ?? arg(loader === 'neoforge' ? '--fml.neoForgeVersion' : loader === 'forge' ? '--fml.forgeVersion' : '') ?? libraries.map((l) => pattern.exec(l)?.[1]).find(Boolean)
    if (version) return { mcVersion, loader, loaderVersion: version.replace(`${mcVersion}-`, '') }
  }
  return { mcVersion, loader: named?.loader ?? 'vanilla', loaderVersion: named?.loaderVersion ?? null }
}

export const installedVersion = (root: string, id: string): Version | null => describeVersion(readJson(root, 'versions', id, `${id}.json`), id)

/** Womit in diesem Ordner zuletzt gespielt wurde */
export function lastLog(dir: string): Version | null {
  try {
    return parseLog(readFileSync(join(dir, 'logs', 'latest.log'), 'utf8').slice(0, 200_000))
  } catch {
    return null
  }
}

export const UNKNOWN: Version = { mcVersion: '', loader: 'vanilla', loaderVersion: null }
