import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { gunzipSync, unzipSync } from 'fflate'
import type { Loader } from '../../../shared/types.ts'
import { readNbt, type Compound } from '../../core/nbt.ts'
import { compareLoose } from '../loaders.ts'
import { installedVersion, lastLog, loaderOf, readJson, subfolders, UNKNOWN, type Json, type Version } from './common.ts'

const MAX_JSON = 300_000
const MAX_JAR = 40e6
const JARS = 6
const VERSION_KEY = /^(mc|minecraft|game|base)?[_-]?(minecraft|mc|game)?[_-]?version(_?id)?$|^minecraft$|^mc$/i
const isVersion = (v: unknown): v is string => typeof v === 'string' && /^(1\.\d{1,2}(\.\d{1,2})?|2[5-9]\.\d(\.\d{1,2})?)$/.test(v)

const files = (dir: string): string[] => {
  try {
    return readdirSync(dir)
  } catch {
    return []
  }
}

const size = (path: string): number => {
  try {
    return statSync(path).size
  } catch {
    return Infinity
  }
}

/** Sucht in fremden Einstellungen nach Angaben, die nach Version und Loader aussehen. */
interface Metadata { mcVersion?: string; loader?: Loader; loaderVersion?: string; name?: string }

export function fromMetadata(o: unknown): Metadata {
  const { vague, ...found } = collect(o)
  return found.mcVersion || !vague ? found : { ...found, mcVersion: vague }
}

function collect(o: unknown, depth = 4, inMinecraft = false): Metadata & { vague?: string } {
  if (!o || typeof o !== 'object' || Array.isArray(o) || depth < 0) return {}
  const out: ReturnType<typeof collect> = {}
  const entries = Object.entries(o as Json)
  for (const [key, v] of entries) {
    if (VERSION_KEY.test(key) && isVersion(v)) {
      // „version“ allein ist oft die des Modpacks. Sie zählt nur, wenn nirgends etwas Genaueres steht.
      if (/^version$/i.test(key) && !inMinecraft) out.vague = v
      else out.mcVersion ??= v
    }
    if (/loader|modding/i.test(key) && typeof v === 'string') {
      if (/version/i.test(key)) out.loaderVersion ??= v
      else if (loaderOf(v) !== 'vanilla') out.loader ??= loaderOf(v)
    }
    if (/^(name|title|displayName|instanceName|profileName)$/i.test(key) && typeof v === 'string' && v.trim()) out.name ??= v.trim()
  }
  for (const [key, v] of entries) {
    const inner = collect(v, depth - 1, /minecraft|^mc|^game/i.test(key))
    out.mcVersion ??= inner.mcVersion
    out.vague ??= inner.vague
    out.loader ??= inner.loader ?? (/loader/i.test(key) && v && typeof v === 'object' && loaderOf(String((v as Json).type ?? (v as Json).name ?? (v as Json).id ?? '')) !== 'vanilla' ? loaderOf(String((v as Json).type ?? (v as Json).name ?? (v as Json).id)) : undefined)
    out.loaderVersion ??= inner.loaderVersion ?? (/loader/i.test(key) && typeof (v as Json | null)?.version === 'string' ? (v as Json).version : undefined)
  }
  return out
}

function metadataNear(dir: string): Metadata {
  // Liegt das Spiel in einem Unterordner, stehen die Angaben daneben.
  const places = /^(\.?minecraft|game|instance|files|gamedir|data)$/i.test(basename(dir)) ? [dir, dirname(dir)] : [dir]
  for (const place of places) {
    for (const f of files(place).filter((x) => /\.json$/i.test(x) && !/^(usercache|usernamecache|realms|options|launcher_|command|servers|mods|modlist|ops|banned|whitelist)/i.test(x)).slice(0, 20)) {
      if (size(join(place, f)) > MAX_JSON) continue
      const found = fromMetadata(readJson(place, f))
      if (found.mcVersion) return found
    }
  }
  return {}
}

/** Die zuletzt gespielte Welt weiß, mit welcher Version sie gespeichert wurde. */
export function fromWorlds(dir: string): string | null {
  const worlds = subfolders(join(dir, 'saves')).flatMap((w) => {
    const file = join(w, 'level.dat')
    return existsSync(file) ? [{ file, at: statSync(file).mtimeMs }] : []
  }).sort((a, b) => b.at - a.at)
  for (const { file } of worlds.slice(0, 5)) {
    try {
      const data = readNbt(Buffer.from(gunzipSync(readFileSync(file)))).get('Data')?.value as Compound | undefined
      const name = (data?.get('Version')?.value as Compound | undefined)?.get('Name')?.value
      if (typeof name === 'string') return name
    } catch { /* beschädigt oder sehr alt */ }
  }
  return null
}

/** Welcher Loader zu den meisten Mods passt */
export function fromMods(mods: string): Loader {
  const votes = new Map<Loader, number>()
  const vote = (l: Loader): void => void votes.set(l, (votes.get(l) ?? 0) + 1)
  for (const f of files(mods).filter((x) => /\.jar(\.disabled)?$/i.test(x) && size(join(mods, x)) < MAX_JAR).slice(0, JARS)) {
    try {
      const names = new Set<string>()
      // Nur das Verzeichnis lesen, nichts entpacken
      unzipSync(readFileSync(join(mods, f)), { filter: (x) => { names.add(x.name); return false } })
      if (names.has('META-INF/neoforge.mods.toml')) vote('neoforge')
      else if (names.has('META-INF/mods.toml') || names.has('mcmod.info')) vote('forge')
      if (names.has('quilt.mod.json') && !names.has('fabric.mod.json')) vote('quilt')
      if (names.has('fabric.mod.json')) vote('fabric')
    } catch { /* keine lesbare Jar */ }
  }
  return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'vanilla'
}

function fromVersions(dir: string): Version | null {
  const root = [dir, dirname(dir)].find((d) => existsSync(join(d, 'versions')))
  if (!root) return null
  const own = installedVersion(root, basename(dir))
  if (own && existsSync(join(root, 'versions', basename(dir)))) return own
  const all = subfolders(join(root, 'versions')).flatMap((d) => installedVersion(root, basename(d)) ?? [])
  return all.sort((a, b) => compareLoose(b.mcVersion, a.mcVersion))[0] ?? null
}

/** Womit wird in diesem Ordner gespielt? Vom Sichersten zum Unsichersten. sure = steht irgendwo ausdrücklich */
export function guess(dir: string): Version & { sure: boolean; name?: string } {
  const meta = metadataNear(dir)
  const modLoader = (): Loader => fromMods(join(dir, 'mods'))
  const log = lastLog(dir)
  if (log) return { ...log, sure: true, name: meta.name }
  if (meta.mcVersion) {
    const loader = meta.loader ?? modLoader()
    return { mcVersion: meta.mcVersion, loader, loaderVersion: loader !== 'vanilla' && meta.loader ? (meta.loaderVersion?.replace(`${meta.mcVersion}-`, '') ?? null) : null, sure: true, name: meta.name }
  }
  const world = fromWorlds(dir)
  if (world) return { mcVersion: world, loader: modLoader(), loaderVersion: null, sure: true }
  const installed = fromVersions(dir)
  if (installed) return { ...installed, loader: installed.loader === 'vanilla' ? modLoader() : installed.loader, sure: false }
  const named = [basename(dir), basename(dirname(dir))].map((n) => /(?:^|[^\d.])((?:1|2[5-9])\.\d{1,2}(?:\.\d{1,2})?)(?![\d.])/.exec(n)?.[1]).find(Boolean)
  return { ...UNKNOWN, mcVersion: named ?? '', loader: modLoader(), sure: false }
}

/** Anfang einer Datei, ohne sie ganz zu laden */
export function head(path: string, bytes: number): string {
  try {
    const fd = openSync(path, 'r')
    try {
      const b = Buffer.alloc(bytes)
      return b.toString('utf8', 0, readSync(fd, b, 0, bytes, 0))
    } finally {
      closeSync(fd)
    }
  } catch {
    return ''
  }
}
