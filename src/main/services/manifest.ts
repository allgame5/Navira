import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { LOADERS, type Loader, type McVersion } from '../../shared/types.ts'
import { paths } from '../core/paths.ts'
import { fetchText, sha1Of } from '../core/http.ts'
import { supportedVersions, type ModLoader } from './loaders.ts'
import { mavenPath, type VersionJson } from './version.ts'
import { t } from '../../shared/i18n.ts'

const MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'

interface Manifest {
  latest: { release: string; snapshot: string }
  versions: { id: string; type: McVersion['type']; url: string; sha1: string; releaseTime: string }[]
}

const memory = new Map<string, unknown>()

/** Lädt JSON aus dem Netz und fällt ohne Verbindung auf die letzte gespeicherte Kopie zurück. */
export async function cachedJson<T>(url: string, file: string, refresh = false): Promise<T> {
  if (!refresh && memory.has(file)) return memory.get(file) as T
  const path = join(paths.root, 'cache', file)
  let value: T
  try {
    const text = await fetchText(url)
    value = JSON.parse(text) as T
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, text)
  } catch (e) {
    const cached = await readFile(path, 'utf8').catch(() => null)
    if (!cached) throw e
    value = JSON.parse(cached) as T
  }
  memory.set(file, value)
  return value
}

const getManifest = (refresh = false): Promise<Manifest> => cachedJson(MANIFEST_URL, 'manifest.json', refresh)

export const latestRelease = async (): Promise<string> => (await getManifest()).latest.release

export const clientJarPath = (id: string): string => join(paths.versions, id, `${id}.jar`)

export async function listVersions(refresh = false): Promise<McVersion[]> {
  const [manifest, supported] = await Promise.all([getManifest(refresh), supportedVersions(refresh)])
  const has = (l: Loader, id: string): boolean => l === 'vanilla' || supported[l as ModLoader].has(id)
  return manifest.versions.map(({ id, type, releaseTime }) => ({
    id,
    type,
    releaseTime,
    installed: existsSync(clientJarPath(id)),
    loaders: LOADERS.filter((l) => has(l, id))
  }))
}

export async function getVersionJson(id: string, signal?: AbortSignal): Promise<VersionJson> {
  const entry = (await getManifest()).versions.find((v) => v.id === id)
  if (!entry) throw new Error(t('Minecraft-Version {0} gibt es im Mojang-Manifest nicht.', id))
  const path = join(paths.versions, entry.id, `${entry.id}.json`)
  const local = await readFile(path, 'utf8').catch(() => null)
  if (local && sha1Of(local) === entry.sha1) return JSON.parse(local) as VersionJson
  const text = await fetchText(entry.url, signal)
  if (sha1Of(text) !== entry.sha1) throw new Error(t('Prüfsumme der Versionsdatei {0} stimmt nicht.', id))
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, text)
  return JSON.parse(text) as VersionJson
}

export { mavenPath }
