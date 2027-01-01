import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, unwatchFile, utimesSync, watchFile } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { nativeImage } from 'electron'
import type { Media, MediaCommand } from '../../../shared/types.ts'
import { MEDIA_COMMANDS } from '../../../shared/types.ts'
import { launcherLog } from '../../core/log.ts'
import { replaceFile, sharedDir } from '../../naviracore/shared-folder.ts'
import { getSettings } from '../settings.ts'
import { parseLine, parseMpris, type RawMedia } from './parse.ts'
import { encodeScript, WINDOWS_SCRIPT } from './windows.ts'
import { t } from '../../../shared/i18n.ts'

/**
 * Zeigt, was gerade läuft, und steuert den Player. Im Spiel zeigt NaviraMENUS dasselbe an:
 *
 *   playing/now.json      { title, artist, app, playing, position, duration, at, cover }
 *   playing/cover.png     Cover, 128 Pixel breit
 *   playing/command.json  Befehl aus dem Spiel: { action, at }
 */
const LINUX_POLL_MS = 1500
const COMMAND_POLL_MS = 250
const COMMAND_MAX_AGE_MS = 5000
const RESTART_MS = 20_000
/** So oft zeigt die Datei, dass der Launcher noch läuft. Das Spiel blendet sie nach 30 Sekunden Stille aus. */
const ALIVE_MS = 10_000
const COVER = 128
/** So lange melden Player nach dem Spulen manchmal noch die alte Stelle. */
const SEEK_SETTLE_MS = 1800

const run = promisify(execFile)
let current: Media | null = null
let emit: (media: Media | null) => void = () => {}
let wanted = (): boolean => false
let helper: ChildProcessWithoutNullStreams | null = null
let timer: NodeJS.Timeout | null = null
let retryAt = 0
let player = ''
let coverKey = ''
let cover: string | null = null
let lastCommand = Date.now()
let seekUntil = 0

const dir = (): string => join(sharedDir(), 'playing')
export const getMedia = (): Media | null => current

/** visible: Jemand sieht gerade die Anzeige, im Launcher oder im Spiel. */
export function initMedia(listener: typeof emit, visible: () => boolean): void {
  emit = listener
  wanted = () => getSettings().nowPlaying && visible()
  mkdirSync(dir(), { recursive: true })
  rmSync(join(dir(), 'now.json'), { force: true })
  watchFile(join(dir(), 'command.json'), { interval: COMMAND_POLL_MS, persistent: false }, readCommand)
  setInterval(() => {
    if (!current) return
    try {
      utimesSync(join(dir(), 'now.json'), new Date(), new Date())
    } catch {
      // Die Datei kommt mit der nächsten Meldung wieder.
    }
  }, ALIVE_MS).unref()
  syncMedia()
}

/** Startet oder beendet die Abfrage, je nachdem, ob sie gerade jemand braucht. */
export function syncMedia(): void {
  if (!wanted()) return stop()
  if (process.platform === 'win32') startWindows()
  else if (process.platform === 'linux' && !timer) {
    timer = setInterval(() => void pollLinux(), LINUX_POLL_MS)
    void pollLinux()
  }
}

export function stopMedia(): void {
  unwatchFile(join(dir(), 'command.json'))
  stop()
}

function stop(): void {
  if (timer) clearInterval(timer)
  timer = null
  helper?.stdin.end()
  helper = null
  void publish(null)
}

function startWindows(): void {
  if (helper || Date.now() < retryAt) return
  const shell = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const child = spawn(shell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encodeScript(WINDOWS_SCRIPT)], { windowsHide: true })
  helper = child
  let error = ''
  child.stderr.on('data', (d: Buffer) => (error = (error + d.toString()).slice(-400)))
  child.stdin.on('error', () => {})
  createInterface({ input: child.stdout }).on('line', (line) => {
    const raw = parseLine(line)
    if (helper === child && raw !== undefined) void publish(raw)
  })
  const ended = (reason: string): void => {
    if (helper !== child) return
    helper = null
    retryAt = Date.now() + RESTART_MS
    void publish(null)
    launcherLog('INFO', t('Anzeige der laufenden Musik nicht möglich: {0}', reason))
    setTimeout(syncMedia, RESTART_MS + 100)
  }
  child.on('error', (e) => ended(e.message))
  child.on('exit', (code) => ended(error.trim() || String(code)))
}

const BUS = ['--user', '--json=short']
const OBJECT = '/org/mpris/MediaPlayer2'
const INTERFACE = 'org.mpris.MediaPlayer2.Player'

/** Unter Linux sprechen alle Player MPRIS. busctl gehört zu systemd und ist fast überall dabei. */
async function pollLinux(): Promise<void> {
  try {
    const { stdout } = await run('busctl', [...BUS, 'list'], { timeout: 3000 })
    const names = (JSON.parse(stdout) as { name: string }[]).map((n) => n.name).filter((n) => n.startsWith('org.mpris.MediaPlayer2.'))
    const found = (await Promise.all(names.map(async (name) => {
      const answer = await run('busctl', [...BUS, 'get-property', name, OBJECT, INTERFACE, 'PlaybackStatus', 'Position', 'Metadata'], { timeout: 3000 }).catch(() => null)
      const media = answer && parseMpris(name, answer.stdout)
      return media && { name, media }
    }))).filter((x) => x !== null)
    const best = found.find((f) => f.media.playing) ?? found.find((f) => f.name === player) ?? found[0]
    if (!timer) return
    player = best?.name ?? ''
    await publish(best?.media ?? null)
  } catch {
    await publish(null)
  }
}

/** Verkleinert das Cover auf ein Quadrat. Adressen kommen nur unter Linux vor. */
async function loadCover(source: string): Promise<string | null> {
  try {
    let data: Buffer
    if (source.startsWith('file://')) data = await readFile(fileURLToPath(source))
    else if (source.startsWith('https://')) {
      const res = await fetch(source, { signal: AbortSignal.timeout(8000) })
      if (!res.ok) return null
      data = Buffer.from(await res.arrayBuffer())
    } else if (source.startsWith('data:')) data = Buffer.from(source.slice(source.indexOf(',') + 1), 'base64')
    else data = Buffer.from(source, 'base64')
    const image = nativeImage.createFromBuffer(data)
    const { width, height } = image.getSize()
    if (!width || !height) return null
    const side = Math.min(width, height)
    const square = image.crop({ x: (width - side) >> 1, y: (height - side) >> 1, width: side, height: side }).resize({ width: COVER, height: COVER, quality: 'best' })
    replaceFile(join(dir(), 'cover.png'), square.toPNG())
    return square.toDataURL()
  } catch {
    return null
  }
}

async function publish(raw: RawMedia | null): Promise<void> {
  if (!raw) {
    if (!current) return
    current = null
    rmSync(join(dir(), 'now.json'), { force: true })
    return emit(null)
  }
  const song = `${raw.title}|${raw.artist}`
  const key = raw.cover === 'same' ? coverKey : `${song}|${raw.cover?.length ?? 0}`
  if (key !== coverKey) {
    coverKey = key
    const loaded = raw.cover ? await loadCover(raw.cover) : null
    // Inzwischen kann schon das nächste Lied laufen.
    if (key !== coverKey) return
    cover = loaded
  }
  const now = Date.now()
  if (now < seekUntil && current && current.title === raw.title && current.artist === raw.artist && current.playing === raw.playing) return
  const expected = current && current.position + (current.playing ? (now - current.at) / 1000 : 0)
  // Zwischen zwei Meldungen zählt die Anzeige selbst weiter.
  if (current && current.cover === cover && current.title === raw.title && current.artist === raw.artist && current.playing === raw.playing && current.duration === raw.duration && current.seek === raw.seek && Math.abs(expected! - raw.position) < 2.5) return
  show({ ...raw, cover, at: now })
}

/** Meldet den Stand an den Launcher und an das Spiel. */
function show(media: Media): void {
  current = media
  try {
    replaceFile(join(dir(), 'now.json'), JSON.stringify({ ...media, cover: cover ? coverKey : null }))
  } catch {
    // Das Spiel liest gerade. Die nächste Meldung kommt gleich.
  }
  emit(media)
}

export async function controlMedia(command: MediaCommand, position = 0): Promise<void> {
  if (!MEDIA_COMMANDS.includes(command)) return
  if (command === 'seek') {
    if (!current?.seek || !Number.isFinite(position)) return
    const target = Math.round(Math.max(0, Math.min(current.duration, position)))
    const before = current.position + (current.playing ? (Date.now() - current.at) / 1000 : 0)
    seekUntil = Date.now() + SEEK_SETTLE_MS
    show({ ...current, position: target, at: Date.now() })
    if (helper) helper.stdin.write(`seek ${target}\n`)
    else if (player) await run('busctl', ['--user', 'call', player, OBJECT, INTERFACE, 'Seek', 'x', '--', String(Math.round((target - before) * 1e6))], { timeout: 3000 })
    return
  }
  if (helper) helper.stdin.write(`${command}\n`)
  else if (player) {
    const method = { toggle: 'PlayPause', next: 'Next', previous: 'Previous' }[command]
    await run('busctl', ['--user', 'call', player, OBJECT, INTERFACE, method], { timeout: 3000 })
    setTimeout(() => void (timer && pollLinux()), 250)
  }
}

function readCommand(): void {
  const file = join(dir(), 'command.json')
  if (!existsSync(file)) return
  try {
    const { action, at } = JSON.parse(readFileSync(file, 'utf8')) as { action: MediaCommand; at: number }
    if (!(at > lastCommand) || Date.now() - at > COMMAND_MAX_AGE_MS) return
    lastCommand = at
    controlMedia(action).catch(() => {})
  } catch {
    // Halb geschrieben: Die nächste Änderung meldet sich wieder.
  }
}
