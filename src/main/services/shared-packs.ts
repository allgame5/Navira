import { copyFileSync, existsSync, linkSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, utimesSync } from 'node:fs'
import { join } from 'node:path'
import { paths } from '../core/paths.ts'

const FOLDERS: Record<string, RegExp> = { resourcepacks: /\.zip$/i, shaderpacks: /\.zip(\.txt)?$/i }
const KEEP_REMOVED_MS = 30 * 24 * 3_600_000

/** Pfad → Größe und Zeitpunkt der letzten Änderung */
export type Packs = Record<string, string>

const root = (): string => join(paths.root, 'shared')
const mark = (path: string): string | null => {
  try {
    const s = statSync(path)
    return s.isFile() ? `${s.size}:${Math.floor(s.mtimeMs / 1000)}` : null
  } catch {
    return null
  }
}
const changedAt = (m: string): number => Number(m.split(':')[1])

const list = (base: string): Packs => Object.fromEntries(Object.entries(FOLDERS).flatMap(([folder, pattern]) => {
  try {
    return readdirSync(join(base, folder)).filter((f) => pattern.test(f)).flatMap((f) => { const m = mark(join(base, folder, f)); return m ? [[`${folder}/${f}`, m]] : [] })
  } catch {
    return []
  }
}))

/** Als harter Link belegt ein Pack nur einmal Platz. Einstellungen von Shadern ändern sich und werden deshalb kopiert. */
function place(from: string, to: string): void {
  mkdirSync(join(to, '..'), { recursive: true })
  const temp = `${to}.navira-tmp`
  rmSync(temp, { force: true })
  try {
    if (from.endsWith('.txt')) throw new Error('kopieren')
    linkSync(from, temp)
  } catch {
    copyFileSync(from, temp)
    const { atime, mtime } = statSync(from)
    utimesSync(temp, atime, mtime)
  }
  renameSync(temp, to)
}

const removed = (): string => join(root(), 'removed')

/**
 * Gelöschtes liegt noch 30 Tage bereit, falls es ein Versehen war. Der Tag steht im Ordnernamen: Die Zeit an der Datei zu ändern,
 * träfe über den harten Link auch die Packs in allen Instanzen, und das Gelöschte käme als neu zurück.
 */
function remove(path: string): void {
  const target = join(removed(), new Date().toISOString().slice(0, 10), path.replace('/', '-'))
  mkdirSync(join(target, '..'), { recursive: true })
  rmSync(target, { force: true })
  renameSync(join(root(), path), target)
}

function tidy(): void {
  if (!existsSync(removed())) return
  for (const f of readdirSync(removed())) {
    const day = Date.parse(f)
    if ((Number.isNaN(day) ? statSync(join(removed(), f)).mtimeMs : day) < Date.now() - KEEP_REMOVED_MS) rmSync(join(removed(), f), { recursive: true, force: true })
  }
}

/** Übernimmt neue, ersetzte und gelöschte Packs aus einer Instanz. known = der Stand beim letzten Abgleich */
export function harvestPacks(dir: string, known: Packs = {}): void {
  const now = list(dir)
  const shared = list(root())
  for (const [path, m] of Object.entries(now)) {
    const theirs = shared[path]
    // Woanders gelöscht und hier unverändert: verschwindet gleich auch hier.
    if (!theirs && known[path] === m) continue
    if (!theirs || (theirs !== m && changedAt(m) > changedAt(theirs))) place(join(dir, path), join(root(), path))
  }
  for (const path of Object.keys(known)) {
    // Fehlt der ganze Ordner oder ist das Pack nur abgeschaltet, hat es niemand gelöscht.
    const [folder] = path.split('/') as [string]
    if (now[path] || !shared[path] || existsSync(join(dir, `${path}.disabled`)) || !existsSync(join(dir, folder))) continue
    remove(path)
  }
  tidy()
}

/** Legt alle gemeinsamen Packs in die Instanz und gibt den neuen Stand zurück. */
export function applyPacks(dir: string, known: Packs = {}): Packs {
  const now = list(dir)
  const shared = list(root())
  for (const [path, m] of Object.entries(shared)) {
    if (now[path] !== m && !existsSync(join(dir, `${path}.disabled`))) place(join(root(), path), join(dir, path))
  }
  for (const [path, m] of Object.entries(known)) if (!shared[path] && now[path] === m) rmSync(join(dir, path), { force: true })
  return shared
}
