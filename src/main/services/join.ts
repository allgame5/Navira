import { resolveSrv } from 'node:dns/promises'
import { DEFAULT_PORT, parseServer } from '../../shared/server.ts'
import { delay } from '../core/http.ts'
import type { VersionJson } from './version.ts'

const SRV_WAIT_MS = 3000
/** Ab 1.17 (Java 16) schlägt Minecraft den Eintrag selbst nach. */
const RESOLVES_ITSELF = 16

type Lookup = (name: string) => Promise<{ name: string; port: number }[]>

/** Argumente, mit denen Minecraft gleich einem Server beitritt. null = diese Version kann es nicht (vor 1.6). */
export async function joinArguments(version: VersionJson, input: string, lookup: Lookup = resolveSrv): Promise<string[] | null> {
  const server = parseServer(input)
  if (!server) return null
  // Seit 1.20 heißt es Quick Play.
  if (JSON.stringify(version.arguments?.game ?? []).includes('quickPlayMultiplayer')) return ['--quickPlayMultiplayer', server.address]
  if (version.minecraftArguments !== undefined && !version.minecraftArguments.includes('--username')) return null
  let { host, port } = server
  if (port === null && (version.javaVersion?.majorVersion ?? 8) < RESOLVES_ITSELF) {
    const [srv] = await Promise.race([lookup(`_minecraft._tcp.${host}`).catch(() => []), delay(SRV_WAIT_MS).then(() => [])])
    if (srv && parseServer(srv.name)) ({ name: host, port } = srv)
  }
  return ['--server', host, '--port', String(port ?? DEFAULT_PORT)]
}
