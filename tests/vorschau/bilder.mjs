// Öffnet die fertige Oberfläche mit Beispieldaten in Chrome und fotografiert jede Ansicht.
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { extname, join } from 'node:path'
import { chromium } from 'playwright-core'

const ROOT = 'out/renderer'
const OUT = 'vorschau'
mkdirSync(OUT, { recursive: true })
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.ogg': 'audio/ogg', '.woff2': 'font/woff2' }
const server = createServer((req, res) => {
  try {
    const file = join(ROOT, new URL(req.url, 'http://x').pathname)
    const data = readFileSync(file)
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(data)
  } catch { res.writeHead(404).end() }
}).listen(4173)

const SKINS = 'src/renderer/src/assets/skins/'
const skins = readdirSync(SKINS).map((f) => [f.slice(0, -4), `data:image/png;base64,${readFileSync(SKINS + f).toString('base64')}`])

function bridge({ skins, language, plain }) {
  const look = ([name, image], i) => ({ id: String(i), name: name[0].toUpperCase() + name.slice(1), slim: i % 2 === 1, cape: i === 0 ? 'c1' : null, image })
  const c = document.createElement('canvas'); c.width = 64; c.height = 32
  const g = c.getContext('2d'); g.fillStyle = '#5b2bd0'; g.fillRect(0, 0, 22, 17); g.fillStyle = '#f3c14b'; g.fillRect(4, 5, 4, 6)
  const cover = document.createElement('canvas'); cover.width = cover.height = 128
  const k = cover.getContext('2d'); const grad = k.createLinearGradient(0, 0, 128, 128); grad.addColorStop(0, '#ff7a59'); grad.addColorStop(1, '#5b2bd0'); k.fillStyle = grad; k.fillRect(0, 0, 128, 128)
  const wardrobe = { looks: skins.map(look), worn: '0', capes: [{ id: 'c1', name: 'Gold', image: c.toDataURL(), active: true }] }
  const profile = (id, name, mcVersion, image, n) => ({ id, name, subtitle: 'Fabric mit Performance-Mods', mcVersion, loader: 'fabric', loaderVersion: null, ramMb: null, image: `preset:${image}`, gameDir: null, jvmArgs: '', favorite: true, navira: n ? { id: 'x', published: '2026-12-30' } : null, pack: null, importedFrom: null, group: null, shared: null, server: null, createdAt: 1, lastPlayed: 1, playTimeSec: 9000 })
  const news = [
    ['navira', 'Navira', 'Navira Menus 5.4.0', '• Neue, weiche Klänge\n• FPS-Schub im Navira-Design', '2026-12-31'], ['minecraft', 'Minecraft', 'Minecraft: Java Edition 26.4.1', 'Behebt Abstürze und Fehler in Realms.', '2026-12-17'],
    ['navira', 'Navira', 'Navira Client 1.4.0', '• 52 Funktionen\n• Logo neben dem Namen', '2027-01-01'], ['snapshot', 'Snapshot', '26.5 Snapshot 1', 'Neu', '2026-12-20']
  ].map(([source, label, title, text, date], i) => ({ id: String(i), source, label, title, text, date, image: null, url: 'https://example.org' })).sort((a, b) => b.date.localeCompare(a.date))
  const answers = {
    getSettings: { ramMb: 6144, javaPath: null, msClientId: '', width: 1280, height: 720, fullscreen: false, minimizeOnLaunch: true, discordPresence: true, showSnapshots: false, language, socials: true, sharedOptions: true, sharedServers: true, sharedPacks: true, joinServer: false, serverAddress: '', lastServer: '', activeProfileId: 'a', lastSeenRelease: null, setupDone: true, nowPlaying: true, uiSounds: true, discordUser: { id: '1', name: 'Synx', avatar: null } },
    getSystemInfo: { totalRamMb: 16384, dataDir: '/x', appVersion: '1.8.0', builtInClientId: true },
    listProfiles: [profile('a', 'Navira 26.4', '26.4.1', 'campfire', true), profile('b', 'Survival', '1.21.11', 'bamboo'), profile('c', 'PvP', '1.21.1', 'city')],
    listAccounts: [{ uuid: 'u', name: 'SynxBit', skinUrl: skins[0][1], active: true, loginError: null }],
    getGameStates: [], getLogs: [], getUpdateState: null, getSync: null, getTheme: 'winter', listNavira: [], listVersions: [], listJava: [], listCrashes: [], listSessions: [], listImports: [],
    getSocials: { status: 'off', message: null, friends: [], incoming: [], outgoing: [], chats: {} },
    getWardrobe: wardrobe, refreshWardrobe: wardrobe, wearLook: { ...wardrobe, worn: '2' }, updateLook: wardrobe, listNews: news,
    getMedia: { title: 'Nachtfahrt', artist: 'Beispielband', app: 'Spotify', playing: true, position: 74, duration: 214, seek: true, cover: cover.toDataURL(), at: Date.now() }
  }
  // Wie bei Browsern und kleinen Playern: kein Cover, langer Titel, angehalten
  if (plain) Object.assign(answers.getMedia, { title: 'Ein sehr langer Titel, der nicht in die Karte passt', artist: '', app: 'Firefox', playing: false, cover: null, seek: false })
  window.navira = { api: new Proxy({}, { get: (_, name) => async () => structuredClone(answers[name] ?? null) }), on: () => () => {} }
}

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
const errors = []
async function open(width, height, language, options = {}) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: options.scale ?? 1 })
  page.on('pageerror', (e) => errors.push(`${e}`))
  page.on('response', (r) => r.status() >= 400 && console.log('fehlt:', r.url()))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.addInitScript(bridge, { skins, language, plain: options.plain })
  await page.goto('http://localhost:4173/index.html')
  await page.waitForTimeout(2500)
  return page
}
const shot = async (page, name) => {
  await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 72 })
  console.log(`BILD ${name} ${readFileSync(`${OUT}/${name}.jpg`).toString('base64')}`)
}
const page = await open(1240, 780, 'de')
await shot(page, 'start')
await page.getByRole('button', { name: 'Garderobe öffnen' }).click()
await page.waitForTimeout(2200)
await shot(page, 'garderobe')
await page.getByRole('button', { name: 'Anziehen' }).nth(1).click()
await page.waitForTimeout(450)
await shot(page, 'angezogen')
for (const [name, file] of [['Vorlagen', 'vorlagen'], ['Capes', 'capes'], ['Animationen', 'animationen']]) {
  await page.getByRole('button', { name, exact: true }).click()
  await page.waitForTimeout(1800)
  await shot(page, file)
}
await page.getByRole('button', { name: 'News', exact: true }).click()
await page.waitForTimeout(900)
await shot(page, 'news')
await page.getByRole('button', { name: 'Einstellungen' }).click()
await page.waitForTimeout(700)
await page.getByRole('heading', { name: 'Discord' }).scrollIntoViewIfNeeded()
await page.waitForTimeout(300)
await shot(page, 'einstellungen')
const near = await open(1240, 780, 'de', { scale: 2 })
await shot(near, 'nah')
await near.getByRole('button', { name: 'Garderobe öffnen' }).hover()
await near.waitForTimeout(900)
await shot(near, 'nah-winken')
const plain = await open(1240, 780, 'de', { scale: 2, plain: true })
await shot(plain, 'ohne-cover')
await plain.waitForTimeout(5500)
await shot(plain, 'ohne-cover-spaeter')
const small = await open(980, 640, 'en')
await shot(small, 'klein')
await small.getByRole('button', { name: 'Wardrobe', exact: true }).click()
await small.waitForTimeout(1800)
await shot(small, 'klein-garderobe')
await browser.close()
server.close()
console.log(errors.length ? `FEHLER ${errors.join('\n')}` : 'keine Fehler in der Konsole')
process.exit(errors.some((e) => !/favicon|404/.test(e)) ? 1 : 0)
