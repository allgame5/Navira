// Startet die gepackte App unter Windows und prüft ihre Absicherung.
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const dir = resolve('release/win-unpacked')
const exe = join(dir, 'Navira Launcher.exe')
const asar = join(dir, 'resources/app.asar')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

async function starts(extra = {}) {
  const data = mkdtempSync(join(tmpdir(), 'navira-'))
  const child = spawn(exe, [], { env: { ...process.env, NAVIRA_DATA_DIR: data, NAVIRA_SHARED_DIR: join(data, 'shared'), ...extra }, stdio: 'ignore' })
  for (let i = 0; i < 30 && !existsSync(join(data, 'config/settings.json')); i++) await wait(1000)
  await wait(3000)
  const ok = existsSync(join(data, 'config')) && child.exitCode === null
  spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'])
  await wait(1500)
  return ok
}
const check = (name, ok) => {
  console.log(`${ok ? 'ok    ' : 'FEHLER'} ${name}`)
  if (!ok) process.exitCode = 1
}

check('App startet', await starts())

const proof = join(tmpdir(), 'als-node.txt')
const script = join(tmpdir(), 'als-node.cjs')
writeFileSync(script, `require('fs').writeFileSync(${JSON.stringify(proof)}, 'x')`)
spawnSync(exe, [script], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', NAVIRA_DATA_DIR: mkdtempSync(join(tmpdir(), 'navira-')) }, timeout: 8000 })
check('lässt sich nicht als Node starten', !existsSync(proof))
spawnSync('taskkill', ['/im', 'Navira Launcher.exe', '/t', '/f'])
await wait(1500)

// Ein Byte im Kopf des Archivs ändern: Die App darf dann nicht mehr laufen.
copyFileSync(asar, `${asar}.gut`)
const bytes = readFileSync(asar)
const at = bytes.indexOf('"offset":"')
bytes[at + 1] = 'O'.charCodeAt(0)
writeFileSync(asar, bytes)
check('veränderte Programmdatei startet nicht', !(await starts()))
copyFileSync(`${asar}.gut`, asar)
check('App startet danach wieder', await starts())
