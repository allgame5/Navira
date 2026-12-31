import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { readShared } from '../naviracore/index.ts'
import { clientJarPath } from './manifest.ts'

/** Startwerte für mehr FPS. Alles andere bleibt beim Standard von Minecraft. */
const FAST = { enableVsync: 'false', maxFps: '260', renderDistance: '10', simulationDistance: '8' }

/** Ohne diese Nummer hält Minecraft die Datei für uralt und scheitert beim Umwandeln der Tasten. */
function dataVersion(mcVersion: string): string | null {
  try {
    const { 'version.json': raw } = unzipSync(readFileSync(clientJarPath(mcVersion)), { filter: (f) => f.name === 'version.json' })
    const version = raw && (JSON.parse(strFromU8(raw)) as { world_version?: number }).world_version
    return version ? String(version) : null
  } catch {
    return null
  }
}

/**
 * Nur für den allerersten Start der Instanz: erst die schnellen Werte, darüber die Voreinstellungen aus dem Katalog.
 * Was der Nutzer schon woanders eingestellt hat, geht danach vor (applyOptions).
 */
export function writeStartOptions(gameDir: string, mcVersion: string, preset: Record<string, string> = {}): void {
  const file = join(gameDir, 'options.txt')
  if (existsSync(file)) return
  const fresh = !Object.keys(readShared('minecraft.json')).length
  const options: Record<string, string> = { ...(fresh ? FAST : {}), ...preset }
  if (!Object.keys(options).length) return
  const version = Object.keys(preset).length ? dataVersion(mcVersion) : null
  const lines = Object.entries(options).filter(([k]) => k !== 'version' && (version || !k.startsWith('key_')))
  writeFileSync(file, [...(version ? [['version', version]] : []), ...lines].map(([k, v]) => `${k}:${v}\n`).join(''))
}
