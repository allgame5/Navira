import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { strToU8, zipSync } from 'fflate'
import type { Profile } from '../src/shared/types.ts'

const root = mkdtempSync(join(tmpdir(), 'navira-content-'))
process.env.NAVIRA_DATA_DIR = root
const { readFileInfo } = await import('../src/main/core/mod-file.ts')
const content = await import('../src/main/services/content.ts')
const info = await import('../src/main/services/content-info.ts')
const realFetch = globalThis.fetch
after(() => { globalThis.fetch = realFetch; rmSync(root, { recursive: true, force: true }) })

const jar = (files: Record<string, string>): Uint8Array => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])))
const sha1 = (data: string): string => createHash('sha1').update(data).digest('hex')

test('Beschreibung aus der Datei lesen', () => {
  // Ein echter Zeilenumbruch im Text ist ungültiges JSON, kommt aber vor.
  assert.deepEqual(readFileInfo(jar({ 'fabric.mod.json': '{"id":"x","name":"Test","version":"1.2","description":"Zeile 1\nZeile 2"}' })), { title: 'Test', description: 'Zeile 1 Zeile 2', version: '1.2' })
  assert.deepEqual(
    readFileInfo(jar({ 'META-INF/mods.toml': "[[mods]]\nmodId='a'\nversion=\"${file.jarVersion}\"\ndisplayName=\"Forge-Mod\"\ndescription='''\nMacht §aDinge.\n'''" })),
    { title: 'Forge-Mod', description: 'Macht Dinge.', version: '' }
  )
  assert.equal(readFileInfo(jar({ 'pack.mcmeta': '{"pack":{"description":[{"text":"Ein "},"Pack"]}}' })).description, 'Ein Pack')
  assert.equal(readFileInfo(strToU8('kaputt')).title, '')
})

test('Stabile Versionen bekommen keine Betas angeboten', () => {
  const v = (id: string, version_type: 'release' | 'beta', day: number) => ({ id, version_type, date_published: `2026-01-0${day}T00:00:00Z` })
  const list = [v('c', 'beta', 4), v('b', 'release', 3), v('a', 'release', 2), v('alt', 'release', 1)]
  assert.deepEqual(info.newerVersions(list, list[2]!).map((x) => x.id), ['b'])
  assert.deepEqual(info.newerVersions(list, v('x', 'beta', 2)).map((x) => x.id), ['c', 'b'])
  assert.deepEqual(info.newerVersions(list, list[1]!), [])
})

test('Update ersetzt die alte Datei, lädt fehlende Mods und behält die Einstellungen', async () => {
  const gameDir = join(root, 'spiel')
  const mods = join(gameDir, 'mods')
  mkdirSync(mods, { recursive: true })
  const p = { id: 'p', name: 'P', mcVersion: '1.21.1', loader: 'fabric', gameDir, navira: null } as Profile
  const version = (id: string, project_id: string, day: number, dependencies: object[] = []) => ({
    id, project_id, name: id, version_number: id, version_type: 'release', date_published: `2026-01-0${day}T00:00:00Z`, changelog: `Neu in ${id}`, game_versions: ['1.21.1'], dependencies,
    files: [{ url: `https://cdn.modrinth.com/${id}.jar`, filename: `${id}.jar`, primary: true, size: id.length, hashes: { sha1: sha1(id) } }]
  })
  const needsLib = [{ project_id: 'lib', version_id: null, dependency_type: 'required' }]
  const all = [version('mod-2', 'mod', 2, needsLib), version('mod-1', 'mod', 1), version('lib-1', 'lib', 1)]
  let offline = false
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input))
    const json = (x: unknown): Response => new Response(JSON.stringify(x))
    if (url.host === 'cdn.modrinth.com') return offline ? new Response('', { status: 404 }) : new Response(url.pathname.slice(1, -4))
    const hashes: string[] = init?.body ? JSON.parse(String(init.body)).hashes : []
    const known = all.filter((v) => hashes.includes(v.files[0]!.hashes.sha1))
    if (url.pathname.endsWith('/version_files')) return json(Object.fromEntries(known.map((v) => [v.files[0]!.hashes.sha1, v])))
    if (url.pathname.endsWith('/version_files/update')) return json(Object.fromEntries(known.map((v) => [v.files[0]!.hashes.sha1, all.find((x) => x.project_id === v.project_id)])))
    if (url.pathname.endsWith('/projects')) return json(['mod', 'lib'].map((id) => ({ id, title: id.toUpperCase(), description: `Über ${id}`, icon_url: null, categories: ['utility'] })))
    if (url.pathname.endsWith('/versions')) return json(all.filter((v) => JSON.parse(url.searchParams.get('ids')!).includes(v.id)))
    const project = /project\/(\w+)\/version$/.exec(url.pathname)?.[1]
    return project ? json(all.filter((v) => v.project_id === project)) : new Response('', { status: 404 })
  }) as typeof fetch

  // Von Hand hineingelegt und abgeschaltet
  writeFileSync(join(mods, 'mod-1.jar.disabled'), 'mod-1')
  const [found] = await info.inspectContent('mod', p)
  assert.deepEqual([found!.title, found!.version, found!.description], ['MOD', 'mod-1', 'Über mod'])
  await content.holdContent('mod', p, 'mod-1.jar.disabled', true)

  const [update] = await info.checkUpdates('mod', p)
  assert.deepEqual([update!.next.id, update!.changes.map((c) => c.changelog)], ['mod-2', ['Neu in mod-2']])

  // Schlägt der Download fehl, bleibt die alte Datei.
  offline = true
  const pick = [{ file: 'mod-1.jar.disabled', versionId: 'mod-2' }]
  await assert.rejects(content.updateContent('mod', p, pick))
  assert.ok(readdirSync(mods).includes('mod-1.jar.disabled'))

  offline = false
  const discarded: string[] = []
  await content.updateContent('mod', p, pick, undefined, { discard: async (path) => { discarded.push(path); rmSync(path) } })
  assert.deepEqual(readdirSync(mods).sort(), ['lib-1.jar', 'mod-2.jar.disabled'])
  assert.deepEqual(discarded, [join(mods, 'mod-1.jar.disabled')])
  assert.equal(readFileSync(join(mods, 'mod-2.jar.disabled'), 'utf8'), 'mod-2')
  assert.equal((await content.listContent('mod', p)).find((m) => m.projectId === 'mod')!.hold, true)
  assert.deepEqual(await info.checkUpdates('mod', p), [])

  // Zurück auf eine ältere Version
  await content.installContent('mod', 'mod', p, undefined, 'mod-1')
  assert.deepEqual(readdirSync(mods).sort(), ['lib-1.jar', 'mod-1.jar.disabled'])
  await assert.rejects(content.updateContent('mod', p, [{ file: '../x.jar', versionId: 'mod-2' }]))
})
