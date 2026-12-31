import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { copyGameDir } from '../src/main/services/import/copy.ts'
import { findAll, inspect, parseLog, parseVersionId, readIni, type Places } from '../src/main/services/import/sources.ts'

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
