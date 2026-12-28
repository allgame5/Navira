import os from 'node:os'
import type { DownloadTask } from '../core/http.ts'
import { paths, safeJoin } from '../core/paths.ts'

export interface Rule {
  action: 'allow' | 'disallow'
  os?: { name?: string; arch?: string; version?: string; versionRange?: { min?: string; max?: string } }
  features?: Record<string, boolean>
}

export interface Artifact {
  path?: string
  sha1: string
  size: number
  url: string
}

export interface Library {
  name: string
  url?: string
  sha1?: string
  size?: number
  downloads?: { artifact?: Artifact; classifiers?: Record<string, Artifact> }
  natives?: Record<string, string>
  extract?: { exclude?: string[] }
  rules?: Rule[]
}

export type Argument = string | { rules?: Rule[]; value: string | string[] }

export interface VersionJson {
  id: string
  type: string
  inheritsFrom?: string
  mainClass: string
  assets?: string
  assetIndex?: { id: string; sha1: string; size: number; totalSize: number; url: string }
  downloads?: { client?: Artifact }
  javaVersion?: { component: string; majorVersion: number }
  libraries: Library[]
  arguments?: { game?: Argument[]; jvm?: Argument[] }
  minecraftArguments?: string
  logging?: { client?: { argument: string; file: { id: string; sha1: string; size: number; url: string } } }
}

export interface Platform {
  name: 'windows' | 'osx' | 'linux'
  arch: string
  version: string
}

export const currentPlatform = (): Platform => ({
  name: process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'osx' : 'linux',
  arch: process.arch === 'ia32' ? 'x86' : process.arch === 'x64' ? 'x86_64' : process.arch,
  version: os.release()
})

function compareVersions(a: string, b: string): number {
  const x = a.split('.').map(Number)
  const y = b.split('.').map(Number)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const diff = (x[i] ?? 0) - (y[i] ?? 0)
    if (diff) return diff
  }
  return 0
}

export function rulesAllow(rules: Rule[] | undefined, platform: Platform, features: Record<string, boolean> = {}): boolean {
  if (!rules?.length) return true
  let allowed = false
  for (const rule of rules) {
    const o = rule.os
    const matches =
      (!o?.name || o.name === platform.name) &&
      (!o?.arch || o.arch === platform.arch) &&
      (!o?.version || new RegExp(o.version).test(platform.version)) &&
      (!o?.versionRange?.min || compareVersions(platform.version, o.versionRange.min) >= 0) &&
      (!o?.versionRange?.max || compareVersions(platform.version, o.versionRange.max) < 0) &&
      Object.entries(rule.features ?? {}).every(([k, v]) => (features[k] ?? false) === v)
    if (matches) allowed = rule.action === 'allow'
  }
  return allowed
}

/** "gruppe:artefakt:version[:classifier][@ext]" → Maven-Pfad */
export function mavenPath(name: string): string {
  const [coords = '', ext = 'jar'] = name.split('@')
  const [group = '', artifact = '', version = '', classifier] = coords.split(':')
  const file = `${artifact}-${version}${classifier ? `-${classifier}` : ''}.${ext}`
  return `${group.replaceAll('.', '/')}/${artifact}/${version}/${file}`
}

/** Pfad im Bibliotheksordner und, falls es eine Adresse gibt, der Download dazu. */
export function libraryFile(lib: Library): { path: string; task: DownloadTask | null } | null {
  const artifact = lib.downloads?.artifact
  if (lib.downloads && !artifact) return null
  const path = safeJoin(paths.libraries, artifact?.path ?? mavenPath(lib.name))
  // Eine leere Adresse heißt: Der Installer des Loaders hat die Datei selbst erzeugt.
  if (artifact) return { path, task: artifact.url ? { url: artifact.url, sha1: artifact.sha1, size: artifact.size, path } : null }
  return { path, task: { url: (lib.url || 'https://libraries.minecraft.net/') + mavenPath(lib.name), sha1: lib.sha1, size: lib.size, path } }
}

export const libraryDownloads = (libraries: Library[]): DownloadTask[] =>
  libraries.filter((l) => rulesAllow(l.rules, currentPlatform())).flatMap((l) => libraryFile(l)?.task ?? [])

/** gruppe:artefakt:classifier ohne Version, um doppelte Bibliotheken zu erkennen */
const libraryKey = (lib: Library): string => {
  const [group, artifact, , classifier = ''] = lib.name.split(':')
  return `${group}:${artifact}:${classifier}:${lib.natives ? 'natives' : ''}`
}

/** Legt ein Loader-Profil über die Vanilla-Version. Bibliotheken des Loaders gewinnen (z. B. neueres ASM). */
export function mergeVersions(parent: VersionJson, child: VersionJson): VersionJson {
  // Alte Forge-Versionen wiederholen Vanilla-Einträge ohne Download-Angaben. Dann gilt der Eintrag von Vanilla.
  const known = new Map(parent.libraries.map((l) => [`${l.name}|${!!l.natives}`, l]))
  const libraries = child.libraries
    .map((l) => (l.downloads ? l : (known.get(`${l.name}|${!!l.natives}`) ?? l)))
    .filter((l) => l.downloads || !l.natives)
  const own = new Set(libraries.map(libraryKey))
  return {
    ...parent,
    id: child.id,
    mainClass: child.mainClass,
    libraries: [...libraries, ...parent.libraries.filter((l) => !own.has(libraryKey(l)))],
    minecraftArguments: child.minecraftArguments ?? parent.minecraftArguments,
    arguments: parent.arguments || child.arguments
      ? {
          game: [...(parent.arguments?.game ?? []), ...(child.arguments?.game ?? [])],
          jvm: [...(parent.arguments?.jvm ?? []), ...(child.arguments?.jvm ?? [])]
        }
      : undefined
  }
}

const LEGACY_JVM: Argument[] = [
  { rules: [{ action: 'allow', os: { name: 'osx' } }], value: '-XstartOnFirstThread' },
  '-Djava.library.path=${natives_directory}',
  '-Dminecraft.launcher.brand=${launcher_name}',
  '-Dminecraft.launcher.version=${launcher_version}',
  '-cp',
  '${classpath}'
]

export function buildArguments(
  version: VersionJson,
  vars: Record<string, string>,
  platform: Platform,
  features: Record<string, boolean>
): { jvm: string[]; game: string[] } {
  const fill = (s: string): string => s.replace(/\$\{(\w+)\}/g, (all, key: string) => vars[key] ?? all)
  const expand = (args: Argument[]): string[] =>
    args
      .flatMap((a) => (typeof a === 'string' ? [a] : rulesAllow(a.rules, platform, features) ? a.value : []))
      .map(fill)

  // Alte Versionen (bis 1.12) liefern nur eine Zeichenkette mit Spielargumenten.
  const legacy = version.minecraftArguments !== undefined
  const game = legacy ? expand(version.minecraftArguments!.split(' ')) : expand(version.arguments?.game ?? [])
  if (legacy && features.has_custom_resolution) {
    game.push('--width', vars.resolution_width!, '--height', vars.resolution_height!)
  }
  const ownJvm = version.arguments?.jvm ?? []
  const jvm = expand(ownJvm.includes('${classpath}') ? ownJvm : [...LEGACY_JVM, ...ownJvm])
  return { jvm, game }
}

/** Zerlegt frei eingegebene JVM-Argumente und beachtet Anführungszeichen. */
export function splitArgs(input: string): string[] {
  return (input.match(/(?:[^\s"]+|"[^"]*")+/g) ?? []).map((s) => s.replaceAll('"', ''))
}
