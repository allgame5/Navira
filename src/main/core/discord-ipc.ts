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

/** Das Konto, das in Discord angemeldet ist. Discord nennt es jeder App, die sich verbindet. */
export interface DiscordAccount { id: string; name: string; avatar: string | null }

export interface DiscordConnection {
  user: DiscordAccount | null
  setActivity(activity: Activity | null): void
  close(): void
}

/** Verbindet sich mit dem laufenden Discord. Ergibt null, wenn keines erreichbar ist, und wirft nie. */
export async function connectDiscord(appId: string, onClose: () => void, paths = discordPaths()): Promise<DiscordConnection | null> {
  for (const path of paths) {
    const socket = await open(path)
    const user = socket && (await handshake(socket, appId))
    if (socket && user !== false && user !== null) {
      socket.once('close', onClose)
      if (socket.destroyed) queueMicrotask(onClose)
      return {
        user: user ?? null,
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

function readUser(data: unknown): DiscordAccount | undefined {
  const user = (data as { user?: Record<string, unknown> } | undefined)?.user
  if (!user || !/^\d{5,25}$/.test(String(user.id))) return undefined
  const avatar = /^(a_)?[0-9a-f]{32}$/.test(String(user.avatar)) ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128` : null
  return { id: String(user.id), name: String(user.global_name || user.username || 'Discord').slice(0, 40), avatar }
}

/** Meldet die App an und beantwortet danach Pings. Ergibt false, wenn Discord ablehnt oder nicht antwortet, sonst das Konto. */
function handshake(socket: Socket, appId: string): Promise<DiscordAccount | undefined | false> {
  return new Promise((resolve) => {
    const finish = (user: DiscordAccount | undefined | false): void => {
      clearTimeout(timer)
      if (user === false) socket.destroy()
      resolve(user)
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
          const message = JSON.parse(body) as { evt?: string; data?: unknown }
          if (op === OP.ping) socket.write(encode(OP.pong, message))
          else if (op === OP.close) socket.destroy()
          else if (message.evt === 'READY') finish(readUser(message.data))
        } catch {
          socket.destroy()
        }
      }
    })
    socket.write(encode(OP.handshake, { v: 1, client_id: appId }))
  })
}
