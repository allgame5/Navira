import { randomUUID } from 'node:crypto'
import { createConnection, type Socket } from 'node:net'
import { join } from 'node:path'
import type { Activity } from './presence.ts'

const OP = { handshake: 0, frame: 1, close: 2, ping: 3, pong: 4 }
const READY_TIMEOUT_MS = 8000

/** Alle Orte, an denen Discord auf diesem System lauschen kann. */
export function discordPaths(platform = process.platform, env = process.env): string[] {
  const ids = [...Array(10).keys()]
  if (platform === 'win32') return ids.map((i) => `\\\\?\\pipe\\discord-ipc-${i}`)
  const base = env.XDG_RUNTIME_DIR || env.TMPDIR || env.TMP || env.TEMP || '/tmp'
  // Unter Linux liegen Snap- und Flatpak-Versionen in eigenen Unterordnern.
  const dirs = platform === 'linux' ? ['', 'snap.discord', 'app/com.discordapp.Discord', 'app/dev.vencord.Vesktop'] : ['']
  return dirs.flatMap((dir) => ids.map((i) => join(base, dir, `discord-ipc-${i}`)))
}

function encode(op: number, payload: unknown): Buffer {
  const data = Buffer.from(JSON.stringify(payload))
  const head = Buffer.alloc(8)
  head.writeUInt32LE(op, 0)
  head.writeUInt32LE(data.length, 4)
  return Buffer.concat([head, data])
}

const open = (path: string): Promise<Socket | null> =>
  new Promise((resolve) => {
    const socket = createConnection(path)
    socket.once('connect', () => resolve(socket))
    // Bleibt für die ganze Lebensdauer: Nach einem Fehler folgt immer "close", und nur das zählt.
    socket.on('error', () => resolve(null))
  })

export interface DiscordConnection {
  setActivity(activity: Activity | null): void
  close(): void
}

/** Verbindet sich mit dem laufenden Discord. Ergibt null, wenn keines erreichbar ist, und wirft nie. */
export async function connectDiscord(appId: string, onClose: () => void, paths = discordPaths()): Promise<DiscordConnection | null> {
  for (const path of paths) {
    const socket = await open(path)
    if (socket && (await handshake(socket, appId))) {
      socket.once('close', onClose)
      if (socket.destroyed) queueMicrotask(onClose)
      return {
        setActivity: (activity) => {
          if (!socket.writable) return
          socket.write(encode(OP.frame, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity }, nonce: randomUUID() }))
        },
        close: () => {
          socket.off('close', onClose)
          // end() schickt noch ausstehende Daten, etwa das Leeren des Status.
          socket.end()
        }
      }
    }
  }
  return null
}

/** Meldet die App an und beantwortet danach Pings. Ergibt false, wenn Discord ablehnt oder nicht antwortet. */
function handshake(socket: Socket, appId: string): Promise<boolean> {
  return new Promise((resolve) => {
    const finish = (ok: boolean): void => {
      clearTimeout(timer)
      if (!ok) socket.destroy()
      resolve(ok)
    }
    const timer = setTimeout(() => finish(false), READY_TIMEOUT_MS)
    socket.once('close', () => finish(false))

    let buffer = Buffer.alloc(0)
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk as Buffer])
      while (buffer.length >= 8 && buffer.length >= 8 + buffer.readUInt32LE(4)) {
        const op = buffer.readUInt32LE(0)
        const body = buffer.subarray(8, 8 + buffer.readUInt32LE(4)).toString()
        buffer = buffer.subarray(8 + buffer.readUInt32LE(4))
        try {
          const message = JSON.parse(body) as { evt?: string }
          if (op === OP.ping) socket.write(encode(OP.pong, message))
          else if (op === OP.close) socket.destroy()
          else if (message.evt === 'READY') finish(true)
        } catch {
          socket.destroy()
        }
      }
    })
    socket.write(encode(OP.handshake, { v: 1, client_id: appId }))
  })
}
