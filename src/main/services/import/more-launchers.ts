import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import type { Loader } from '../../../shared/types.ts'
import {
  cleanArgs, describeVersion, found, installedVersion, isDir, isGameDir, lastLog, loaderOf, parseVersionId, readJson, readProps, subfolders, time, type Found, type Json, type Version
} from './common.ts'

const withLoader = (mcVersion: string, loader: Loader, version: unknown): Version =>
  ({ mcVersion, loader, loaderVersion: loader === 'vanilla' || !version ? null : String(version).replace(`${mcVersion}-`, '') })

/** Steht in einer Textdatei, wohin der Nutzer die Daten verschoben hat? */
function movedTo(root: string, marker: string, usual: string): string {
  try {
    const path = readFileSync(join(root, marker), 'utf8').trim()
    if (path && isDir(path)) return path
  } catch { /* nie verschoben */ }
  return usual
}

// ---------------------------------------------------------------- GDLauncher

export function gdlauncher(dir: string): Found | null {
  const o = readJson(dir, 'instance.json')
  const version = o?.game_configuration?.version
  if (!o || typeof version?.release !== 'string') return null
  const mod = (version.modloaders as Json[] | undefined)?.[0]
  return found('GDLauncher', { name: o.name || basename(dir), dir: join(dir, 'instance'), ...withLoader(version.release, loaderOf(String(mod?.type ?? '')), mod?.version) }, {
    ramMb: Number(o.game_configuration.memory?.max_mb) || null, jvmArgs: cleanArgs(o.game_configuration.extra_java_args), lastPlayed: time(o.last_played), playTimeSec: Number(o.seconds_played) || 0
  })
}

/** GDLauncher bis 1.x */
export function gdlauncherOld(dir: string): Found | null {
  const o = readJson(dir, 'config.json')
  if (typeof o?.loader?.mcVersion !== 'string') return null
  const { loaderType, mcVersion, loaderVersion } = o.loader as Json
  return found('GDLauncher', { name: basename(dir), dir, ...withLoader(mcVersion, loaderOf(String(loaderType)), loaderVersion) }, {
    ramMb: Number(o.javaMemory) || null, lastPlayed: time(o.lastPlayed), playTimeSec: (Number(o.timePlayed) || 0) * 60
  })
}

export const gdlauncherRoot = (root: string): Found[] =>
  [...subfolders(join(movedTo(root, 'runtime_path_override', join(root, 'data')), 'instances')), ...subfolders(join(movedTo(root, 'override.data', root), 'instances'))]
    .flatMap((d) => gdlauncher(d) ?? gdlauncherOld(d) ?? [])

// ---------------------------------------------------------------- XMCL

export function xmcl(dir: string): Found | null {
  const o = readJson(dir, 'instance.json')
  const r = o?.runtime as Json | undefined
  if (!o || typeof r?.minecraft !== 'string' || !r.minecraft) return null
  const loader: Loader = r.neoForged ? 'neoforge' : r.fabricLoader ? 'fabric' : r.quiltLoader ? 'quilt' : r.forge ? 'forge' : 'vanilla'
  return found('XMCL', { name: o.name || basename(dir), dir, ...withLoader(r.minecraft, loader, r.neoForged || r.fabricLoader || r.quiltLoader || r.forge) }, {
    ramMb: Number(o.maxMemory) || null, jvmArgs: cleanArgs((o.vmOptions as string[] | undefined)?.join(' ')), lastPlayed: time(o.lastPlayedDate ?? o.lastAccessDate), playTimeSec: Math.round((Number(o.playtime) || 0) / 1000)
  })
}

export function xmclRoot(root: string): Found[] {
  const external = (readJson(root, 'instances.json')?.instances as unknown[] | undefined) ?? []
  const dirs = [...subfolders(join(movedTo(root, 'root', root), 'instances')), ...external.filter((d): d is string => typeof d === 'string' && isAbsolute(d))]
  return [...new Set(dirs)].flatMap((d) => xmcl(d) ?? [])
}

// ---------------------------------------------------------------- FTB App

export function ftb(dir: string): Found | null {
  const o = readJson(dir, 'instance.json')
  if (!o || typeof o.mcVersion !== 'string' || !('modLoader' in o)) return null
  const version = parseVersionId(String(o.modLoader || o.mcVersion), o.mcVersion) ?? { mcVersion: o.mcVersion, loader: 'vanilla' as const, loaderVersion: null }
  return found('FTB App', { name: o.name || basename(dir), dir, ...version }, {
    ramMb: Number(o.memory) || null, jvmArgs: cleanArgs(o.jvmArgs), lastPlayed: time(o.lastPlayed), playTimeSec: Math.round((Number(o.totalPlayTime) || 0) / 1000)
  })
}

export function ftbRoot(root: string): Found[] {
  const moved = readJson(root, 'storage', 'settings.json')?.instanceLocation
  return [...new Set([join(root, 'instances'), ...(typeof moved === 'string' && moved ? [moved] : [])])].flatMap(subfolders).flatMap((d) => ftb(d) ?? [])
}

// ---------------------------------------------------------------- Technic

export function technic(dir: string, name = basename(dir)): Found | null {
  if (!isDir(join(dir, 'bin'))) return null
  let json = readJson(dir, 'bin', 'version.json')
  if (!json) {
    // Ältere Packs tragen ihre Versionsdatei in der Jar.
    try {
      const { 'version.json': raw } = unzipSync(readFileSync(join(dir, 'bin', 'modpack.jar')), { filter: (f) => f.name === 'version.json' })
      json = raw ? (JSON.parse(strFromU8(raw)) as Json) : null
    } catch { /* gibt es hier nicht */ }
  }
  const version = json ? describeVersion(json, String(json.id ?? '')) : basename(dirname(dir)) === 'modpacks' ? lastLog(dir) : null
  return version && found('Technic Launcher', { name, dir, ...version })
}

export function technicRoot(root: string): Found[] {
  const packs = readJson(root, 'installedPacks')?.installedPacks as Record<string, Json> | undefined
  const listed = Object.values(packs ?? {}).map((p) => String(p.directory ?? '').replace(/^%MODPACKS%[\\/]?/, `${join(root, 'modpacks')}/`).replace(/^%LAUNCHER%[\\/]?/, `${root}/`)).filter((d) => isAbsolute(d))
  return [...new Set([...subfolders(join(root, 'modpacks')), ...listed.map((d) => join(d))])].flatMap((d) => technic(d) ?? [])
}

// ---------------------------------------------------------------- BetaCraft

export function betacraftRoot(root: string): Found[] {
  const list = join(root, 'launcher', 'instances')
  let files: string[] = []
  try {
    files = readdirSync(list).filter((f) => f.endsWith('.txt'))
  } catch { /* nicht installiert */ }
  return files.flatMap((f) => {
    const o = readProps(join(list, f), true)
    const dir = o.gameDir || join(root, f.slice(0, -4))
    return o.version && isDir(dir) ? found('BetaCraft', { name: o.name || f.slice(0, -4), dir, mcVersion: o.version, loader: 'vanilla', loaderVersion: null }) : []
  })
}

// ---------------------------------------------------------------- MojoLauncher (Android)

export function mojo(dir: string): Found | null {
  const o = readJson(dir, 'mojo_instance.json')
  if (typeof o?.versionId !== 'string') return null
  const root = join(dir, '..', '..')
  const version = o.versionId === 'latest_release' ? { mcVersion: '', loader: 'vanilla' as const, loaderVersion: null } : installedVersion(join(root, '.minecraft'), o.versionId) ?? installedVersion(root, o.versionId)
  const game = o.sharedData ? join(root, 'shared_dir') : dir
  return version && isDir(game) ? found('MojoLauncher', { name: o.name || basename(dir), dir: game, ...version }) : null
}

// ---------------------------------------------------------------- Eigener Ordner je Version: HMCL, TLauncher, TL Legacy

const isTlauncher = (root: string): boolean => existsSync(join(root, 'TlauncherProfiles.json'))
const isHmcl = (dir: string): boolean => existsSync(join(dir, 'hmclversion.cfg')) || isDir(join(dir, '.hmcl')) || existsSync(join(dir, 'modpack.json'))

/** Manche Launcher legen Welten und Mods in versions/<Name>. Der Mojang-Launcher tut das nie. */
export const isolated = (root: string, launcher?: string): Found[] => subfolders(join(root, 'versions')).flatMap((dir) => {
  if (!isGameDir(dir)) return []
  const version = installedVersion(root, basename(dir))
  return version ? found(launcher ?? (isHmcl(dir) ? 'HMCL' : isTlauncher(root) ? 'TLauncher' : 'Minecraft Launcher'), { name: basename(dir), dir, ...version }) : []
})

/** Alle Versionen, die denselben Spielordner benutzen */
export const everyVersion = (root: string, launcher: string): Found[] => !isGameDir(root) ? [] : subfolders(join(root, 'versions')).flatMap((dir) => {
  const version = isGameDir(dir) ? null : installedVersion(root, basename(dir))
  return version ? found(launcher, { name: basename(dir), dir: root, ...version }) : []
})

/** userHome = Ordner mit den Einstellungen für alle, local = der Ordner, in dem HMCL selbst liegt */
export function hmclRoot(userHome: string, local?: string): Found[] {
  const pathOf = (d: Json): string => String(typeof d.path === 'object' ? d.path?.path : (d.path ?? d.gameDir ?? ''))
  const entries = [
    ...((readJson(userHome, 'config', 'user-game-directories.json')?.directories as Json[] | undefined) ?? []),
    ...(local ? [
      ...((readJson(local, '.hmcl', 'config', 'game-directories.json')?.directories as Json[] | undefined) ?? []),
      ...['hmcl.json', '.hmcl.json'].flatMap((f) => Object.values((readJson(local, f)?.configurations as Record<string, Json> | undefined) ?? {})), { path: '.minecraft' }
    ] : [])
  ]
  const dirs = [...new Set(entries.map(pathOf).filter(Boolean).flatMap((p) => (isAbsolute(p) ? [join(p)] : local ? [join(local, p)] : [])))]
  return dirs.flatMap((d) => [...isolated(d, 'HMCL'), ...everyVersion(d, 'HMCL')])
}

export const isHmclHome = (dir: string): boolean => isDir(join(dir, '.hmcl')) || existsSync(join(dir, 'hmcl.json')) || existsSync(join(dir, '.hmcl.json'))

/** TLauncher und TL Legacy teilen sich den Ordner für ihre Einstellungen. */
export function tlauncherRoot(config: string, minecraft: string): Found[] {
  let files: string[] = []
  try {
    files = readdirSync(config).filter((f) => f.endsWith('.properties'))
  } catch { /* nicht installiert */ }
  return files.flatMap((f) => {
    const launcher = /^tlauncher-2/.test(f) ? 'TLauncher' : 'TL Legacy'
    const o = readProps(join(config, f))
    const root = o['minecraft.gamedir'] || minecraft
    const id = o['login.version.game'] || o['login.version'] || ''
    const version = id ? installedVersion(root, id) : null
    const main = version && isGameDir(root) && !isGameDir(join(root, 'versions', id)) ? [found(launcher, { name: id, dir: root, ...version })] : []
    const homes = subfolders(join(root, 'home')).flatMap((dir) => {
      const own = isGameDir(dir) ? (isDir(join(root, 'versions', basename(dir))) ? installedVersion(root, basename(dir)) : null) ?? lastLog(dir) ?? parseVersionId(basename(dir)) ?? { mcVersion: '', loader: 'vanilla' as const, loaderVersion: null } : null
      return own ? [found(launcher, { name: basename(dir), dir, ...own })] : []
    })
    return [...main, ...homes, ...isolated(root, launcher)]
  })
}
