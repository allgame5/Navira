import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { createServer, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { connectDiscord, discordPaths } from '../src/main/core/discord-ipc.ts'
import { buildActivity } from '../src/main/core/presence.ts'

const play = { profile: { name: 'Mein Server', mcVersion: '26.2', loader: 'fabric' as const }, since: 1000 }

test('Discord-Status: Launcher, Spiel, ohne Bild und Textgrenzen', () => {
  assert.deepEqual(buildActivity(null, null, 'logo', 'Navira Launcher'), {
    details: 'Im Navira Launcher', state: 'Wählt ein Profil aus', assets: { large_image: 'logo', large_text: 'Navira Launcher' }
  })
  assert.equal(buildActivity(null, '26.2 Fabric', '', 'Navira Launcher').state, '26.2 Fabric')
  assert.deepEqual(buildActivity(play, 'egal', '', 'Navira Launcher'), {
    details: 'Spielt Mein Server', state: 'Minecraft 26.2 (Fabric)', timestamps: { start: 1000 }
  })
  assert.equal(buildActivity(null, 'x', '', 'N').state.length, 2)
  assert.equal(buildActivity(null, 'x'.repeat(300), '', 'N').state.length, 128)
})

test('Discord-Pfade für Windows, macOS und Linux', () => {
  assert.equal(discordPaths('win32')[0], '\\\\?\\pipe\\discord-ipc-0')
  assert.equal(discordPaths('darwin', { TMPDIR: '/t' })[9], join('/t', 'discord-ipc-9'))
  const linux = discordPaths('linux', { XDG_RUNTIME_DIR: '/run/user/1' })
  assert.ok(linux.includes(join('/run/user/1', 'app/com.discordapp.Discord', 'discord-ipc-0')))
  assert.ok(linux.includes(join('/run/user/1', 'snap.discord', 'discord-ipc-0')))
})

const frame = (op: number, payload: unknown): Buffer => {
  const data = Buffer.from(JSON.stringify(payload))
  const head = Buffer.alloc(8)
  head.writeUInt32LE(op, 0)
  head.writeUInt32LE(data.length, 4)
  return Buffer.concat([head, data])
}

test('Discord-Verbindung: Anmeldung in Teilstücken, Status, Ping und plötzliches Ende', async () => {
  const path = process.platform === 'win32' ? `\\\\?\\pipe\\navira-test-${process.pid}` : join(mkdtempSync(join(tmpdir(), 'navira-')), 's')
  assert.equal(await connectDiscord('1', () => {}, [path]), null)

  let peer: Socket | undefined
  let received = ''
  const server = createServer((c) => {
    peer = c.on('error', () => {})
    c.once('data', () => {
      const ready = frame(1, { cmd: 'DISPATCH', evt: 'READY', data: { user: { id: '123456789012345678', username: 'synx', global_name: 'Synx', avatar: 'a'.repeat(32) } } })
      c.write(ready.subarray(0, 5))
      setTimeout(() => c.write(ready.subarray(5)), 30)
    })
    c.on('data', (d) => (received += d.toString()))
  })
  await new Promise<void>((r) => server.listen(path, r))
  let closed: () => void = () => {}
  const ended = new Promise<void>((r) => (closed = r))
  const connection = await connectDiscord('app-id', closed, [`${path}-fehlt`, path])
  assert.ok(connection)
  assert.deepEqual(connection.user, { id: '123456789012345678', name: 'Synx', avatar: `https://cdn.discordapp.com/avatars/123456789012345678/${'a'.repeat(32)}.png?size=128` })
  connection.setActivity(buildActivity(play, null, '', 'N'))
  peer!.write(frame(3, 'ping-id'))
  await new Promise((r) => setTimeout(r, 100))
  assert.match(received, /"client_id":"app-id"/)
  assert.match(received, /SET_ACTIVITY.*Spielt Mein Server/)
  assert.match(received, /ping-id/)
  peer!.destroy()
  await ended
  connection.setActivity(null)
  server.close()
})
