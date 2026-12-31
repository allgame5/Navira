/**
 * Schönere Namen für Ordner bekannter Launcher und Clients. Gefunden werden auch alle, die hier fehlen:
 * discover.ts erkennt Instanzen am Inhalt, diese Liste beschriftet sie nur.
 */
export const NAMES = [
  'Amethyst', 'AnjoCaido', 'Arctic Launcher', 'Ares Client', 'Arial Client', 'Aristois', 'AstralRinth', 'ATLauncher', 'Axolotl Client', 'Badlion Client', 'BakaXL',
  'Batmod', 'BetaCraft', 'BleachHack', 'Bloomware', 'Boze', 'CheatBreaker', 'Cloud Client', 'CM Client', 'Coffee Client', 'Cosmic Client', 'CraftRise', 'Cristalix',
  'Crystal Launcher', 'CurseForge', 'Dawn', 'Dragonfly Client', 'ElyPrism Launcher', 'Entropy', 'Essential', 'Eufonia Client', 'Excalibur Craft', 'Exhibition',
  'Feather Client', 'Feed The Beast', 'Fjord Launcher', 'FLauncher', 'FlowCross', 'Flux', 'ForgeHax', 'Freesm Launcher', 'FTB App', 'Future Client', 'GameSense',
  'GDLauncher', 'Glacier Client', 'GummerCraft Launcher', 'Helios Launcher', 'HMCL', 'Huzuni', 'Hyperium', 'Hypnotic', 'Impact', 'Inertia', 'Jex', 'Jigsaw', 'KAMI Blue',
  'Keinett Launcher', 'KLauncher', 'Konas', 'LabyMod', 'Lambda', 'LauncherFenix', 'LiquidBounce', 'LiquidLauncher', 'LoliLand', 'Lunar Client', 'Magic Launcher',
  'ManyMC', 'Mathax', 'McSkill', 'Meteor Client', 'MineDed', 'MineLand', 'Mio', 'Modrinth App', 'Monoryx', 'Moon Client', 'MultiMC', 'NationsGlory', 'Nitrolaunch',
  'Nodus', 'NoRisk Client', 'Novoline', 'OneClient', 'OneLauncher', 'OpenLauncher', 'Paladium', 'PandoraLauncher', 'PCL', 'Phobos', 'PineconeMC', 'PollyMC', 'PolyMC',
  'PortableMC', 'Prestige Client', 'Prism Launcher', 'PrismLauncher Cracked', 'PvPLounge', 'QuantumLauncher', 'Raven', 'Rise Client', 'RLauncher', 'RusherHack',
  'SalHack', 'Salwyrr', 'Shard Launcher', 'Shattered Prism', 'Shiginima Launcher', 'Sigma', 'Silent Client', 'SimpleMinecraft', 'SJMCL', 'SkillClient', 'SKLauncher',
  'SkyClient', 'Soar Client', 'Solar Client', 'Solar Tweaks', 'Sonoyuncu', 'StreamCraft', 'TeamExtreme Launcher', 'Technic Launcher', 'Tecknix', 'Tenacity', 'Tensor',
  'ThunderHack', 'Titan Launcher', 'TLauncher', 'UltimMC', 'Untitled Minecraft Launcher', 'VimeWorld', 'Void Launcher', 'VoidsWrath', 'Vortex Launcher', 'Wolfram',
  'Wurst', 'XMCL', 'Zeroday', 'Zircon Launcher'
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
