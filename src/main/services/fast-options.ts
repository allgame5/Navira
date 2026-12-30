import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { readShared } from '../naviracore/index.ts'

/** Startwerte für mehr FPS. Alles andere bleibt beim Standard von Minecraft. */
const FAST = { enableVsync: 'false', maxFps: '260', renderDistance: '10', simulationDistance: '8' }

/** Nur für den allerersten Start: Wer schon einmal etwas eingestellt hat, behält seine Werte. */
export function writeFastOptions(gameDir: string): void {
  const file = join(gameDir, 'options.txt')
  if (existsSync(file) || Object.keys(readShared('minecraft.json')).length) return
  writeFileSync(file, Object.entries(FAST).map(([k, v]) => `${k}:${v}\n`).join(''))
}
