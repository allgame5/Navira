import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { lunar, lunarRoot, sharedClients } from './clients.ts'
import { found, isDir, isGameDir, subfolders, type Found } from './common.ts'
import { guess } from './guess.ts'
import { norisk } from './norisk.ts'
import { atlauncher, curseforge, modrinth, official, prism, prismRoot } from './launchers.ts'
import {
  betacraftRoot, everyVersion, ftb, ftbRoot, gdlauncher, gdlauncherOld, gdlauncherRoot, hmclRoot, isHmclHome, isolated, mojo, technic, technicRoot, tlauncherRoot, xmcl, xmclRoot
} from './more-launchers.ts'

export type { Found } from './common.ts'

/** Ohne Angaben eines Launchers zählen Protokoll, Welten und Mods. Sagt nichts davon etwas, wählt der Nutzer die Version. */
function plain(dir: string): Found | null {
  if (!isGameDir(dir)) return null
  const name = /^\.?minecraft$/i.test(basename(dir)) ? basename(dirname(dir)) : basename(dir)
  const { sure, name: own, ...version } = guess(dir)
  return found('', { name: own ?? name, dir, ...version }, { guessed: !sure })
}

/** Eine einzelne Instanz. Die Dateien unterscheiden sich am Inhalt, auch wenn mehrere Launcher sie instance.json nennen. */
export const knownInstance = (d: string): Found | null =>
  prism(d) ?? curseforge(d) ?? atlauncher(d) ?? gdlauncher(d) ?? xmcl(d) ?? ftb(d) ?? mojo(d) ?? technic(d) ?? gdlauncherOld(d) ??
  (/[\\/]\.lunarclient[\\/]profiles$/.test(dirname(d)) ? lunar(d) : null)

/** Eine Instanz, der Ordner eines Launchers oder ein Ordner voller Instanzen */
export async function inspect(dir: string, latest: string | null): Promise<Found[]> {
  const single = knownInstance(dir)
  if (single) return [single]
  const isPrism = ['prismlauncher.cfg', 'polymc.cfg', 'multimc.cfg'].some((f) => existsSync(join(dir, f)))
  // Von einem Android-Gerät kopiert liegt .minecraft eine Ebene tiefer.
  const inner = join(dir, '.minecraft')
  const android = /pojav/i.test(dir) ? 'PojavLauncher' : /mcinabox/i.test(dir) ? 'MCinaBox' : undefined
  for (const search of [
    () => norisk(dir), () => modrinth(dir), () => (isPrism ? prismRoot(dir, 'Prism Launcher') : []), () => gdlauncherRoot(dir), () => xmclRoot(dir), () => ftbRoot(dir), () => technicRoot(dir),
    () => betacraftRoot(dir), () => lunarRoot(dir), () => (isHmclHome(dir) ? hmclRoot(join(dir, '.hmcl'), dir) : []),
    () => [...official(dir, latest, android), ...isolated(dir, android)], () => [...official(inner, latest, android), ...isolated(inner, android)],
    () => ['.', 'instances', 'Instances', join('minecraft', 'Instances'), 'profiles', 'modpacks'].map((p) => subfolders(join(dir, p)).flatMap((d) => knownInstance(d) ?? [])).find((l) => l.length) ?? [],
    () => everyVersion(dir, android ?? ''), () => everyVersion(inner, android ?? ''), () => everyVersion(join(dir, 'gamedir'), android ?? ''),
    () => [plain(dir) ?? plain(inner) ?? []].flat(),
    () => subfolders(dir).flatMap((d) => plain(d) ?? [])
  ]) {
    const list = await search()
    if (list.length) return unique(list)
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
  const { platform, home, appData, localData } = places
  const flatpak = (id: string, ...rest: string[]): string => join(home, '.var', 'app', id, ...rest)
  /** Ordner nach alter Sitte: Punkt davor, außer auf dem Mac */
  const dotted = (name: string): string => platform === 'win32' ? join(appData, `.${name}`) : platform === 'darwin' ? join(appData, name) : join(home, `.${name}`)
  const minecraft = dotted('minecraft')
  /** Diese Launcher werden nur entpackt und liegen, wo der Nutzer sie hingelegt hat. */
  const portable = (name: string): string[] => [home, join(home, 'Desktop'), join(home, 'Downloads'), join(home, 'Documents'), join(localData, 'Programs'), ...(platform === 'win32' ? ['C:\\', 'D:\\'] : [])].map((d) => join(d, name))
  const sklauncher = isDir(join(minecraft, 'sklauncher'))

  const searches: (() => Found[] | Promise<Found[]>)[] = [
    ...[join(appData, 'norisk', 'NoRiskClientV3'), join(appData, 'noriskclientv3'), join(appData, 'gg.norisk.NoRiskClientV3')].map((d) => () => norisk(d)),
    ...[join(appData, 'PrismLauncher'), flatpak('org.prismlauncher.PrismLauncher', 'data', 'PrismLauncher')].map((d) => () => prismRoot(d, 'Prism Launcher')),
    ...[join(appData, 'PolyMC'), flatpak('org.polymc.PolyMC', 'data', 'PolyMC')].map((d) => () => prismRoot(d, 'PolyMC')),
    ...[join(appData, 'multimc'), ...portable('MultiMC')].map((d) => () => prismRoot(d, 'MultiMC')),
    ...[join(home, 'curseforge', 'minecraft', 'Instances'), join(home, 'Documents', 'curseforge', 'minecraft', 'Instances'), join(home, 'Documents', 'Curse', 'Minecraft', 'Instances')]
      .map((d) => () => subfolders(d).flatMap((x) => curseforge(x) ?? [])),
    ...[join(appData, 'ModrinthApp'), join(appData, 'com.modrinth.theseus'), flatpak('com.modrinth.ModrinthApp', 'data', 'ModrinthApp')].map((d) => () => modrinth(d)),
    ...[join(appData, 'ATLauncher'), join(appData, 'atlauncher'), flatpak('com.atlauncher.ATLauncher', 'data')].map((d) => () => subfolders(join(d, 'instances')).flatMap((x) => atlauncher(x) ?? [])),
    ...[join(appData, 'gdlauncher_carbon'), join(appData, 'gdlauncher_next'), join(home, '.config', 'gdlauncher_next')].map((d) => () => gdlauncherRoot(d)),
    ...[join(appData, 'xmcl'), join(home, '.config', 'xmcl')].map((d) => () => xmclRoot(d)),
    ...[join(localData, '.ftba'), join(home, '.ftba')].map((d) => () => ftbRoot(d)),
    ...[dotted('technic')].map((d) => () => technicRoot(d)),
    ...[dotted('betacraft')].map((d) => () => betacraftRoot(d)),
    ...[join(home, '.lunarclient'), flatpak('com.lunarclient.LunarClient', '.lunarclient')].map((d) => () => lunarRoot(d)),
    () => hmclRoot(platform === 'linux' ? join(appData, 'hmcl') : dotted('hmcl')),
    ...[...portable('.'), ...portable('HMCL')].filter(isHmclHome).map((d) => () => hmclRoot(join(d, '.hmcl'), d)),
    ...[...new Set([join(home, '.tlauncher'), join(appData, '.tlauncher'), join(appData, 'tlauncher')])].map((d) => () => tlauncherRoot(d, minecraft)),
    () => official(join(appData, 'sklauncher'), latest, 'SKLauncher'),
    () => official(minecraft, latest, sklauncher && !existsSync(join(minecraft, 'launcher_accounts.json')) ? 'SKLauncher' : undefined),
    () => isolated(minecraft),
    ...[flatpak('com.mojang.Minecraft', '.minecraft'), flatpak('com.mojang.Minecraft', 'data', 'minecraft')].map((d) => () => official(d, latest)),
    () => sharedClients(minecraft, home, appData, localData)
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

/** Derselbe Ordner mit derselben Version ist dieselbe Instanz, auch wenn zwei Launcher sie kennen. Der erste zählt. */
export function unique(list: Found[]): Found[] {
  const seen = new Set<string>()
  return list.filter((f) => {
    const keys = [`${f.dir}|${f.modsDir ?? ''}|${f.mcVersion || f.launcher}|${f.loader}${f.dir.endsWith('minecraft') || f.modFiles ? `|${f.name}` : ''}`.toLowerCase()]
    if (keys.some((k) => seen.has(k))) return false
    keys.forEach((k) => seen.add(k))
    return true
  })
}
