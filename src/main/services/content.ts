import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { t } from '../../shared/i18n.ts'
import { LOADER_NAMES, type ContentHit, type ContentType, type InstalledContent, type InstanceContent, type Profile } from '../../shared/types.ts'
import { downloadAll, fetchJson, type DownloadTask } from '../core/http.ts'
import { safeJoin } from '../core/paths.ts'
import { gameDirOf } from './profiles.ts'

export const MODRINTH = 'https://api.modrinth.com/v2'
const PAGE_SIZE = 20

export interface ContentVersion {
  id: string
  project_id: string
  name: string
  version_number: string
  version_type: 'release' | 'beta' | 'alpha'
  files: { url: string; filename: string; primary: boolean; size: number; hashes: { sha1: string } }[]
  dependencies: { project_id: string | null; version_id: string | null; dependency_type: string }[]
}

/** Dateiname → Herkunft. Alles außer Mods trägt den Ordner im Namen, etwa „shaderpacks/x.zip“. */
export type ContentIndex = Record<string, { projectId: string; title: string }>

const indexPath = (p: Profile): string => join(gameDirOf(p), '.navira-mods.json')

export async function readIndex(p: Profile): Promise<ContentIndex> {
  // Weitere Namen: Index aus der Zeit vor der Umbenennung des Launchers.
  for (const file of [indexPath(p), ...['.nivra-mods.json', '.basalt-mods.json'].map((f) => join(gameDirOf(p), f))]) {
    try {
      return JSON.parse(await readFile(file, 'utf8')) as ContentIndex
    } catch {
      continue
    }
  }
  return {}
}

export const writeIndex = (p: Profile, index: ContentIndex): Promise<void> => writeFile(indexPath(p), JSON.stringify(index, null, 2))

/** Ordner innerhalb der Instanz */
function folderOf(type: InstanceContent, p: Profile, world?: string): string {
  if (type === 'mod') return 'mods'
  if (type === 'resourcepack') {
    // Vor 1.6 hießen Resource Packs noch Texture Packs.
    return /^1\.[0-5](\.|$)/.test(p.mcVersion) ? 'texturepacks' : 'resourcepacks'
  }
  if (type === 'shader') return 'shaderpacks'
  if (!world) throw new Error(t('Wähle zuerst eine Welt für das Datapack.'))
  safeJoin(join(gameDirOf(p), 'saves'), world)
  return `saves/${world}/datapacks`
}

const indexKey = (type: InstanceContent, folder: string, file: string): string => (type === 'mod' ? file : `${folder}/${file}`)
const PATTERN: Record<InstanceContent, RegExp> = {
  mod: /\.jar(\.disabled)?$/, resourcepack: /\.zip(\.disabled)?$/, shader: /\.zip(\.disabled)?$/, datapack: /\.zip(\.disabled)?$/
}

/** Quilt startet auch Fabric-Mods; NeoForge für 1.20.1 ist noch mit Forge-Mods kompatibel. */
export function modLoaders(p: Pick<Profile, 'loader' | 'mcVersion'>): string[] {
  if (p.loader === 'vanilla') throw new Error(t('Mods brauchen einen Loader. Wähle in der Instanz Fabric, Forge, NeoForge oder Quilt.'))
  if (p.loader === 'quilt') return ['quilt', 'fabric']
  if (p.loader === 'neoforge' && p.mcVersion === '1.20.1') return ['neoforge', 'forge']
  return [p.loader]
}

export async function searchContent(type: ContentType, query: string, p: Profile | null, offset: number): Promise<{ hits: ContentHit[]; total: number }> {
  const facets = [[`project_type:${type}`]]
  if (p && type !== 'modpack') {
    facets.push([`versions:${p.mcVersion}`])
    if (type === 'mod') facets.push(modLoaders(p).map((l) => `categories:${l}`))
  }
  if (type === 'mod') facets.push(['client_side:required', 'client_side:optional'])
  const params = new URLSearchParams({
    query, offset: String(offset), limit: String(PAGE_SIZE), index: query ? 'relevance' : 'downloads', facets: JSON.stringify(facets)
  })
  const res = await fetchJson<{
    total_hits: number
    hits: { project_id: string; title: string; description: string; author: string; downloads: number; icon_url: string | null }[]
  }>(`${MODRINTH}/search?${params}`)
  return {
    total: res.total_hits,
    hits: res.hits.map((h) => ({
      id: h.project_id, title: h.title, description: h.description, author: h.author, downloads: h.downloads, iconUrl: h.icon_url || null
    }))
  }
}

async function bestVersion(type: InstanceContent, projectId: string, p: Profile): Promise<ContentVersion> {
  const params = new URLSearchParams({ game_versions: JSON.stringify([p.mcVersion]) })
  if (type === 'mod') params.set('loaders', JSON.stringify(modLoaders(p)))
  if (type === 'datapack') params.set('loaders', '["datapack"]')
  const list = await fetchJson<ContentVersion[]>(`${MODRINTH}/project/${encodeURIComponent(projectId)}/version?${params}`)
  const best = list.find((v) => v.version_type === 'release') ?? list[0]
  if (best) return best
  throw new Error(
    type === 'mod'
      ? t('Für {0} mit {1} gibt es davon keine passende Datei.', p.mcVersion, LOADER_NAMES[p.loader])
      : t('Für {0} gibt es davon keine passende Datei.', p.mcVersion)
  )
}

export async function projectTitles(ids: string[]): Promise<Map<string, string>> {
  const titles = new Map<string, string>()
  for (let i = 0; i < ids.length; i += 100) {
    const params = new URLSearchParams({ ids: JSON.stringify(ids.slice(i, i + 100)) })
    for (const x of await fetchJson<{ id: string; title: string }[]>(`${MODRINTH}/projects?${params}`)) titles.set(x.id, x.title)
  }
  return titles
}

export function primaryFile(version: ContentVersion): ContentVersion['files'][number] {
  const file = version.files.find((f) => f.primary) ?? version.files[0]
  if (!file || new URL(file.url).host !== 'cdn.modrinth.com') throw new Error(t('Keine ladbare Datei für {0}.', version.name))
  return file
}

/** Installiert einen Inhalt, bei Mods samt Pflicht-Abhängigkeiten. Gibt die Namen der neu installierten Projekte zurück. */
export async function installContent(type: InstanceContent, projectId: string, p: Profile, world?: string): Promise<string[]> {
  const folder = folderOf(type, p, world)
  const index = await readIndex(p)
  const present = new Set((await listContent(type, p, world)).flatMap((m) => m.projectId ?? []))
  const picked = new Map<string, ContentVersion>()
  const queue = [projectId]
  while (queue.length) {
    const id = queue.shift()!
    if (picked.has(id) || (present.has(id) && id !== projectId)) continue
    const version = await bestVersion(type, id, p)
    picked.set(version.project_id, version)
    if (type !== 'mod') continue
    for (const dep of version.dependencies) {
      if (dep.dependency_type !== 'required') continue
      const depId =
        dep.project_id ??
        (dep.version_id ? (await fetchJson<ContentVersion>(`${MODRINTH}/version/${encodeURIComponent(dep.version_id)}`)).project_id : null)
      if (depId) queue.push(depId)
    }
  }

  const dir = join(gameDirOf(p), folder)
  await mkdir(dir, { recursive: true })
  const titles = await projectTitles([...picked.keys()])
  const tasks = [...picked].map(([id, version]): DownloadTask => {
    const file = primaryFile(version)
    const name = basename(file.filename)
    if (!PATTERN[type].test(name)) throw new Error(t('Unerwartete Datei: {0}', name))
    index[indexKey(type, folder, name)] = { projectId: id, title: titles.get(id) ?? version.name }
    return { url: file.url, sha1: file.hashes.sha1, size: file.size, path: join(dir, name) }
  })
  await downloadAll(tasks)
  await writeIndex(p, index)
  return [...picked.keys()].map((id) => titles.get(id) ?? id)
}

export async function listContent(type: InstanceContent, p: Profile, world?: string): Promise<InstalledContent[]> {
  if (type === 'datapack' && !world) return []
  const folder = folderOf(type, p, world)
  const dir = join(gameDirOf(p), folder)
  const index = await readIndex(p)
  const files = (await readdir(dir).catch(() => [])).filter((f) => PATTERN[type].test(f))
  return Promise.all(
    files.map(async (file) => {
      const plain = file.replace(/\.disabled$/, '')
      const known = index[indexKey(type, folder, plain)]
      return {
        file,
        title: known?.title ?? plain.replace(/\.(jar|zip)$/, ''),
        projectId: known?.projectId ?? null,
        enabled: file === plain,
        size: (await stat(join(dir, file))).size
      }
    })
  )
}

export function contentFile(type: InstanceContent, p: Profile, file: string, world?: string): string {
  const path = join(gameDirOf(p), folderOf(type, p, world), basename(file))
  if (!PATTERN[type].test(path) || !existsSync(path)) throw new Error(t('Diese Datei gibt es nicht mehr.'))
  return path
}

export async function toggleContent(type: InstanceContent, p: Profile, file: string, world?: string): Promise<void> {
  const path = contentFile(type, p, file, world)
  await rename(path, path.endsWith('.disabled') ? path.slice(0, -'.disabled'.length) : `${path}.disabled`)
}

export async function listWorlds(p: Profile): Promise<string[]> {
  const saves = join(gameDirOf(p), 'saves')
  return (await readdir(saves).catch(() => [])).filter((name) => existsSync(join(saves, name, 'level.dat')))
}
