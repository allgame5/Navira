import { existsSync, readdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import { compareLoose } from '../loaders.ts'
import { found, isDir, isGameDir, lastLog, loaderOf, subfolders, UNKNOWN, type Found } from './common.ts'

/**
 * Clients wie Lunar oder Feather. Ihre eigenen Funktionen stecken im Client und lassen sich nicht mitnehmen,
 * wohl aber Welten, Einstellungen, Packs und die selbst hinzugefügten Mods.
 */

const VERSION = /(?:^|[^\d.])(\d{1,2}\.\d+(?:\.\d+)?)(?![\d.])/
const versionIn = (text: string): string => VERSION.exec(text)?.[1] ?? ''

const hasJars = (dir: string): boolean => {
  try {
    return readdirSync(dir).some((f) => /\.jar$/i.test(f))
  } catch {
    return false
  }
}

/** Ordner mit selbst hinzugefügten Mods, an deren Pfad Version und Loader stehen, etwa „user-mods/1.21.4-fabric“ */
function modFolders(root: string, depth = 4, trail = ''): { dir: string; mcVersion: string; loader: Found['loader'] }[] {
  if (depth < 0) return []
  const own = /mods/i.test(trail) && versionIn(trail) && hasJars(root)
    ? [{ dir: root, mcVersion: versionIn(trail), loader: loaderOf(trail) === 'vanilla' ? ('fabric' as const) : loaderOf(trail) }] : []
  return [...own, ...subfolders(root).filter((d) => !/^(libraries|assets|cache|logs|natives|versions)$/i.test(basename(d))).flatMap((d) => modFolders(d, depth - 1, `${trail}/${basename(d)}`))]
}

// ---------------------------------------------------------------- Lunar Client

export function lunar(dir: string): Found | null {
  const game = [dir, join(dir, '.minecraft')].find(isGameDir)
  if (!game) return null
  const mods = subfolders(join(game, 'mods')).filter(hasJars)
  // Lunar nennt die Version nur über die Namen seiner Ordner.
  const versions = [join(dir, 'versions'), join(game, 'versions')].flatMap(subfolders).map((d) => versionIn(basename(d))).filter(Boolean).sort((a, b) => compareLoose(b, a))
  const modded = mods.find((d) => versionIn(basename(d)) === versions[0]) ?? mods[0]
  const log = lastLog(game)
  const mcVersion = versions[0] ?? (modded && versionIn(basename(modded))) ?? log?.mcVersion ?? versionIn(basename(dir))
  return found('Lunar Client', {
    name: basename(dir), dir: game, mcVersion, loader: mcVersion && modded ? loaderOf(basename(modded)) : 'vanilla', loaderVersion: null
  }, modded ? { modsDir: modded } : {})
}

export const lunarRoot = (root: string): Found[] => subfolders(join(root, 'profiles')).flatMap((d) => lunar(d) ?? [])

// ---------------------------------------------------------------- Clients, die im Ordner von Minecraft spielen

interface Client { name: string; installed: string[]; mods: string[] }

export function sharedClients(minecraft: string, home: string, appData: string, localData: string): Found[] {
  if (!isGameDir(minecraft)) return []
  let badlion: string[] = []
  try {
    badlion = readdirSync(minecraft).filter((f) => /^BLClient/i.test(f)).map((f) => join(minecraft, f))
  } catch { /* kein Ordner */ }
  const feather = [join(appData, '.feather'), join(home, '.feather'), join(minecraft, 'feather')]
  const clients: Client[] = [
    { name: 'Feather Client', installed: feather, mods: feather },
    { name: 'LabyMod', installed: [join(minecraft, 'labymod-neo'), join(minecraft, 'LabyMod'), join(appData, 'LabyMod Launcher'), join(appData, 'labymod-launcher'), join(localData, 'labymodlauncher')], mods: [join(minecraft, 'labymod-neo')] },
    { name: 'Badlion Client', installed: [...badlion, join(appData, 'Badlion Client'), join(localData, 'Programs', 'Badlion Client')], mods: [] },
    // Neuere Versionen von Lunar haben eigene Profile, siehe oben.
    { name: 'Lunar Client', installed: isDir(join(home, '.lunarclient', 'profiles')) ? [] : [join(home, '.lunarclient')], mods: [] }
  ]
  return clients.filter((c) => c.installed.some((p) => existsSync(p))).flatMap((c) => {
    const folders = c.mods.flatMap((d) => modFolders(d))
    return folders.length
      ? folders.map((m) => found(c.name, { name: `${c.name} ${m.mcVersion}`, dir: minecraft, mcVersion: m.mcVersion, loader: m.loader, loaderVersion: null }, { modsDir: m.dir }))
      : [found(c.name, { name: c.name, dir: minecraft, ...UNKNOWN })]
  })
}
