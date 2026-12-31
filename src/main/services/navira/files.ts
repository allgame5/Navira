import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { downloadAll, sha1Of, type DownloadProgress } from '../../core/http.ts'
import { safeJoin } from '../../core/paths.ts'
import type { InstanceManifest } from './catalog.ts'

const STATE = '.navira-instance.json'

/** Welche Dateien der Launcher in dieser Instanz verwaltet. Alles andere im Ordner gehört dem Nutzer. */
export interface InstanceState {
  revision: string
  files: { mod: string; path: string }[]
  /** Voreinstellungen für die options.txt, bis zum ersten Start */
  options?: Record<string, string>
  /** Vom Launcher geschriebene Einstellungen der Mods: Pfad und Prüfsumme */
  presets?: Record<string, string>
}

export async function readState(dir: string): Promise<InstanceState> {
  try {
    const o = JSON.parse(await readFile(join(dir, STATE), 'utf8')) as InstanceState | Record<string, string>
    if (Array.isArray(o.files)) return o as InstanceState
    // Bis 1.4 stand hier nur „Mod: Dateiname“.
    return { revision: '', files: Object.entries(o as Record<string, string>).filter(([, f]) => f).map(([mod, f]) => ({ mod, path: `mods/${f}` })) }
  } catch {
    return { revision: '', files: [] }
  }
}

const off = (path: string): string => `${path}.disabled`
const present = (dir: string, path: string): boolean => existsSync(join(dir, path)) || existsSync(join(dir, off(path)))

export const isComplete = (dir: string, state: InstanceState): boolean => state.files.length > 0 && state.files.every((f) => present(dir, f.path))

/** Schreibt Einstellungen der Mods. Was der Nutzer oder die Mod seitdem geändert hat, bleibt. */
async function writePresets(dir: string, files: { path: string; text: string }[], written: Record<string, string>): Promise<Record<string, string>> {
  const next: Record<string, string> = {}
  for (const { path, text } of files) {
    const file = safeJoin(dir, path)
    const now = await readFile(file).then(sha1Of, () => null)
    if (now && now !== written[path]) {
      if (written[path]) next[path] = written[path]
      continue
    }
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, text)
    next[path] = sha1Of(text)
  }
  return next
}

/**
 * Bringt einen Instanz-Ordner auf den Stand des Katalogs: Neues laden, Geändertes ersetzen, Entferntes löschen.
 * Unveränderte Dateien bleiben liegen, abgeschaltete Mods bleiben abgeschaltet. Gibt die gelöschten Pfade zurück.
 */
export async function applyManifest(
  dir: string, manifest: InstanceManifest,
  { signal, onProgress, download = downloadAll }: { signal?: AbortSignal; onProgress?: (p: DownloadProgress) => void; download?: typeof downloadAll } = {}
): Promise<string[]> {
  const before = await readState(dir)
  const pathOf = new Map(before.files.map((f) => [f.mod, f.path]))
  const disabled = (path: string | undefined): boolean => !!path && !existsSync(join(dir, path)) && existsSync(join(dir, off(path)))
  /** Neu dazugekommen und im Katalog ausgeschaltet. Hat der Nutzer die Mod eingeschaltet, bleibt sie an. */
  const startsOff = (f: InstanceManifest['files'][number]): boolean => !!f.disabled && !pathOf.has(f.mod) && !existsSync(join(dir, f.path))
  const targets = manifest.files.map((f) => ({ ...f, target: disabled(pathOf.get(f.mod)) || disabled(f.path) || startsOff(f) ? off(f.path) : f.path }))

  await download(targets.map(({ url, sha1, sha256, size, target }) => ({ url, sha1, sha256, size, path: safeJoin(dir, target) })), { signal, onProgress })
  signal?.throwIfAborted()

  // Erst wenn alles Neue da ist, verschwindet das Alte. Bricht etwas ab, startet die Instanz mit dem bisherigen Stand.
  const current = new Set(manifest.files.map((f) => f.path))
  const removed = before.files.map((f) => f.path).filter((path) => !current.has(path))
  for (const path of removed) for (const file of [path, off(path)]) await rm(safeJoin(dir, file), { force: true })
  const presets = await writePresets(dir, manifest.preset?.files ?? [], before.presets ?? {})
  const state: InstanceState = { revision: manifest.revision, files: manifest.files.map(({ mod, path }) => ({ mod, path })), options: manifest.preset?.options, presets }
  await writeFile(join(dir, STATE), JSON.stringify(state, null, 2))
  return removed
}
