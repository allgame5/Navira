import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { strToU8, zipSync } from 'fflate'
import bundled from '../instances/navira.json' with { type: 'json' }
import { modLoaders } from '../src/main/services/content.ts'
import { compareLoose, neoforgeMinecraft } from '../src/main/services/loaders.ts'
import { readPack } from '../src/main/services/modpack.ts'
import { parseFeed } from '../src/main/services/navira.ts'
import { upgradeProfile } from '../src/main/services/profiles.ts'
import { mergeVersions, type VersionJson } from '../src/main/services/version.ts'

test('NeoForge-Versionen gehören zur richtigen Minecraft-Version', () => {
  const cases = { '21.1.95': '1.21.1', '21.0.10-beta': '1.21', '20.4.237': '1.20.4', '26.1.0.5-beta': '26.1', '26.4.1.7-beta': '26.4.1', '1.20.1-47.1.106': '1.20.1' }
  for (const [version, mc] of Object.entries(cases)) assert.equal(neoforgeMinecraft(version), mc, version)
  assert.equal(neoforgeMinecraft('26.1.0.0-alpha.1+snapshot-1'), null)
  assert.equal(neoforgeMinecraft('0.25w14craftmine.3-beta'), null)
})

test('Versionen werden als Zahlen sortiert, Betas stehen vor der fertigen Version', () => {
  const list = ['0.20.0-beta.9', '0.9.1', '0.20.0', '0.20.0-beta.10', '0.19.4']
  assert.deepEqual(list.sort(compareLoose), ['0.9.1', '0.19.4', '0.20.0-beta.9', '0.20.0-beta.10', '0.20.0'])
})

test('Mods: passende Loader je Instanz', () => {
  assert.deepEqual(modLoaders({ loader: 'quilt', mcVersion: '1.21.1' }), ['quilt', 'fabric'])
  assert.deepEqual(modLoaders({ loader: 'neoforge', mcVersion: '1.21.1' }), ['neoforge'])
  assert.throws(() => modLoaders({ loader: 'vanilla', mcVersion: '1.21.1' }))
})

test('Alte Forge-Profile übernehmen Vanilla-Einträge samt Natives', () => {
  const natives = { name: 'org.lwjgl:platform:2.9.1', natives: { windows: 'natives-windows' }, downloads: { classifiers: {} } }
  const parent = { id: 'v', type: 'release', mainClass: 'V', libraries: [natives, { name: 'a:b:1' }] } as VersionJson
  const child = { id: 'f', type: 'release', mainClass: 'F', libraries: [{ name: 'org.lwjgl:platform:2.9.1', natives: { windows: 'x' } }, { name: 'org.lwjgl:other:1', natives: { windows: 'x' } }, { name: 'a:b:2' }] } as VersionJson
  assert.deepEqual(mergeVersions(parent, child).libraries, [natives, { name: 'a:b:2' }])
})

test('Modpack: Version, Loader, Downloads und Overrides', () => {
  const dir = join(tmpdir(), 'pack')
  const file = (path: string, url: string, client = 'required') => ({ path, hashes: { sha1: 'x' }, env: { client }, downloads: [url], fileSize: 1 })
  const zip = (files: object[]) => zipSync({
    'modrinth.index.json': strToU8(JSON.stringify({ formatVersion: 1, game: 'minecraft', name: 'P', dependencies: { minecraft: '1.20.1', forge: '47.4.0' }, files })),
    'overrides/config/a.txt': strToU8('alt'), 'client-overrides/config/a.txt': strToU8('neu')
  })
  const pack = readPack(zip([file('mods/a.jar', 'https://cdn.modrinth.com/data/AbC/versions/1/a.jar'), file('mods/server.jar', 'https://cdn.modrinth.com/x', 'unsupported')]), dir)
  assert.deepEqual([pack.mcVersion, pack.loader, pack.loaderVersion, pack.tasks.length], ['1.20.1', 'forge', '47.4.0', 1])
  assert.deepEqual(pack.content, { 'a.jar': 'AbC' })
  assert.equal(new TextDecoder().decode(pack.extra.at(-1)![1]), 'neu')
  assert.throws(() => readPack(zip([file('../../boese.jar', 'https://cdn.modrinth.com/x')]), dir), /Pfad/)
  assert.throws(() => readPack(zip([file('mods/a.jar', 'https://example.com/a.jar')]), dir))
})

test('Navira-Feed: neueste zuerst, kaputte und fremde Einträge fallen weg', () => {
  const ok = bundled.instances[0]!
  assert.equal(parseFeed(bundled).length, bundled.instances.length)
  const feed = parseFeed({ instances: [ok, { ...ok, id: 'neu', published: '2027-01-01' }, { ...ok, name: '' }, { ...ok, mods: [{ github: 'fremd/repo', file: 'a.jar' }] }] })
  assert.deepEqual(feed.map((i) => i.id), ['neu', ok.id])
  assert.deepEqual(parseFeed(null), [])
})

test('Profile aus 1.3.0 behalten Loader-Version und Platz auf der Startseite', () => {
  const old = { id: '1', name: 'A', subtitle: '', mcVersion: '26.2', loader: 'fabric', fabricVersion: '0.19.0', ramMb: null, image: 'preset:camp', gameDir: null, jvmArgs: '', createdAt: 1, lastPlayed: 5, playTimeSec: 9 }
  const next = upgradeProfile(old as never)
  assert.deepEqual([next.loaderVersion, next.favorite, next.navira, 'fabricVersion' in next], ['0.19.0', true, null, false])
  assert.equal(upgradeProfile({ ...old, lastPlayed: null } as never).favorite, false)
})
