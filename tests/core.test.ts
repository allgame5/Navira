import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { downloadAll, sha1Of } from '../src/main/core/http.ts'
import { addSecret, clearLogs, createLogParser, getLogs, log } from '../src/main/core/log.ts'
import { safeJoin } from '../src/main/core/paths.ts'
import { parseMajor } from '../src/main/services/java.ts'
import { mavenPath } from '../src/main/services/manifest.ts'
import { buildArguments, mergeVersions, rulesAllow, splitArgs, tuningArguments, type Argument, type Platform, type VersionJson } from '../src/main/services/version.ts'

const win: Platform = { name: 'windows', arch: 'x86_64', version: '10.0.26300' }

test('Regeln: Betriebssystem, Architektur, Versionsbereich und Features', () => {
  assert.equal(rulesAllow(undefined, win), true)
  assert.equal(rulesAllow([{ action: 'allow', os: { name: 'osx' } }], win), false)
  assert.equal(rulesAllow([{ action: 'allow' }, { action: 'disallow', os: { name: 'windows' } }], win), false)
  assert.equal(rulesAllow([{ action: 'allow', os: { arch: 'x86' } }], win), false)
  assert.equal(rulesAllow([{ action: 'allow', os: { versionRange: { min: '10.0.17134' } } }], win), true)
  assert.equal(rulesAllow([{ action: 'allow', os: { versionRange: { max: '10.0.17134' } } }], win), false)
  assert.equal(rulesAllow([{ action: 'allow', features: { is_demo_user: true } }], win), false)
})

test('Fabric-Bibliotheken ersetzen gleiche Vanilla-Bibliotheken, Natives bleiben', () => {
  const base = (id: string, names: string[]): VersionJson => ({
    id, type: 'release', mainClass: id, libraries: names.map((name) => ({ name })), arguments: { game: [id], jvm: [] }
  })
  const merged = mergeVersions(base('v', ['org.ow2.asm:asm:9.6', 'a:b:1', 'a:b:1:natives-windows']), base('f', ['org.ow2.asm:asm:9.9']))
  assert.deepEqual(merged.libraries.map((l) => l.name), ['org.ow2.asm:asm:9.9', 'a:b:1', 'a:b:1:natives-windows'])
  assert.equal(merged.mainClass, 'f')
  assert.deepEqual(merged.arguments?.game, ['v', 'f'])
})

test('Alte Versionen erhalten Classpath und Auflösung', () => {
  const v: VersionJson = { id: '1.8.9', type: 'release', mainClass: 'M', libraries: [], minecraftArguments: '--username ${auth_player_name}' }
  const vars = { auth_player_name: 'Alex', classpath: 'x.jar', resolution_width: '800', resolution_height: '600' }
  const { jvm, game } = buildArguments(v, vars, win, { has_custom_resolution: true })
  assert.deepEqual(game, ['--username', 'Alex', '--width', '800', '--height', '600'])
  assert.deepEqual(jvm.slice(-2), ['-cp', 'x.jar'])
})

test('Speicherverwaltung: Vorgabe von Mojang, eigene Argumente gehen vor', () => {
  const v = (majorVersion: number, defaults?: Argument[]): VersionJson => ({
    id: 'v', type: 'release', mainClass: 'M', libraries: [], javaVersion: { component: 'c', majorVersion }, arguments: { 'default-user-jvm': defaults }
  })
  const modern = v(25, ['-Xmx2G', { rules: [{ action: 'allow', os: { versionRange: { min: '10.0.17134' } } }], value: ['-XX:+UseZGC'] },
    { rules: [{ action: 'allow', os: { name: 'osx' } }], value: '-XX:+UseG1GC' }, '-XX:+UseCompactObjectHeaders'])
  assert.deepEqual(tuningArguments(modern, win, []), ['-XX:+IgnoreUnrecognizedVMOptions', '-XX:+UseZGC', '-XX:+UseCompactObjectHeaders'])
  assert.deepEqual(tuningArguments(mergeVersions(modern, { ...v(8), arguments: {} }), win, []).slice(1), ['-XX:+UseZGC', '-XX:+UseCompactObjectHeaders'])
  assert.ok(tuningArguments(v(21), win, []).includes('-XX:+UseG1GC'))
  assert.deepEqual(tuningArguments(modern, win, ['-XX:+UseShenandoahGC']), [])
  assert.deepEqual(tuningArguments(v(8), win, []), [])
})

test('Hilfsfunktionen', () => {
  assert.equal(mavenPath('net.fabricmc:sponge-mixin:0.17.5+mixin.0.8.7'), 'net/fabricmc/sponge-mixin/0.17.5+mixin.0.8.7/sponge-mixin-0.17.5+mixin.0.8.7.jar')
  assert.equal(mavenPath('a.b:c:1:natives'), 'a/b/c/1/c-1-natives.jar')
  assert.equal(parseMajor('1.8.0_402'), 8)
  assert.equal(parseMajor('21.0.12.1'), 21)
  assert.equal(parseMajor('25'), 25)
  assert.deepEqual(splitArgs('-Da="x y" -XX:+UseZGC'), ['-Da=x y', '-XX:+UseZGC'])
  assert.throws(() => safeJoin(tmpdir(), '../weg'))
})

test('Log-Parser: XML über Chunk-Grenzen, Stacktrace, Klartext', () => {
  const out: { level: string; source: string; text: string }[] = []
  const parser = createLogParser((e) => out.push(e))
  parser.push('<log4j:Event logger="a" timestamp="5" level="ERROR" thread="Render thread">\n  <log4j:Mess')
  parser.push('age><![CDATA[Boom]]></log4j:Message>\n  <log4j:Throwable><![CDATA[at X]]></log4j:Throwable>\n</log4j:Event>\n[main/WARN]: Klartext\nRest')
  parser.end()
  assert.deepEqual(out.map((o) => [o.level, o.source, o.text]), [
    ['ERROR', 'Render thread', 'Boom\nat X'], ['WARN', 'Spiel', '[main/WARN]: Klartext'], ['INFO', 'Spiel', 'Rest']
  ])
})

test('Tokens erscheinen nie im Log', () => {
  clearLogs()
  addSecret('geheimes-token-123')
  log({ level: 'INFO', source: 't', profileId: null, text: '--accessToken geheimes-token-123' })
  assert.equal(getLogs()[0]?.text, '--accessToken ***')
})

test('Download: wiederholt bei Fehlern, prüft SHA-1, überspringt intakte und ersetzt defekte Dateien', async () => {
  const body = 'inhalt'
  let hits = 0
  const server = createServer((req, res) => {
    hits++
    if (req.url === '/ok' && hits === 1) return void res.writeHead(500).end()
    res.end(body)
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  try {
    const path = join(await mkdtemp(join(tmpdir(), 'navira-')), 'sub', 'datei')
    const task = { url: `${url}/ok`, path, sha1: sha1Of(body), size: body.length }
    let last = 0
    assert.equal(await downloadAll([task], { onProgress: (p) => (last = p.doneBytes) }), 1)
    assert.equal(last, body.length)
    assert.equal(hits, 2)
    assert.equal(await downloadAll([task]), 0)
    await writeFile(path, 'kaputt')
    assert.equal(await downloadAll([task]), 1)
    assert.equal(await readFile(path, 'utf8'), body)
    await assert.rejects(downloadAll([{ ...task, path: `${path}2`, sha1: '0'.repeat(40) }]), /Prüfsumme/)
    await assert.rejects(downloadAll([{ ...task, path: `${path}3` }], { signal: AbortSignal.abort() }))
  } finally {
    server.closeAllConnections()
    server.close()
  }
})
