import type { Profile, Settings } from './types.ts'

export const DEFAULT_PORT = 25565

/** „host“, „host:port“ oder „[IPv6]:port“. null = keine gültige Adresse. Beginnt nie mit „-“, sonst hielte Minecraft sie für eine Option. */
export function parseServer(input: string): { host: string; port: number | null; address: string } | null {
  const m = /^(\[[\da-f:.]+\]|[\p{L}\p{N}_][\p{L}\p{N}._-]*)(?::(\d{1,5}))?$/iu.exec(input.trim())
  const port = m?.[2] ? Number(m[2]) : null
  if (!m || m[0].length > 255 || port === 0 || (port ?? 0) > 65535) return null
  return { host: m[1]!, port, address: m[0] }
}

/** Wo Launch hinführt: Adresse des Servers oder leer für das Hauptmenü. Die Instanz geht vor. */
export const serverFor = (profile: Pick<Profile, 'server'>, settings: Pick<Settings, 'joinServer' | 'serverAddress'>): string =>
  profile.server ?? (settings.joinServer ? settings.serverAddress : '')
