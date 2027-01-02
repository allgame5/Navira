import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { deflateSync } from 'node:zlib'
import { mergeNews, minecraftNews, patchNotes, plain, releaseNews } from '../src/main/core/news-parse.ts'
import { inspectSkin, readPng } from '../src/main/core/skin.ts'
import { appName, parseLine, parseMpris } from '../src/main/services/media/parse.ts'
import { encodeScript, WINDOWS_SCRIPT } from '../src/main/services/media/windows.ts'
import { boxes, buildMesh } from '../src/renderer/src/skin/model.ts'
import { AMBIENT, emptyPose, EMOTES, follow, poseFor } from '../src/renderer/src/skin/poses.ts'

const SKINS = join(import.meta.dirname, '../src/renderer/src/assets/skins')

/** PNG ohne Filter aus einer Funktion für die Deckkraft */
function png(width: number, height: number, alpha: (x: number, y: number) => number): Buffer {
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw[y * (width * 4 + 1) + 1 + x * 4 + 3] = alpha(x, y)
  const chunk = (type: string, body: Buffer): Buffer => {
    const head = Buffer.alloc(8)
    head.writeUInt32BE(body.length)
    head.write(type, 4)
    return Buffer.concat([head, body, Buffer.alloc(4)])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr.set([8, 6, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

test('Skins: Vorlagen sind gültig, schmale Arme werden erkannt, alles andere abgelehnt', () => {
  const files = readdirSync(SKINS)
  assert.ok(files.length >= 5)
  for (const file of files) {
    const data = readFileSync(join(SKINS, file))
    assert.deepEqual(inspectSkin(data), { slim: false })
    assert.equal(readPng(data).alphaAt(8, 8), 255)
    assert.equal(readPng(data).alphaAt(0, 0), 0)
  }
  assert.deepEqual(inspectSkin(png(64, 64, (x) => (x >= 54 ? 0 : 255))), { slim: true })
  assert.deepEqual(inspectSkin(png(64, 32, () => 255)), { slim: false })
  assert.throws(() => inspectSkin(png(128, 128, () => 255)), /64×64/)
  assert.throws(() => inspectSkin(Buffer.from('kein Bild')), /PNG/)
})

test('Figur: sechs Flächen je Kasten, Bewegungen bleiben endlich und gehen weich ineinander über', () => {
  assert.equal(buildMesh(boxes(false), 64, 64).length, 12 * 6 * 6 * 9)
  // Plastische zweite Schicht: ein einzelner Punkt wird ein Block aus Deckel und vier Seiten.
  const single = buildMesh(boxes(false), 64, 64, (x, y) => x === 42 && y === 10)
  assert.equal(single.length, (6 * 6 + 5) * 6 * 9)
  assert.ok(single.every(Number.isFinite))
  for (const emote of [...EMOTES, ...AMBIENT]) {
    const pose = emptyPose()
    for (let t = 0; t < 5; t += 0.05) follow(pose, poseFor(emote, t, t), 0.05)
    assert.ok([pose.lift, pose.yaw, ...Object.values(pose.limbs).flat()].every(Number.isFinite), emote)
  }
})

test('Musik: Windows-Zeilen, MPRIS und Namen der Player', () => {
  assert.equal(parseLine('null'), null)
  assert.equal(parseLine('kaputt'), undefined)
  assert.deepEqual(parseLine('{"title":"A","artist":"B","app":"SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify","playing":true,"position":3,"duration":200,"cover":null}'), {
    title: 'A', artist: 'B', app: 'Spotify', playing: true, position: 3, duration: 200, seek: false, cover: null
  })
  assert.equal(appName('org.mpris.MediaPlayer2.firefox.instance_1_42'), 'Firefox')
  assert.equal(appName('MeinPlayer.exe'), 'MeinPlayer')
  const lines = [
    { type: 's', data: 'Playing' }, { type: 'x', data: 42_000_000 },
    { type: 'a{sv}', data: { 'xesam:title': { type: 's', data: 'Lied' }, 'xesam:artist': { type: 'as', data: ['X', 'Y'] }, 'mpris:length': { type: 't', data: 180_000_000 } } }
  ].map((l) => JSON.stringify(l)).join('\n')
  assert.deepEqual(parseMpris('org.mpris.MediaPlayer2.spotify', lines), { title: 'Lied', artist: 'X, Y', app: 'Spotify', playing: true, position: 42, duration: 180, seek: true, cover: null })
  assert.equal(parseMpris('x', ''), null)
  // Windows erlaubt für einen Programmstart höchstens 32767 Zeichen.
  assert.ok(encodeScript(WINDOWS_SCRIPT).length < 30_000)
})

test('News: nur Java, Markdown wird lesbar, neueste zuerst', () => {
  const news = minecraftNews({ entries: [
    { id: 'a', title: 'Java', category: 'Minecraft: Java Edition', date: '2026-12-01', text: 't', newsPageImage: { url: '/v2/images/a.png' }, readMoreLink: 'https://www.minecraft.net/x' },
    { id: 'b', title: 'Bedrock', category: 'Minecraft for Windows', date: '2026-12-02', text: 't' }
  ] })
  assert.deepEqual(news.map((n) => [n.title, n.image]), [['Java', 'https://launchercontent.mojang.com/v2/images/a.png']])
  const patch = patchNotes({ entries: [{ id: '1', title: 'S', type: 'snapshot', date: '2026-12-16T13:12:00.000Z' }] })
  assert.equal(patch[0]!.source, 'snapshot')
  const release = { id: 1, name: null, tag_name: 'v2.0', body: '## Neu\n- **Fett** und [Link](https://x)', html_url: 'https://github.com/x', published_at: '2027-01-01T00:00:00Z', draft: false, prerelease: false }
  const own = releaseNews('Navira', 'Navira Launcher', [release, { ...release, draft: true }])
  assert.deepEqual(own.map((n) => [n.title, n.text]), [['Navira Launcher 2.0', '• Fett und Link']])
  assert.deepEqual(mergeNews([news, patch, own]).map((n) => n.id), ['Navira:1', 'patch:1', 'news:a'])
  assert.ok(plain('x'.repeat(900)).length <= 420)
})
