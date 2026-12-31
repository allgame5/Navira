import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { copyGameDir } from '../src/main/services/import/copy.ts'
import { findAll, inspect, type Places } from '../src/main/services/import/sources.ts'
import { describeVersion, parseLog, parseVersionId, readIni } from '../src/main/services/import/common.ts'

const temp = (): string => mkdtempSync(join(tmpdir(), 'navira-import-test-'))
const put = (root: string, files: Record<string, string | object>): void => {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), typeof content === 'string' ? content : JSON.stringify(content))
  }
}

async function modrinthDb(file: string, sql: string): Promise<void> {
  const { DatabaseSync } = await import('node:sqlite')
  mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec(sql)
  db.close()
}

test('findet Instanzen aller Launcher an den üblichen Orten', async () => {
  const home = temp()
  const appData = join(home, 'AppData')
  const places: Places = { platform: 'win32', home, appData, localData: appData }
  put(appData, {
    'PrismLauncher/prismlauncher.cfg': '[General]\nInstanceDir=instances\n',
    'PrismLauncher/instances/fo/instance.cfg': '[General]\nname=F\\xfcr \\x201eFreunde\\x201c\nOverrideMemory=true\nMaxMemAlloc=5000\nlastLaunchTime=1766000000000\ntotalTimePlayed=90\nOverrideJavaArgs=true\nJvmArgs="-Xmx3G -XX:+UseZGC"\n',
    'PrismLauncher/instances/fo/mmc-pack.json': { components: [{ uid: 'net.minecraft', version: '1.21.4' }, { uid: 'net.fabricmc.fabric-loader', version: '0.16.9' }] },
    'PrismLauncher/instances/fo/minecraft/options.txt': '',
    'PrismLauncher/instances/kaputt/mmc-pack.json': '{',
    'ATLauncher/instances/c/instance.json': { id: '1.20.1', launcher: { name: 'Create', loaderVersion: { type: 'Forge', version: '47.2.0' } } },
    '.minecraft/launcher_profiles.json': {
      profiles: {
        a: { type: 'latest-release', name: '', lastVersionId: 'latest-release', lastUsed: '2026-12-01T10:00:00.000Z' },
        b: { type: 'latest-snapshot', name: '', lastVersionId: 'latest-snapshot', lastUsed: '1970-01-02T00:00:00.000Z' },
        c: { type: 'custom', name: 'OptiFine', lastVersionId: '1.8.9-OptiFine_HD_U_M5' }
      }
    },
    '.minecraft/versions/1.8.9-OptiFine_HD_U_M5/1.8.9-OptiFine_HD_U_M5.json': { inheritsFrom: '1.8.9' },
    'ModrinthApp/profiles/Cobble/options.txt': ''
  })
  put(home, { 'curseforge/minecraft/Instances/ATM/minecraftinstance.json': { name: 'All the Mods', gameVersion: '1.21.1', baseModLoader: { name: 'neoforge-21.1.95' }, isMemoryOverride: true, allocatedMemory: 8192 } })
  await modrinthDb(join(appData, 'ModrinthApp', 'app.db'), `
    CREATE TABLE settings (custom_dir TEXT); INSERT INTO settings VALUES (NULL);
    CREATE TABLE instances (id TEXT, path TEXT, applied_content_set_id TEXT, name TEXT, last_played INTEGER, submitted_time_played INTEGER, recent_time_played INTEGER);
    CREATE TABLE instance_content_sets (id TEXT, instance_id TEXT, game_version TEXT, loader TEXT, loader_version TEXT);
    INSERT INTO instances VALUES ('i', 'Cobble', 's', 'Cobblemon', 1766000000, 50, 10), ('j', 'weg', 's', 'Gelöscht', NULL, 0, 0);
    INSERT INTO instance_content_sets VALUES ('s', 'i', '1.21.1', 'fabric', '0.16.9');`)

  const list = await findAll('26.4.1', places)
  const short = Object.fromEntries(list.map((f) => [f.name, [f.launcher, f.mcVersion, f.loader, f.loaderVersion]]))
  assert.deepEqual(short, {
    'Für „Freunde“': ['Prism Launcher', '1.21.4', 'fabric', '0.16.9'],
    'All the Mods': ['CurseForge', '1.21.1', 'neoforge', '21.1.95'],
    Cobblemon: ['Modrinth App', '1.21.1', 'fabric', '0.16.9'],
    Create: ['ATLauncher', '1.20.1', 'forge', '47.2.0'],
    'Latest Release': ['Minecraft Launcher', '26.4.1', 'vanilla', null],
    OptiFine: ['Minecraft Launcher', '1.8.9', 'vanilla', null]
  })
  const prism = list.find((f) => f.launcher === 'Prism Launcher')!
  assert.deepEqual([prism.ramMb, prism.jvmArgs, prism.playTimeSec, prism.lastPlayed], [5000, '-XX:+UseZGC', 90, 1766000000000])
  assert.deepEqual([list.find((f) => f.name === 'Cobblemon')!.playTimeSec, list.find((f) => f.name === 'Cobblemon')!.lastPlayed], [60, 1766000000000])
})

test('GDLauncher, XMCL, FTB, Technic, BetaCraft, HMCL, TLauncher, SKLauncher', async () => {
  const home = temp()
  const app = join(home, 'Roaming')
  const local = join(home, 'Local')
  const elsewhere = join(home, 'verschoben')
  const game = (dir: string): Record<string, string> => ({ [`${dir}/options.txt`]: '' })
  put(home, {
    'Roaming/gdlauncher_carbon/runtime_path_override': elsewhere,
    'verschoben/instances/A/instance.json': { name: 'GD neu', seconds_played: 60, last_played: '2026-12-01T10:00:00Z', game_configuration: { version: { release: '1.21.1', modloaders: [{ type: 'Neoforge', version: '21.1.95' }] }, memory: { min_mb: 1, max_mb: 5000 } } },
    ...game('verschoben/instances/A/instance'),
    'Roaming/gdlauncher_next/instances/GD alt/config.json': { loader: { loaderType: 'forge', mcVersion: '1.16.5', loaderVersion: '1.16.5-36.2.0' }, timePlayed: 2 },
    'Roaming/xmcl/root': join(home, 'xm'), 'Roaming/xmcl/instances.json': { instances: [join(home, 'extern'), 'intern'] },
    'xm/instances/X/instance.json': { name: 'XM', runtime: { minecraft: '1.20.1', forge: '', neoForged: '', fabricLoader: '0.16.9', quiltLoader: '' }, playtime: 60000 },
    'extern/instance.json': { name: 'XM extern', runtime: { minecraft: '1.20.1', forge: '47.2.0' } },
    'Local/.ftba/instances/u-u-i-d/instance.json': { name: 'FTB', mcVersion: '1.21.1', modLoader: 'neoforge-21.1.95', memory: 6000 },
    'Local/.ftba/storage/settings.json': { instanceLocation: join(home, 'ftb2') },
    'ftb2/v/instance.json': { name: 'FTB vanilla', mcVersion: '1.21.1', modLoader: '' },
    'Roaming/.technic/modpacks/tekkit/bin/version.json': { id: '1.12.2-Forge14.23.5.2860', libraries: [{ name: 'net.minecraftforge:forge:1.12.2-14.23.5.2860' }], inheritsFrom: '1.12.2' },
    'Roaming/.technic/installedPacks': { installedPacks: { x: { directory: '%MODPACKS%\\tekkit' } } },
    'Roaming/.betacraft/launcher/instances/Alt.txt': 'name:Alt\nversion:b1.7.3\ngameDir:' + join(home, 'beta') + '\n', 'beta/saves/w/level.dat': '',
    'Roaming/.hmcl/config/user-game-directories.json': { directories: [{ id: 'a', path: join(home, 'hm') }] },
    'hm/versions/Pack/Pack.json': { id: 'Pack', patches: [{ id: 'game', version: '1.20.1' }, { id: 'fabric', version: '0.16.9' }] }, ...game('hm/versions/Pack'),
    '.tlauncher/tlauncher-2.0.properties': `minecraft.gamedir=${join(home, 'tl').replaceAll('\\', '\\\\')}\nlogin.version.game=Fabric 1.20.1\n`,
    'tl/options.txt': '', 'tl/versions/Fabric 1.20.1/Fabric 1.20.1.json': { libraries: [{ name: 'net.fabricmc:fabric-loader:0.15.0' }, { name: 'net.fabricmc:intermediary:1.20.1' }] },
    'tl/versions/Mein Pack/Mein Pack.json': { arguments: { game: ['--fml.forgeVersion', '47.2.0', '--fml.mcVersion', '1.20.1'] } }, ...game('tl/versions/Mein Pack'),
    'Roaming/.tlauncher/legacy.properties': `minecraft.gamedir:${join(home, 'tll')}\n`, ...game('tll/home/1.12.2'),
    'Roaming/sklauncher/launcher_profiles.json': { profiles: { s: { name: 'SK', lastVersionId: '1.19.4', gameDir: join(home, 'beta') } } }
  })
  const list = await findAll(null, { platform: 'win32', home, appData: app, localData: local })
  assert.deepEqual(list.map((f) => [f.launcher, f.name, f.mcVersion, f.loader, f.loaderVersion].join(' | ')).sort(), [
    'BetaCraft | Alt | b1.7.3 | vanilla | ',
    'FTB App | FTB vanilla | 1.21.1 | vanilla | ',
    'FTB App | FTB | 1.21.1 | neoforge | 21.1.95',
    'GDLauncher | GD alt | 1.16.5 | forge | 36.2.0',
    'GDLauncher | GD neu | 1.21.1 | neoforge | 21.1.95',
    'HMCL | Pack | 1.20.1 | fabric | 0.16.9',
    'SKLauncher | SK | 1.19.4 | vanilla | ',
    'TL Legacy | 1.12.2 | 1.12.2 | vanilla | ',
    'TLauncher | Fabric 1.20.1 | 1.20.1 | fabric | 0.15.0',
    'TLauncher | Mein Pack | 1.20.1 | forge | 47.2.0',
    'Technic Launcher | tekkit | 1.12.2 | forge | 14.23.5.2860',
    'XMCL | XM extern | 1.20.1 | forge | 47.2.0',
    'XMCL | XM | 1.20.1 | fabric | 0.16.9'
  ].sort())
  assert.equal(list.find((f) => f.name === 'GD neu')!.dir, join(elsewhere, 'instances', 'A', 'instance'))
})

test('NoRisk Client: eigene Profile, geteilte Ordner, ohne die Mods von NoRisk selbst', async () => {
  const home = temp()
  const app = join(home, 'Roaming')
  const profiles = 'Roaming/norisk/NoRiskClientV3/data/profiles'
  put(home, {
    [`${profiles}/noriskclient/new/options.txt`]: 'fov:0.5', [`${profiles}/noriskclient/new/saves/w/level.dat`]: '',
    [`${profiles}/noriskclient/new/mods/nrc-1.21.4-fabric-ab12/sodium.jar`]: '', [`${profiles}/noriskclient/new/mods/nrc-1.21.4-fabric-ab12/norisk-core.jar`]: '',
    [`${profiles}/noriskclient/new/mods/nrc-1.21.11-fabric/norisk-core.jar`]: '',
    [`${profiles}/Allein/options.txt`]: '', [`${profiles}/Allein/mods/eigene.jar`]: '', [`${profiles}/Allein/custom_mods/alt.jar`]: '',
    [`${profiles}/groups/pvp/options.txt`]: ''
  })
  await modrinthDb(join(app, 'norisk', 'NoRiskClientV3', 'meta', 'app.db'), `
    CREATE TABLE profiles (id TEXT, name TEXT, path TEXT, game_version TEXT, loader TEXT, loader_version TEXT, last_played INTEGER, group_name TEXT, use_shared_minecraft_folder INTEGER, playtime_seconds INTEGER, settings TEXT);
    CREATE TABLE profile_mods (profile_id TEXT, file_name TEXT, file_name_override TEXT);
    INSERT INTO profiles VALUES ('ab000000-0000-0000-0000-000000000012', 'Mein NRC', 'x', '1.21.4', 'fabric', '0.16.9', 1766000000, 'NRC', 1, 60, '{"memory":{"min":1024,"max":5000}}'),
      ('cc000000-0000-0000-0000-0000000000dd', 'Allein', 'Allein', '1.20.1', 'forge', '47.2.0', NULL, 'modpacks', 1, 0, '{}'), ('ee000000-0000-0000-0000-0000000000ff', 'PvP', 'y', '1.8.9', 'vanilla', NULL, NULL, 'PvP', 1, 0, '{}');
    INSERT INTO profile_mods VALUES ('ab000000-0000-0000-0000-000000000012', 'sodium.jar', NULL);`)
  const list = await findAll(null, { platform: 'win32', home, appData: app, localData: join(home, 'Local') })
  assert.deepEqual(list.map((f) => [f.launcher, f.name, f.mcVersion, f.loader, f.modFiles!.map((m) => m.split(/[\\/]/).at(-1)).join()].join(' | ')).sort(), [
    'NoRisk Client | Allein | 1.20.1 | forge | eigene.jar,alt.jar', 'NoRisk Client | Mein NRC | 1.21.4 | fabric | sodium.jar',
    'NoRisk Client | NoRisk 1.21.11 | 1.21.11 | fabric | ', 'NoRisk Client | PvP | 1.8.9 | vanilla | '
  ])
  const nrc = list.find((f) => f.name === 'Mein NRC')!
  assert.deepEqual([nrc.ramMb, nrc.playTimeSec], [5000, 60])
  const to = join(temp(), 'neu')
  await copyGameDir(nrc.dir, to, nrc.loader, new AbortController().signal, () => {}, nrc)
  assert.deepEqual([readdirSync(to).sort(), readdirSync(join(to, 'mods'))], [['mods', 'options.txt', 'saves'], ['sodium.jar']])

  // Bis 2025 standen die Profile in einer JSON-Datei.
  const old = temp()
  put(old, { 'launcher_config.json': { custom_game_directory: join(old, 'spiele') }, 'spiele/profiles/a/options.txt': '', 'data/profiles.json': [{ id: 'x', name: 'Alt', path: 'a', game_version: '1.21.1', loader: 'fabric', loader_version: null, mods: [] }] })
  assert.deepEqual((await inspect(old, null)).map((f) => [f.launcher, f.name, f.mcVersion]), [['NoRisk Client', 'Alt', '1.21.1']])
})

test('Lunar, Feather, LabyMod und Badlion', async () => {
  const home = temp()
  const app = join(home, 'Roaming')
  put(home, {
    '.lunarclient/profiles/PvP/options.txt': '', '.lunarclient/profiles/PvP/versions/1.21.4/x': '', '.lunarclient/profiles/PvP/mods/fabric-1.21.4/a.jar': '',
    '.lunarclient/profiles/1.8/.minecraft/options.txt': '',
    'Roaming/.minecraft/options.txt': '', 'Roaming/.minecraft/saves/w/level.dat': '', 'Roaming/.minecraft/mods/fremd.jar': '',
    'Roaming/.feather/user-mods/1.21.1-fabric/zoom.jar': '', 'Roaming/.feather/libraries/mods/1.20.1/lib.jar': '',
    'Roaming/.minecraft/labymod-neo/addons/x.jar': '', 'Roaming/.minecraft/BLClient18/x': ''
  })
  const list = await findAll(null, { platform: 'win32', home, appData: app, localData: join(home, 'Local') })
  assert.deepEqual(list.map((f) => [f.launcher, f.name, f.mcVersion, f.loader].join(' | ')).sort(), [
    'Badlion Client | Badlion Client |  | vanilla', 'Feather Client | Feather Client 1.21.1 | 1.21.1 | fabric', 'LabyMod | LabyMod |  | vanilla',
    'Lunar Client | 1.8 | 1.8 | vanilla', 'Lunar Client | PvP | 1.21.4 | fabric'
  ])
  // Die Mods kommen aus dem Ordner des Clients, nicht aus dem von Minecraft.
  const feather = list.find((f) => f.launcher === 'Feather Client')!
  const to = join(temp(), 'neu')
  await copyGameDir(feather.dir, to, feather.loader, new AbortController().signal, () => {}, feather)
  assert.deepEqual([readdirSync(join(to, 'mods')), readdirSync(to).sort()], [['zoom.jar'], ['mods', 'options.txt', 'saves']])
})

test('von Android kopierte Ordner: PojavLauncher, MojoLauncher, MCinaBox', async () => {
  const root = temp()
  put(root, {
    'PojavLauncher/.minecraft/launcher_profiles.json': { profiles: { a: { name: 'Pack', lastVersionId: 'fabric-loader-0.16.9-1.21.1', gameDir: './custom_instances/pack' }, b: { name: 'Alt', lastVersionId: '1.7.10' } } },
    'PojavLauncher/custom_instances/pack/options.txt': '',
    'MojoLauncher/instances/eins/mojo_instance.json': { name: 'Mojo', versionId: '1.20.4' }, 'MojoLauncher/instances/zwei/mojo_instance.json': { name: 'Geteilt', versionId: 'latest_release', sharedData: true }, 'MojoLauncher/shared_dir/options.txt': '',
    'MCinaBox/gamedir/options.txt': '', 'MCinaBox/gamedir/versions/1.16.5/1.16.5.json': { id: '1.16.5' }
  })
  const names = async (dir: string): Promise<string[]> => (await inspect(join(root, dir), null)).map((f) => [f.launcher, f.name, f.mcVersion, f.loader].join(' | ')).sort()
  assert.deepEqual(await names('PojavLauncher'), ['PojavLauncher | Alt | 1.7.10 | vanilla', 'PojavLauncher | Pack | 1.21.1 | fabric'])
  assert.deepEqual(await names('MojoLauncher'), ['MojoLauncher | Geteilt |  | vanilla', 'MojoLauncher | Mojo | 1.20.4 | vanilla'])
  assert.deepEqual(await names('MCinaBox'), ['MCinaBox | 1.16.5 | 1.16.5 | vanilla'])
})

test('Modrinth App vor Ende 2026', async () => {
  const root = temp()
  put(root, { 'profiles/alt/options.txt': '' })
  await modrinthDb(join(root, 'app.db'), `
    CREATE TABLE profiles (path TEXT, name TEXT, game_version TEXT, mod_loader TEXT, mod_loader_version TEXT, last_played INTEGER, submitted_time_played INTEGER, recent_time_played INTEGER);
    INSERT INTO profiles VALUES ('alt', 'Alt', '1.20.1', 'quilt', '0.26.0', NULL, 0, 0);`)
  assert.deepEqual((await inspect(root, null)).map((f) => [f.name, f.loader, f.loaderVersion, f.lastPlayed]), [['Alt', 'quilt', '0.26.0', null]])
})

test('ein selbst gewählter Ordner: einzelne Instanz, ganzer Launcher oder gar nichts', async () => {
  const root = temp()
  const pack = { components: [{ uid: 'net.minecraft', version: '1.20.1' }] }
  put(root, {
    'MultiMC/instances/eins/mmc-pack.json': pack, 'MultiMC/instances/eins/.minecraft/options.txt': '',
    'spiel/mods/a.jar': '', 'spiel/logs/latest.log': '[main/INFO]: Loading Minecraft 1.21.4 with Fabric Loader 0.16.9\n',
    'leer/readme.txt': ''
  })
  const names = async (dir: string): Promise<string[]> => (await inspect(join(root, dir), null)).map((f) => `${f.name} ${f.mcVersion} ${f.loader}`)
  assert.deepEqual(await names('MultiMC'), ['eins 1.20.1 vanilla'])
  assert.deepEqual(await names('MultiMC/instances/eins'), ['eins 1.20.1 vanilla'])
  assert.deepEqual(await names('spiel'), ['spiel 1.21.4 fabric'])
  assert.deepEqual(await names('leer'), [])
})

test('Versionsnamen, Protokoll und Einstellungsdateien', () => {
  const v = (id: string, inherits?: string): unknown => { const r = parseVersionId(id, inherits); return r && [r.mcVersion, r.loader, r.loaderVersion] }
  assert.deepEqual(v('fabric-loader-0.16.9-1.21.4'), ['1.21.4', 'fabric', '0.16.9'])
  assert.deepEqual(v('1.20.1-forge-47.2.0'), ['1.20.1', 'forge', '47.2.0'])
  assert.deepEqual(v('1.8.9-forge1.8.9-11.15.1.2318-1.8.9', '1.8.9'), ['1.8.9', 'forge', '11.15.1.2318-1.8.9'])
  assert.deepEqual(v('neoforge-21.1.95', '1.21.1'), ['1.21.1', 'neoforge', '21.1.95'])
  assert.deepEqual(v('26.4.1'), ['26.4.1', 'vanilla', null])
  assert.equal(v('irgendwas'), null)
  assert.deepEqual(parseLog('args [--fml.neoForgeVersion, 21.1.95, --fml.fmlVersion, 4, --fml.mcVersion, 1.21.1]'), { mcVersion: '1.21.1', loader: 'neoforge', loaderVersion: '21.1.95' })
  assert.deepEqual(readIni('[General]\nname="A=B"\npfad=C:\\\\Spiele\n'), { name: 'A=B', pfad: 'C:\\Spiele' })
})

test('Versionsdateien: Loader aus Bibliotheken und Bestandteilen', () => {
  assert.deepEqual(describeVersion({ libraries: [{ name: 'org.quiltmc:quilt-loader:0.26.0' }, { name: 'net.fabricmc:intermediary:1.20.1' }] }, 'Mein Pack'), { mcVersion: '1.20.1', loader: 'quilt', loaderVersion: '0.26.0' })
  assert.deepEqual(describeVersion({ patches: [{ id: 'game', version: '1.21.1' }, { id: 'neoforge', version: '21.1.95' }] }, 'x'), { mcVersion: '1.21.1', loader: 'neoforge', loaderVersion: '21.1.95' })
  assert.equal(describeVersion({}, 'ohne Angaben'), null)
})

test('kopiert Welten und Mods, aber weder Spieldateien noch Protokolle', async () => {
  const from = temp()
  const to = join(temp(), 'neu')
  put(from, {
    'saves/Welt/level.dat': 'welt', 'saves/Welt/session.lock': '', 'mods/a.jar': 'mod', 'config/versions/x.json': '1', 'options.txt': 'fov:1',
    'versions/1/1.jar': '', 'assets/x': '', 'logs/latest.log': '', 'launcher_accounts.json': 'geheim'
  })
  symlinkSync(from, join(from, 'saves', 'kreis'))
  const seen: number[] = []
  await copyGameDir(from, to, 'fabric', new AbortController().signal, (p) => seen.push(p.doneBytes / p.totalBytes))
  const files = (dir: string): string[] => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name).slice(dir.length + 1)).sort()
  assert.deepEqual(files(to), ['config/versions/x.json', 'mods/a.jar', 'options.txt', 'saves/Welt/level.dat'])
  assert.equal(seen.at(-1), 1)
  assert.ok(existsSync(join(from, 'mods/a.jar')))

  // Ohne Loader würden Mods nur stören.
  const plain = join(temp(), 'neu')
  await copyGameDir(from, plain, 'vanilla', new AbortController().signal, () => {})
  assert.equal(existsSync(join(plain, 'mods')), false)
  await assert.rejects(copyGameDir(from, join(temp(), 'x'), 'fabric', AbortSignal.abort(), () => {}))
})
