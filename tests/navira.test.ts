import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import type { DownloadTask } from '../src/main/core/http.ts'
import { parseCatalog, parseManifest, type InstanceManifest } from '../src/main/services/navira/catalog.ts'
import { applyManifest, isComplete, readState } from '../src/main/services/navira/files.ts'

const head = { id: 'navira-26.4.1', name: 'Navira 26.4.1', subtitle: { de: 'a', en: 'b' }, minecraft: '26.4.1', loader: 'fabric', image: 'preset:city', published: '2026-12-17' }
const file = (mod: string, name: string, version = '1') =>
  ({ mod, title: mod, path: `mods/${name}`, url: `https://cdn.modrinth.com/${name}`, sha1: version, size: version.length })
const manifest = (...files: object[]): InstanceManifest => parseManifest(JSON.stringify({ format: 1, ...head, loaderVersion: null, files }))

test('Katalog: neueste zuerst, kaputte Einträge fallen weg', () => {
  const entry = { ...head, mods: ['Fabric API'], revision: 'x' }
  const list = parseCatalog({ format: 1, instances: [{ ...entry, id: 'alt', published: '2024-06-13' }, entry, { ...entry, name: '' }, { ...entry, image: 'https://x' }, { ...entry, id: '../x' }] })
  assert.deepEqual(list.map((i) => i.id), ['navira-26.4.1', 'alt'])
  assert.deepEqual([parseCatalog(null), parseCatalog({ format: 2, instances: [entry] })], [[], []])
})

test('Instanz: nur erlaubte Quellen und Ordner', () => {
  const ok = file('a', 'a.jar')
  assert.equal(manifest(ok, { ...ok, url: 'https://github.com/allgame5/X/releases/download/v1/x.jar' }).files.length, 2)
  for (const bad of [
    { ...ok, url: 'https://github.com/fremd/X/x.jar' }, { ...ok, url: 'https://example.com/a.jar' }, { ...ok, path: 'mods/../../a.jar' },
    { ...ok, path: 'mods/a.exe' }, { ...ok, sha1: undefined }
  ]) assert.throws(() => manifest(bad))
})

test('Aktualisieren lädt nur Geändertes und lässt fremde und abgeschaltete Mods in Ruhe', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'navira-instance-'))
  const loaded: string[] = []
  const download = async (tasks: DownloadTask[]): Promise<number> => {
    for (const t of tasks) {
      if (existsSync(t.path) && readFileSync(t.path, 'utf8') === t.sha1) continue
      mkdirSync(dirname(t.path), { recursive: true })
      writeFileSync(t.path, t.sha1!)
      loaded.push(t.path.slice(dir.length + 6))
    }
    return 0
  }
  const mods = (): string[] => readdirSync(join(dir, 'mods')).sort()
  const first = manifest(file('api', 'api-1.jar'), file('menus', 'menus.jar'), file('alt', 'alt.jar'))
  await applyManifest(dir, first, { download })
  assert.deepEqual([(await readState(dir)).revision, isComplete(dir, await readState(dir))], [first.revision, true])

  // Der Nutzer schaltet eine Mod ab und legt eine eigene dazu.
  writeFileSync(join(dir, 'mods', 'menus.jar.disabled'), '1')
  rmSync(join(dir, 'mods', 'menus.jar'))
  writeFileSync(join(dir, 'mods', 'eigene.jar'), 'x')
  assert.equal(isComplete(dir, await readState(dir)), true)

  loaded.length = 0
  const second = manifest(file('api', 'api-2.jar', '2'), file('menus', 'menus.jar', '2'), file('neu', 'neu.jar'))
  assert.notEqual(second.revision, first.revision)
  assert.deepEqual(await applyManifest(dir, second, { download }), ['mods/api-1.jar', 'mods/alt.jar'])
  assert.deepEqual(mods(), ['api-2.jar', 'eigene.jar', 'menus.jar.disabled', 'neu.jar'])
  assert.deepEqual(loaded, ['api-2.jar', 'menus.jar.disabled', 'neu.jar'])

  // Bricht das Laden ab, bleibt der bisherige Stand vollständig.
  await assert.rejects(applyManifest(dir, first, { download: async () => { throw new Error('offline') } }))
  assert.deepEqual(mods(), ['api-2.jar', 'eigene.jar', 'menus.jar.disabled', 'neu.jar'])
  assert.equal((await readState(dir)).revision, second.revision)
})

test('Voreinstellungen gelten am Anfang, danach zählt der Nutzer', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'navira-instance-'))
  const download = async (tasks: DownloadTask[]): Promise<number> => { tasks.forEach((t) => { mkdirSync(dirname(t.path), { recursive: true }); writeFileSync(t.path, 'x') }); return 0 }
  const version = (text: string, extra: object[] = []): InstanceManifest => parseManifest(JSON.stringify({
    format: 1, ...head, loaderVersion: null, files: [file('a', 'a.jar'), { ...file('zoom', 'zoom.jar'), disabled: true }],
    preset: { ramMb: 4096, jvmArgs: '-XX:+UseZGC', options: { 'key_key.sprint': 'key.keyboard.r' }, files: [{ path: 'config/a.json', text }, ...extra] }
  }))
  const read = (path: string): string => readFileSync(join(dir, path), 'utf8')

  await applyManifest(dir, version('1'), { download })
  assert.deepEqual(readdirSync(join(dir, 'mods')).sort(), ['a.jar', 'zoom.jar.disabled'])
  assert.deepEqual((await readState(dir)).options, { 'key_key.sprint': 'key.keyboard.r' })
  // Unverändert: Die neue Vorgabe kommt an.
  await applyManifest(dir, version('2'), { download })
  assert.equal(read('config/a.json'), '2')
  // Selbst geändert und eingeschaltet: bleibt so, Neues kommt trotzdem dazu.
  writeFileSync(join(dir, 'config', 'a.json'), 'eigen')
  renameSync(join(dir, 'mods', 'zoom.jar.disabled'), join(dir, 'mods', 'zoom.jar'))
  await applyManifest(dir, version('3', [{ path: 'config/b/neu.toml', text: 'n' }]), { download })
  assert.deepEqual([read('config/a.json'), read('config/b/neu.toml')], ['eigen', 'n'])
  assert.deepEqual(readdirSync(join(dir, 'mods')).sort(), ['a.jar', 'zoom.jar'])
})

test('Voreinstellungen: nichts außerhalb von config, keine fremden Java-Argumente', () => {
  const check = (preset: object) => () => parseManifest(JSON.stringify({ format: 1, ...head, loaderVersion: null, files: [], preset }))
  assert.doesNotThrow(check({}))
  for (const bad of [
    { files: [{ path: 'config/../x.json', text: '' }] }, { files: [{ path: 'mods/x.txt', text: '' }] }, { files: [{ path: 'config/x.exe', text: '' }] },
    { jvmArgs: '-javaagent:x.jar' }, { jvmArgs: '-XX:OnOutOfMemoryError=calc' }, { jvmArgs: '-XX:Flags=x' }, { options: { fov: 'a\nb' } }, { options: { fov: 1 } }, { ramMb: 10 }
  ]) assert.throws(check(bad))
})

test('Instanzen aus Launcher 1.4 werden übernommen', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'navira-instance-'))
  mkdirSync(join(dir, 'mods'))
  writeFileSync(join(dir, 'mods', 'fabric-api-0.jar'), 'alt')
  writeFileSync(join(dir, '.navira-instance.json'), JSON.stringify({ 'fabric-api': 'fabric-api-0.jar', 'allgame5/NaviraSOCIALS': 'NaviraSOCIALS.jar' }))
  const next = manifest(file('P7', 'fabric-api-1.jar'), file('allgame5/NaviraSOCIALS', 'NaviraSOCIALS.jar'))
  const download = async (tasks: DownloadTask[]): Promise<number> => { tasks.forEach((t) => writeFileSync(t.path, 'neu')); return 0 }
  await applyManifest(dir, next, { download })
  assert.deepEqual(readdirSync(join(dir, 'mods')).sort(), ['NaviraSOCIALS.jar', 'fabric-api-1.jar'])
})

// Mit Netz (in der Action): Der echte Katalog muss zum Launcher passen.
test('Der veröffentlichte Katalog ist lesbar', { skip: !process.env.CI }, async () => {
  const base = 'https://raw.githubusercontent.com/allgame5/Navira_Instances/main/dist'
  const raw = (await (await fetch(`${base}/index.json`)).json()) as { instances: unknown[] }
  const list = parseCatalog(raw)
  assert.ok(list.length > 0 && list.length === raw.instances.length)
  for (const { id } of list) assert.ok(parseManifest(await (await fetch(`${base}/instances/${id}.json`)).text()).files.length > 0, id)
})
