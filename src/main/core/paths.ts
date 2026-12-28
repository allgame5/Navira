import { t } from '../../shared/i18n.ts'
import { mkdirSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'

let root = ''

export function initPaths(dataDir: string): void {
  root = resolve(dataDir)
  for (const dir of [paths.config, paths.versions, paths.libraries, paths.assets, paths.instances, paths.images]) {
    mkdirSync(dir, { recursive: true })
  }
}

export const paths = {
  get root() { return root },
  get config() { return join(root, 'config') },
  get versions() { return join(root, 'minecraft', 'versions') },
  get libraries() { return join(root, 'minecraft', 'libraries') },
  get assets() { return join(root, 'minecraft', 'assets') },
  get natives() { return join(root, 'minecraft', 'natives') },
  get runtimes() { return join(root, 'minecraft', 'runtimes') },
  get instances() { return join(root, 'instances') },
  get images() { return join(root, 'images') }
}

/** Verbindet Pfade und stellt sicher, dass das Ergebnis im Basisordner bleibt (Schutz vor "../"). */
export function safeJoin(base: string, relative: string): string {
  const target = resolve(base, relative)
  if (!target.startsWith(resolve(base) + sep)) throw new Error(t('Ungültiger Pfad: {0}', relative))
  return target
}
