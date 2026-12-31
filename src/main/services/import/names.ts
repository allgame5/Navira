/**
 * Schönere Namen für Ordner bekannter Launcher und Clients. Gefunden werden auch alle, die hier fehlen:
 * discover.ts erkennt Instanzen am Inhalt, diese Liste beschriftet sie nur.
 */
const NAMES = [
  'AstralRinth', 'Arctic Launcher', 'ATLauncher', 'BakaXL', 'Badlion Client', 'Batmod', 'BetaCraft', 'Boze', 'CheatBreaker', 'Cosmic Client', 'Crystal Launcher', 'CurseForge', 'Dawn', 'ElyPrism Launcher',
  'Essential', 'Feather Client', 'Fjord Launcher', 'Freesm Launcher', 'FTB App', 'GDLauncher', 'Glacier Client', 'Helios Launcher', 'HMCL', 'Impact', 'KLauncher', 'LabyMod', 'LiquidLauncher', 'Lunar Client',
  'ManyMC', 'Meteor Client', 'Modrinth App', 'MultiMC', 'NoRisk Client', 'OneClient', 'OneLauncher', 'Paladium', 'PandoraLauncher', 'PCL', 'PineconeMC', 'PollyMC', 'PolyMC', 'Prism Launcher', 'PvPLounge',
  'QuantumLauncher', 'RusherHack', 'Salwyrr', 'Shard Launcher', 'Shattered Prism', 'Silent Client', 'SJMCL', 'SKLauncher', 'SkyClient', 'Solar Tweaks', 'Technic Launcher', 'Tecknix', 'TLauncher', 'UltimMC',
  'Void Launcher', 'Wurst', 'XMCL'
]
const OTHER_FOLDERS: Record<string, string> = {
  norisk: 'NoRisk Client', noriskclientv3: 'NoRisk Client', ftba: 'FTB App', theseus: 'Modrinth App', commodrinththeseus: 'Modrinth App', gdlaunchercarbon: 'GDLauncher', gdlaunchernext: 'GDLauncher',
  labymodneo: 'LabyMod', plaincraftlauncher2: 'PCL', plaincraftlauncher: 'PCL', legacylauncher: 'TL Legacy', xminecraftlauncher: 'XMCL', hellominecraftlauncher: 'HMCL', minecraft: 'Minecraft Launcher'
}
const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const short = (s: string): string => slug(s).replace(/(launcher|client|app)$/, '') || slug(s)
const BY_SLUG = new Map([...NAMES.flatMap((n) => [[short(n), n], [slug(n), n]] as const), ...Object.entries(OTHER_FOLDERS)])

export const knownName = (folder: string): string | null => BY_SLUG.get(slug(folder)) ?? BY_SLUG.get(short(folder)) ?? null

/** „.cool-client“ → „Cool Client“ */
export const prettyName = (folder: string): string =>
  folder.replace(/^\.+/, '').replace(/[-_.]+/g, ' ').trim().replace(/(^|\s)([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase()) || folder
