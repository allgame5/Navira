import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { t } from '../../shared/i18n.ts'
import { LOADER_NAMES, type Loader, type LoaderVersion } from '../../shared/types.ts'
import { paths } from '../core/paths.ts'
import { fetchJson, fetchText } from '../core/http.ts'
import { cachedJson, mavenPath } from './manifest.ts'
import type { VersionJson } from './version.ts'

const META = { fabric: 'https://meta.fabricmc.net/v2', quilt: 'https://meta.quiltmc.org/v3' }
const FORGE_FILES = 'https://files.minecraftforge.net/net/minecraftforge/forge'
const NEOFORGE_API = 'https://maven.neoforged.net/api/maven/versions/releases/net/neoforged'

export type ModLoader = Exclude<Loader, 'vanilla'>
type MetaLoader = keyof typeof META
export const isMetaLoader = (l: Loader): l is MetaLoader => l === 'fabric' || l === 'quilt'

/** Vergleicht Versionsnummern Teil für Teil als Zahlen; „-beta“ und Ähnliches steht vor der fertigen Version. */
export function compareLoose(a: string, b: string): number {
  const parts = (v: string): number[] => (v.split('-')[0]!.match(/\d+/g) ?? []).map(Number)
  const [x, y] = [parts(a), parts(b)]
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const diff = (x[i] ?? 0) - (y[i] ?? 0)
    if (diff) return diff
  }
  if (a.includes('-') !== b.includes('-')) return a.includes('-') ? -1 : 1
  return a.localeCompare(b, 'en', { numeric: true })
}

/** NeoForge nennt Minecraft nur indirekt: 21.1.95 gehört zu 1.21.1, 26.1.2.5 zu 26.1.2. */
export function neoforgeMinecraft(version: string): string | null {
  const old = /^(1\.20\.1)-/.exec(version)
  if (old) return old[1]!
  if (version.includes('+')) return null
  const [a = 0, b = 0, c = 0] = version.split(/[.-]/).map(Number)
  if (a >= 26) return `${a}.${b}${c ? `.${c}` : ''}`
  return a >= 20 ? `1.${a}${b ? `.${b}` : ''}` : null
}

/** Vor 1.6 hat Forge keinen nutzbaren Installer und lädt Dateien von Servern, die es nicht mehr gibt. */
const forgeSupported = (mc: string): boolean => /^\d+(\.\d+)+$/.test(mc) && compareLoose(mc, '1.6.1') >= 0

async function forgeIndex(refresh = false): Promise<Map<string, string[]>> {
  const all = await cachedJson<Record<string, string[]>>(`${FORGE_FILES}/maven-metadata.json`, 'forge.json', refresh)
  return new Map(Object.entries(all).filter(([mc]) => forgeSupported(mc)))
}

async function neoforgeIndex(refresh = false): Promise<Map<string, string[]>> {
  const [current, first] = await Promise.all([
    cachedJson<{ versions: string[] }>(`${NEOFORGE_API}/neoforge`, 'neoforge.json', refresh),
    cachedJson<{ versions: string[] }>(`${NEOFORGE_API}/forge`, 'neoforge-1.20.1.json', refresh)
  ])
  const index = new Map<string, string[]>()
  for (const version of [...first.versions, ...current.versions]) {
    const mc = neoforgeMinecraft(version)
    if (mc) index.set(mc, [...(index.get(mc) ?? []), version])
  }
  return index
}

/** Welche Minecraft-Versionen ein Loader unterstützt. Ist sein Server nicht erreichbar, bleibt die Liste leer. */
export async function supportedVersions(refresh = false): Promise<Record<ModLoader, Set<string>>> {
  const meta = (l: MetaLoader): Promise<Set<string>> =>
    cachedJson<{ version: string }[]>(`${META[l]}/versions/game`, `${l}-game.json`, refresh).then((v) => new Set(v.map((x) => x.version)))
  const none = (): Set<string> => new Set()
  const [fabric, quilt, forge, neoforge] = await Promise.all([
    meta('fabric').catch(none),
    meta('quilt').catch(none),
    forgeIndex(refresh).then((m) => new Set(m.keys())).catch(none),
    neoforgeIndex(refresh).then((m) => new Set(m.keys())).catch(none)
  ])
  return { fabric, quilt, forge, neoforge }
}

/** Alle Versionen eines Loaders für eine Minecraft-Version, die neueste zuerst. */
export async function listLoaderVersions(loader: Loader, mc: string): Promise<LoaderVersion[]> {
  if (loader === 'vanilla') return []
  if (isMetaLoader(loader)) {
    const list = await cachedJson<{ loader: { version: string; stable?: boolean } }[]>(
      `${META[loader]}/versions/loader/${encodeURIComponent(mc)}`,
      `${loader}-loader-${mc.replace(/[^\w.-]/g, '_')}.json`
    )
    const versions = list.map(({ loader: l }) => ({ version: l.version, stable: l.stable ?? !l.version.includes('-') }))
    return loader === 'quilt' ? versions.sort((a, b) => compareLoose(b.version, a.version)) : versions
  }
  if (loader === 'neoforge') {
    const versions = (await neoforgeIndex()).get(mc) ?? []
    return versions.map((version) => ({ version, stable: !/beta|alpha/.test(version) })).sort((a, b) => compareLoose(b.version, a.version))
  }
  const [index, promos] = await Promise.all([
    forgeIndex(),
    cachedJson<{ promos: Record<string, string> }>(`${FORGE_FILES}/promotions_slim.json`, 'forge-promos.json').catch(() => ({ promos: {} as Record<string, string> }))
  ])
  const recommended = promos.promos[`${mc}-recommended`]
  const versions = [...(index.get(mc) ?? [])].reverse()
  return versions.map((version) => ({ version, stable: !!recommended && version.split('-')[1] === recommended }))
}

/** Findet die gewünschte oder die beste Version. Modpacks nennen Forge ohne Minecraft-Version davor. */
export async function pickLoaderVersion(loader: ModLoader, mc: string, wanted: string | null): Promise<string> {
  const list = await listLoaderVersions(loader, mc)
  const match = wanted
    ? list.find((l) => l.version === wanted || l.version === `${mc}-${wanted}` || l.version.startsWith(`${mc}-${wanted}-`))
    : (list.find((l) => l.stable) ?? list[0])
  if (match) return match.version
  throw new Error(
    wanted
      ? t('{0} {1} gibt es für Minecraft {2} nicht.', LOADER_NAMES[loader], wanted, mc)
      : t('{0} gibt es für Minecraft {1} nicht.', LOADER_NAMES[loader], mc)
  )
}

/** Fabric und Quilt: Die fertige Versionsdatei kommt direkt vom Loader-Server. */
export async function getMetaJson(loader: MetaLoader, mc: string, version: string, signal?: AbortSignal): Promise<VersionJson> {
  const id = `${loader}-loader-${version}-${mc}`
  const path = join(paths.versions, id, `${id}.json`)
  if (existsSync(path)) return JSON.parse(await readFile(path, 'utf8')) as VersionJson

  const json = await fetchJson<VersionJson>(
    `${META[loader]}/versions/loader/${encodeURIComponent(mc)}/${encodeURIComponent(version)}/profile/json`, signal
  )
  // Einzelne Einträge kommen ohne Hash; dann liefert das Maven des Loaders die .sha1-Datei dazu.
  await Promise.all(
    json.libraries.map(async (lib) => {
      if (lib.sha1 || !lib.url) return
      lib.sha1 = (await fetchText(`${lib.url}${mavenPath(lib.name)}.sha1`, signal)).trim().slice(0, 40)
    })
  )
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, JSON.stringify(json))
  return json
}
