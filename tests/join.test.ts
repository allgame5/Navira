import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseServer, serverFor } from '../src/shared/server.ts'
import { joinArguments } from '../src/main/services/join.ts'
import type { VersionJson } from '../src/main/services/version.ts'

const none = async (): Promise<never> => { throw new Error('kein Eintrag') }
const modern = { arguments: { game: ['--username', '${auth_player_name}', { rules: [{ action: 'allow', features: { is_quick_play_multiplayer: true } }], value: ['--quickPlayMultiplayer', '${quickPlayMultiplayer}'] }] }, javaVersion: { majorVersion: 21 } } as unknown as VersionJson
const java17 = { arguments: { game: ['--username', '${auth_player_name}'] }, javaVersion: { majorVersion: 17 } } as unknown as VersionJson
const old = { minecraftArguments: '--username ${auth_player_name}', javaVersion: { majorVersion: 8 } } as unknown as VersionJson
const ancient = { minecraftArguments: '${auth_player_name} ${auth_session}' } as unknown as VersionJson

test('Serveradressen: gültige werden erkannt, Optionen und Unsinn nicht', () => {
  assert.deepEqual(parseServer(' play.example.net:25570 '), { host: 'play.example.net', port: 25570, address: 'play.example.net:25570' })
  for (const ok of ['localhost', '192.168.0.5', '[::1]:25565', 'müller.de', 'mc_1.example.org']) assert.ok(parseServer(ok), ok)
  for (const bad of ['', '--demo', '-x.de', 'a b', 'host:0', 'host:70000', 'host:', 'http://x.de', 'a".de', '::1']) assert.equal(parseServer(bad), null, bad)
})

test('Beitreten: je nach Version mit Quick Play oder --server', async () => {
  const srv = async (name: string) => (name === '_minecraft._tcp.example.net' ? [{ name: 'node1.example.net', port: 25599 }] : [])
  assert.deepEqual(await joinArguments(modern, 'example.net', none), ['--quickPlayMultiplayer', 'example.net'])
  assert.deepEqual(await joinArguments(java17, 'example.net', srv), ['--server', 'example.net', '--port', '25565'])
  assert.deepEqual(await joinArguments(old, 'example.net', srv), ['--server', 'node1.example.net', '--port', '25599'])
  assert.deepEqual(await joinArguments(old, 'example.net:1234', srv), ['--server', 'example.net', '--port', '1234'])
  assert.deepEqual(await joinArguments(old, 'example.net', none), ['--server', 'example.net', '--port', '25565'])
  assert.equal(await joinArguments(ancient, 'example.net', none), null)
})

test('Die Instanz geht vor, sonst gelten die Einstellungen', () => {
  const on = { joinServer: true, serverAddress: 'a.de' }
  assert.equal(serverFor({ server: null }, on), 'a.de')
  assert.equal(serverFor({ server: '' }, on), '')
  assert.equal(serverFor({ server: 'b.de' }, { joinServer: false, serverAddress: '' }), 'b.de')
  assert.equal(serverFor({ server: null }, { ...on, joinServer: false }), '')
})
