import { constants } from 'node:fs'
import { copyFile, mkdir, readdir, realpath, stat, statfs } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { t } from '../../../shared/i18n.ts'
import type { Loader } from '../../../shared/types.ts'
import { parallel, type DownloadProgress } from '../../core/http.ts'

/** Entsteht beim Spielen neu oder gehört dem anderen Launcher */
const SKIP = new Set([
  'logs', 'crash-reports', 'natives', '.fabric', '.quilt', '.mixin.out', '.cache', 'debug',
  'instance.json', 'minecraftinstance.json', 'profile.json', '.curseclient', '.navira-instance.json', '.navira-options.json', '.navira-mods.json',
  // Hauptordner von Minecraft: Spieldateien, die hier schon gemeinsam liegen
  'assets', 'libraries', 'versions', 'runtime', 'bin', 'staging', 'downloads', 'quickplay', 'clientid.txt', 'treatment_tags.json', 'updatelog.txt'
])
const skipped = (name: string): boolean => SKIP.has(name) || /^(launcher_|webcache)/.test(name)
/** Freier Platz, der nach dem Kopieren bleiben soll */
const RESERVE = 500e6

interface Item { from: string; to: string; size: number }

async function collect(from: string, to: string, loader: Loader, signal: AbortSignal): Promise<Item[]> {
  const items: Item[] = []
  const walk = async (dir: string, target: string, top: boolean, above: string[]): Promise<void> => {
    signal.throwIfAborted()
    // Verknüpfte Ordner werden mitkopiert. Zeigt einer auf einen Ordner über sich, ist hier Schluss.
    const real = await realpath(dir)
    if (above.includes(real)) return
    for (const name of await readdir(dir)) {
      const lower = name.toLowerCase()
      if (lower === 'session.lock' || (top && (skipped(lower) || (lower === 'mods' && loader === 'vanilla')))) continue
      const path = join(dir, name)
      const info = await stat(path).catch(() => null)
      if (info?.isDirectory()) await walk(path, join(target, name), false, [...above, real])
      else if (info?.isFile()) items.push({ from: path, to: join(target, name), size: info.size })
    }
  }
  await walk(from, to, true, [])
  return items
}

/** Kopiert Welten, Mods und Einstellungen. Das Original bleibt unverändert. */
export async function copyGameDir(from: string, to: string, loader: Loader, signal: AbortSignal, report: (p: DownloadProgress) => void): Promise<void> {
  const items = await collect(from, to, loader, signal)
  const totalBytes = items.reduce((n, i) => n + i.size, 0)
  await mkdir(to, { recursive: true })
  const { bavail, bsize } = await statfs(to)
  if (bavail * bsize < totalBytes + RESERVE) throw new Error(t('Nicht genug Speicherplatz: {0} GB werden gebraucht.', Math.ceil((totalBytes + RESERVE) / 1e8) / 10))
  await Promise.all([...new Set(items.map((i) => dirname(i.to)))].map((dir) => mkdir(dir, { recursive: true })))
  let doneBytes = 0
  await parallel(items, 8, async (item) => {
    signal.throwIfAborted()
    await copyFile(item.from, item.to, constants.COPYFILE_FICLONE)
    report({ doneBytes: (doneBytes += item.size), totalBytes })
  })
  signal.throwIfAborted()
}
