// Startet das echte PowerShell-Skript, schaltet einmal um und beendet es wie der Launcher über stdin.
import { spawn } from 'node:child_process'
import { encodeScript, WINDOWS_SCRIPT } from '../../src/main/services/media/windows.ts'

const child = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encodeScript(WINDOWS_SCRIPT)])
let out = ''
let error = ''
child.stdout.on('data', (d) => (out += d))
child.stderr.on('data', (d) => (error += d))
setTimeout(() => child.stdin.write('toggle\n'), 9000)
setTimeout(() => child.stdin.end(), 11_000)
const limit = setTimeout(() => { console.error('Skript endet nicht von selbst'); child.kill(); process.exit(1) }, 25_000)
child.on('exit', (code) => {
  clearTimeout(limit)
  console.log('Ausgabe:', JSON.stringify(out), 'Fehler:', error.slice(0, 1500), 'Code:', code)
  process.exit(out.startsWith('null') && code === 0 ? 0 : 1)
})
