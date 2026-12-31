import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { byte, compounds, readNbt, string, writeNbt, type Compound } from '../src/main/core/nbt.ts'
import { initPaths, paths } from '../src/main/core/paths.ts'
import { applyPacks, harvestPacks } from '../src/main/services/shared-packs.ts'
import { applyServers, harvestServers } from '../src/main/services/shared-servers.ts'

const temp = (): string => mkdtempSync(join(tmpdir(), 'navira-shared-'))
const server = (name: string, ip: string, extra: Compound = new Map()): Compound => new Map([['name', string(name)], ['ip', string(ip)], ...extra])
const write = (dir: string, ...list: Compound[]): void => writeFileSync(join(dir, 'servers.dat'), writeNbt(new Map([['servers', compounds(list)]])))
const read = (dir: string): Compound[] => readNbt(readFileSync(join(dir, 'servers.dat'))).get('servers')!.value.values
const ips = (dir: string): string[] => read(dir).map((c) => c.get('ip')!.value)

test('NBT: alles bleibt erhalten, auch Umlaute und Emojis', () => {
  const all: Compound = new Map([
    ['a', byte(-1)], ['b', { type: 2, value: 300 }], ['c', { type: 3, value: -5 }], ['d', { type: 4, value: 2n ** 60n }], ['e', { type: 5, value: 0.5 }], ['f', { type: 6, value: 1.1 }],
    ['g', { type: 7, value: Buffer.from([1, 2]) }], ['h', string('Grüße 🎉 €')], ['i', compounds([new Map([['x', byte(1)]])])], ['j', { type: 11, value: Buffer.alloc(8, 1) }], ['k', { type: 12, value: Buffer.alloc(16, 2) }]
  ])
  assert.deepEqual(readNbt(writeNbt(all)), all)
  assert.throws(() => readNbt(writeNbt(all).subarray(0, 40)))
})

test('Serverliste: zusammenführen, hinzufügen, löschen', () => {
  process.env.NAVIRA_SHARED_DIR = temp()
  const [a, b, c] = [temp(), temp(), temp()]
  const icon: Compound = new Map([['icon', string('bild')]])
  write(a, server('Eins', 'eins.de', icon), server('Direkt', 'direkt.de', new Map([['hidden', byte(1)]])))
  write(b, server('Zwei', 'zwei.de'), server('Eins alt', 'EINS.de'))

  // Beim ersten Mal kommen beide Listen zusammen.
  harvestServers(a, undefined)
  let baseA = applyServers(a)
  harvestServers(b, undefined)
  let baseB = applyServers(b)
  assert.deepEqual(ips(b), ['zwei.de', 'EINS.de'])
  harvestServers(a, baseA)
  baseA = applyServers(a)
  assert.deepEqual(ips(a), ['zwei.de', 'EINS.de', 'direkt.de'])
  assert.equal(read(a)[1]!.get('icon')!.value, 'bild')

  // Während a läuft, löscht b einen Server und a fügt einen hinzu: Beides gilt.
  write(b, server('Zwei', 'zwei.de'))
  harvestServers(b, baseB)
  write(a, ...read(a), server('Drei', 'drei.de'))
  harvestServers(a, baseA)
  baseB = applyServers(b)
  assert.ok(ips(b).includes('drei.de') && ips(b).includes('zwei.de'))

  // Eine neue Instanz bekommt alles, ohne Änderung passiert nichts.
  harvestServers(c, undefined)
  applyServers(c)
  assert.deepEqual(ips(c), ips(b))
  const before = statSync(join(b, 'servers.dat')).mtimeMs
  harvestServers(b, baseB)
  applyServers(b)
  assert.equal(statSync(join(b, 'servers.dat')).mtimeMs, before)
})

test('Packs: überall da, nur einmal auf der Platte, Löschen gilt überall und lässt sich rückgängig machen', () => {
  initPaths(temp())
  const [a, b] = [join(paths.instances, 'a'), join(paths.instances, 'b')]
  const pack = (dir: string, name = 'x.zip'): string => join(dir, 'resourcepacks', name)
  for (const d of [a, b]) mkdirSync(join(d, 'resourcepacks'), { recursive: true })
  writeFileSync(pack(a), 'eins')
  writeFileSync(join(b, 'resourcepacks', 'b.zip'), 'zwei')
  // Von gestern, damit jede Änderung der Zeit auffällt
  for (const f of [pack(a), pack(b, 'b.zip')]) utimesSync(f, new Date(), new Date(Date.now() - 86_400_000))
  harvestPacks(a)
  let knownA = applyPacks(a)
  harvestPacks(b)
  let knownB = applyPacks(b)
  assert.equal(readFileSync(pack(b), 'utf8'), 'eins')
  assert.equal(statSync(pack(a)).ino, statSync(pack(b)).ino)
  harvestPacks(a, knownA)
  knownA = applyPacks(a, knownA)
  assert.equal(readFileSync(pack(a, 'b.zip'), 'utf8'), 'zwei')

  // Eine neuere Fassung ersetzt die alte.
  rmSync(pack(b))
  writeFileSync(pack(b), 'neuer')
  utimesSync(pack(b), new Date(), new Date(Date.now() + 5000))
  harvestPacks(b, knownB)
  knownB = applyPacks(b, knownB)
  harvestPacks(a, knownA)
  knownA = applyPacks(a, knownA)
  assert.equal(readFileSync(pack(a), 'utf8'), 'neuer')

  // Abgeschaltet oder ganzer Ordner weg ist nicht gelöscht.
  renameSync(pack(a), `${pack(a)}.disabled`)
  harvestPacks(a, knownA)
  knownA = applyPacks(a, knownA)
  assert.deepEqual([existsSync(pack(a)), existsSync(pack(paths.root + '/shared'))], [false, true])
  rmSync(join(b, 'resourcepacks'), { recursive: true })
  harvestPacks(b, knownB)
  knownB = applyPacks(b, knownB)
  assert.ok(existsSync(pack(b)))

  rmSync(pack(b, 'b.zip'))
  harvestPacks(b, knownB)
  knownB = applyPacks(b, knownB)
  harvestPacks(a, knownA)
  applyPacks(a, knownA)
  assert.equal(existsSync(pack(a, 'b.zip')), false)
  assert.ok(existsSync(join(paths.root, 'shared', 'removed', new Date().toISOString().slice(0, 10), 'resourcepacks-b.zip')))
})
