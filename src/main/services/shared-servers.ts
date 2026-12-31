import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { byte, compounds, readNbt, string, writeNbt, type Compound } from '../core/nbt.ts'
import { changeShared, readShared } from '../naviracore/index.ts'
import { replaceFile } from '../naviracore/shared-folder.ts'

/** Liegt im gemeinsamen Ordner und kommt so über Sync auch auf andere PCs. */
const SHARED = 'mods/serverlist.json'
const MAX_SERVERS = 200

export type Server = { name: string; ip: string; acceptTextures?: number }

const textOf = (c: Compound, key: string): string => String(c.get(key)?.value ?? '')
/** Zuletzt direkt eingegebene Adressen stehen versteckt in derselben Liste. */
const isHidden = (c: Compound): boolean => !!c.get('hidden')?.value

function load(dir: string): { root: Compound; list: Compound[] } {
  const file = join(dir, 'servers.dat')
  const root: Compound = existsSync(file) ? readNbt(readFileSync(file)) : new Map()
  return { root, list: (root.get('servers')?.value.values as Compound[] | undefined) ?? [] }
}

const toServer = (c: Compound): Server => {
  const textures = c.get('acceptTextures')?.value as number | undefined
  return { name: textOf(c, 'name'), ip: textOf(c, 'ip'), ...(textures === undefined ? {} : { acceptTextures: textures }) }
}

export function sharedServers(): Server[] {
  const { servers } = readShared(SHARED)
  return Array.isArray(servers)
    ? (servers as unknown[]).filter((s): s is Server => typeof (s as Server | null)?.ip === 'string' && typeof (s as Server).name === 'string').slice(0, MAX_SERVERS)
    : []
}

/** Server, die in der Liste dieser Instanz zu sehen sind */
export const readServers = (dir: string): Server[] => unique(load(dir).list.filter((c) => !isHidden(c)).map(toServer))

const unique = (list: Server[]): Server[] => [...new Map(list.filter((s) => s.ip).map((s) => [s.ip.toLowerCase(), s])).values()]
const same = (a: Server[], b: Server[]): boolean => JSON.stringify(a) === JSON.stringify(b)

/**
 * Übernimmt Änderungen dieser Instanz. base = die Liste, mit der sie zuletzt gestartet ist.
 * Ohne base ist sie neu dabei: Dann kommen beide Listen zusammen und nichts geht verloren.
 */
export function harvestServers(dir: string, base: Server[] | undefined): void {
  if (!existsSync(join(dir, 'servers.dat'))) return
  const now = readServers(dir)
  const before = sharedServers()
  if (base && same(now, base)) return
  const mine = new Set(now.map((s) => s.ip.toLowerCase()))
  const old = new Set(base?.map((s) => s.ip.toLowerCase()))
  // Was inzwischen woanders dazukam, bleibt. Was hier gelöscht wurde, verschwindet überall.
  const others = before.filter((s) => !mine.has(s.ip.toLowerCase()) && !old.has(s.ip.toLowerCase()))
  const next = (base ? [...now, ...others] : [...others, ...now]).slice(0, MAX_SERVERS)
  if (!same(next, before)) changeShared(SHARED, { servers: next })
}

/** Schreibt die gemeinsame Liste in die Instanz und gibt sie als neuen Stand zurück. */
export function applyServers(dir: string): Server[] | undefined {
  const list = sharedServers()
  if (!list.length && !('servers' in readShared(SHARED))) return undefined
  const { root, list: before } = load(dir)
  const known = new Map(before.map((c) => [textOf(c, 'ip').toLowerCase(), c]))
  const next = list.map((s): Compound => {
    // Das Symbol des Servers behält jede Instanz selbst.
    const c: Compound = new Map(known.get(s.ip.toLowerCase()))
    c.delete('hidden')
    c.set('name', string(s.name)).set('ip', string(s.ip))
    if (typeof s.acceptTextures === 'number') c.set('acceptTextures', byte(s.acceptTextures ? 1 : 0))
    else c.delete('acceptTextures')
    return c
  })
  const visible = before.filter((c) => !isHidden(c)).map(toServer)
  if (!same(visible, list)) {
    root.set('servers', compounds([...next, ...before.filter((c) => isHidden(c) && !list.some((s) => s.ip.toLowerCase() === textOf(c, 'ip').toLowerCase()))]))
    replaceFile(join(dir, 'servers.dat'), writeNbt(root))
  }
  return list
}
