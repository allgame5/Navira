import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { gzipSync, strToU8, zipSync } from 'fflate'
import { string, writeNbt } from '../src/main/core/nbt.ts'
import { discover } from '../src/main/services/import/discover.ts'
import { fromMetadata } from '../src/main/services/import/guess.ts'
import { knownName, NAMES, prettyName } from '../src/main/services/import/names.ts'
import type { Places } from '../src/main/services/import/sources.ts'

type Files = Record<string, string | object | Uint8Array>
const put = (root: string, files: Files): void => {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), typeof content === 'string' || content instanceof Uint8Array ? content : JSON.stringify(content))
  }
}
const world = (version: string): Uint8Array =>
  gzipSync(writeNbt(new Map([['Data', { type: 10, value: new Map([['Version', { type: 10, value: new Map([['Name', string(version)]]) }]]) }]])))
const jar = (file: string): Uint8Array => zipSync({ [file]: strToU8('{}') })
const OPTIONS = 'version:4189\nfov:0.0\nrenderDistance:12\n'

function setup(): { root: string; places: Places } {
  const root = mkdtempSync(join(tmpdir(), 'navira-discover-'))
  return { root, places: { platform: 'win32', home: root, appData: join(root, 'AppData', 'Roaming'), localData: join(root, 'AppData', 'Local') } }
}
const search = async (places: Places, extra: { known?: string[]; skip?: string[]; maxMs?: number } = {}): ReturnType<typeof discover> => discover({ places, known: [], skip: [], ...extra })

/** So unterschiedlich legen Launcher ihre Instanzen ab. Jede Anordnung ergibt 1.21.4 mit Fabric. */
const LAYOUTS: ((name: string) => Files)[] = [
  (n) => ({ [`AppData/Roaming/${n}/instances/Pack/options.txt`]: OPTIONS, [`AppData/Roaming/${n}/instances/Pack/instance.json`]: { title: 'Pack', gameVersion: '1.21.4', loader: { type: 'fabric', version: '0.16.9' } } }),
  (n) => ({ [`AppData/Roaming/.${n}/options.txt`]: OPTIONS, [`AppData/Roaming/.${n}/logs/latest.log`]: 'Loading Minecraft 1.21.4 with Fabric Loader 0.16.9\n' }),
  (n) => ({ [`AppData/Local/Programs/${n}/data/profiles/Pack/minecraft/options.txt`]: OPTIONS, [`AppData/Local/Programs/${n}/data/profiles/Pack/profile.json`]: { name: 'Pack', mc_version: '1.21.4', mod_loader: 'Fabric' } }),
  (n) => ({ [`.${n}/game/saves/Welt/level.dat`]: world('1.21.4'), [`.${n}/game/mods/a.jar`]: jar('fabric.mod.json') }),
  (n) => ({ [`${n}/Instances/Pack 1.21.4/mods/a.jar`]: jar('fabric.mod.json'), [`${n}/Instances/Pack 1.21.4/config/a.json`]: '{}' }),
  (n) => ({ [`Games/${n}/clients/1.21.4/options.txt`]: OPTIONS, [`Games/${n}/clients/1.21.4/mods/a.jar`]: jar('fabric.mod.json') })
]

test('findet 150 Launcher, die niemand kennt, in jeder üblichen Anordnung', async () => {
  const { root, places } = setup()
  const names = Array.from({ length: 150 }, (_, i) => `Launcher${String.fromCharCode(65 + (i % 26))}${i}`)
  names.forEach((n, i) => put(root, LAYOUTS[i % LAYOUTS.length]!(n)))
  const { list, complete } = await search(places)
  assert.equal(complete, true)
  assert.equal(list.length, names.length)
  assert.deepEqual(new Set(list.map((f) => f.launcher)), new Set(names))
  assert.deepEqual([...new Set(list.map((f) => `${f.mcVersion} ${f.loader}`))], ['1.21.4 fabric'])
})

test('jeder bekannte Launcher und Client bekommt seinen richtigen Namen', async () => {
  assert.ok(NAMES.length > 130)
  const { root, places } = setup()
  // Einmal wie geschrieben, einmal klein und ohne Leerzeichen, wie Ordner meistens heißen
  NAMES.forEach((n, i) => put(root, LAYOUTS[i % LAYOUTS.length]!(i % 2 ? n : n.toLowerCase().replaceAll(' ', ''))))
  const { list } = await search(places)
  assert.deepEqual(list.map((f) => f.launcher).sort(), [...NAMES].sort())
})

test('Ableger von Prism, eigene Namen und Loader', async () => {
  const { root, places } = setup()
  put(root, {
    'AppData/Roaming/PandoraLauncher/instances/A/mmc-pack.json': { components: [{ uid: 'net.minecraft', version: '1.20.1' }, { uid: 'net.neoforged', version: '47.1.1' }] }, 'AppData/Roaming/PandoraLauncher/instances/A/minecraft/options.txt': OPTIONS,
    'AppData/Roaming/norisk/NoRiskClientV3/profiles/new/options.txt': OPTIONS, 'AppData/Roaming/norisk/NoRiskClientV3/profiles/new/saves/w/level.dat': world('26.4.1'),
    '.salwyrr/mods/x.jar': jar('mcmod.info'), '.salwyrr/config/x.cfg': ''
  })
  const { list } = await search(places)
  assert.deepEqual(list.map((f) => [f.launcher, f.name, f.mcVersion, f.loader, !!f.guessed].join(' | ')).sort(), [
    'NoRisk Client | new | 26.4.1 | vanilla | false', 'PandoraLauncher | A | 1.20.1 | neoforge | false', 'Salwyrr | Salwyrr |  | forge | true'
  ])
})

test('keine Server, Programme, eigenen oder schon gefundenen Ordner', async () => {
  const { root, places } = setup()
  put(root, {
    'Desktop/Server/server.properties': '', 'Desktop/Server/mods/a.jar': jar('fabric.mod.json'), 'Desktop/Server/config/a': '',
    'AppData/Roaming/Editor/options.txt': 'theme=dark\n', 'AppData/Roaming/Navira Launcher/instances/x/options.txt': OPTIONS,
    'AppData/Roaming/.minecraft/options.txt': OPTIONS, 'AppData/Local/Google/x/options.txt': OPTIONS, 'Documents/projekt/node_modules/x/options.txt': OPTIONS
  })
  const { list } = await search(places, { known: [join(places.appData, '.minecraft')], skip: [join(places.appData, 'Navira Launcher')] })
  assert.deepEqual(list, [])
  assert.equal((await search(places, { maxMs: -1 })).complete, false)
})

test('Angaben aus fremden Einstellungen und Namen', () => {
  assert.deepEqual(fromMetadata({ version: '1.2.3', minecraft: { version: '1.21.1' }, modLoader: 'NEOFORGE', modLoaderVersion: '21.1.95' }), { mcVersion: '1.21.1', loader: 'neoforge', loaderVersion: '21.1.95' })
  assert.deepEqual(fromMetadata({ version: '1.4', gameVersion: '1.20.1' }).mcVersion, '1.20.1')
  assert.equal(fromMetadata({ pack: { version: '1.4' }, game: { minecraft: '1.21.1' } }).mcVersion, '1.21.1')
  assert.equal(fromMetadata({ version: '1.20.1' }).mcVersion, '1.20.1')
  assert.equal(fromMetadata({ version: '3.0' }).mcVersion, undefined)
  assert.deepEqual([knownName('.lunarclient'), knownName('PrismLauncher'), knownName('gdlauncher_carbon'), knownName('Zufall')], ['Lunar Client', 'Prism Launcher', 'GDLauncher', null])
  assert.equal(prettyName('.cool-client'), 'Cool Client')
})
