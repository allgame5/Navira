import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { FabricLoader, McVersion } from '../../shared/types.ts'
import { paths } from '../core/paths.ts'
import { fetchJson, fetchText, sha1Of } from '../core/http.ts'
import type { Library, VersionJson } from './version.ts'

const MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'
const FABRIC_META = 'https://meta.fabricmc.net/v2'

interface Manifest {
  latest: { release: string; snapshot: string }
  versions: { id: string; type: McVersion['type']; url: string; sha1: string; releaseTime: string }[]
}

const memory = new Map<string, unknown>()

/** Lädt JSON aus dem Netz und fällt ohne Verbindung auf die letzte gespeicherte Kopie zurück. */
async function cachedJson<T>(url: string, file: string, refresh = false): Promise<T> {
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
  const [manifest, fabric] = await Promise.all([
    getManifest(refresh),
    cachedJson<{ version: string }[]>(`${FABRIC_META}/versions/game`, 'fabric-game.json', refresh).catch(() => [])
  ])
  const supported = new Set(fabric.map((f) => f.version))
  return manifest.versions.map(({ id, type, releaseTime }) => ({
    id,
    type,
    releaseTime,
    installed: existsSync(clientJarPath(id)),
    fabric: supported.has(id)
  }))
}

export async function getVersionJson(id: string, signal?: AbortSignal): Promise<VersionJson> {
  const entry = (await getManifest()).versions.find((v) => v.id === id)
  if (!entry) throw new Error(`Minecraft-Version ${id} gibt es im Mojang-Manifest nicht.`)
  const path = join(paths.versions, entry.id, `${entry.id}.json`)
  const local = await readFile(path, 'utf8').catch(() => null)
  if (local && sha1Of(local) === entry.sha1) return JSON.parse(local) as VersionJson
  const text = await fetchText(entry.url, signal)
  if (sha1Of(text) !== entry.sha1) throw new Error(`Prüfsumme der Versionsdatei ${id} stimmt nicht.`)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, text)
  return JSON.parse(text) as VersionJson
}

export async function listFabricLoaders(mcVersion: string): Promise<FabricLoader[]> {
  const list = await cachedJson<{ loader: FabricLoader }[]>(
    `${FABRIC_META}/versions/loader/${encodeURIComponent(mcVersion)}`,
    `fabric-loader-${mcVersion.replace(/[^\w.-]/g, '_')}.json`
  )
  return list.map(({ loader }) => ({ version: loader.version, stable: loader.stable }))
}

/** Installiert das Fabric-Profil als eigene Version, die von der Vanilla-Version erbt. */
export async function getFabricJson(mcVersion: string, wanted: string | null, signal?: AbortSignal): Promise<VersionJson> {
  const loaders = await listFabricLoaders(mcVersion)
  const loader = wanted ?? (loaders.find((l) => l.stable) ?? loaders[0])?.version
  if (!loader || !loaders.some((l) => l.version === loader)) {
    throw new Error(`Für Minecraft ${mcVersion} gibt es ${wanted ? `Fabric ${wanted}` : 'kein Fabric'}${wanted ? ' nicht' : ''}.`)
  }
  const id = `fabric-loader-${loader}-${mcVersion}`
  const path = join(paths.versions, id, `${id}.json`)
  const local = await readFile(path, 'utf8').catch(() => null)
  if (local) return JSON.parse(local) as VersionJson

  const json = await fetchJson<VersionJson>(
    `${FABRIC_META}/versions/loader/${encodeURIComponent(mcVersion)}/${encodeURIComponent(loader)}/profile/json`,
    signal
  )
  // Einzelne Einträge kommen ohne Hash; dann liefert das Fabric-Maven die .sha1-Datei dazu.
  await Promise.all(
    json.libraries.map(async (lib: Library) => {
      if (lib.sha1 || !lib.url) return
      lib.sha1 = (await fetchText(`${lib.url}${mavenPath(lib.name)}.sha1`, signal)).trim().slice(0, 40)
    })
  )
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, JSON.stringify(json))
  return json
}

/** "gruppe:artefakt:version[:classifier][@ext]" → Maven-Pfad */
export function mavenPath(name: string): string {
  const [coords = '', ext = 'jar'] = name.split('@')
  const [group = '', artifact = '', version = '', classifier] = coords.split(':')
  const file = `${artifact}-${version}${classifier ? `-${classifier}` : ''}.${ext}`
  return `${group.replaceAll('.', '/')}/${artifact}/${version}/${file}`
}
