import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { t } from '../../shared/i18n.ts'
import {
  LOADER_NAMES, type ContentHit, type ContentType, type InstalledContent, type InstallPlan, type InstanceContent, type Profile,
  type SearchFilter, type UpdatePick, type VersionType
} from '../../shared/types.ts'
import { downloadAll, fetchJson, type DownloadProgress, type DownloadTask } from '../core/http.ts'
import { safeJoin } from '../core/paths.ts'
import { gameDirOf } from './profiles.ts'

export const MODRINTH = 'https://api.modrinth.com/v2'
const PAGE_SIZE = 20

export interface ContentVersion {
  id: string
  project_id: string
  name: string
  version_number: string
  version_type: VersionType
  date_published: string
  changelog: string | null
  game_versions: string[]
  files: { url: string; filename: string; primary: boolean; size: number; hashes: { sha1: string } }[]
  dependencies: { project_id: string | null; version_id: string | null; dependency_type: string }[]
}

/** Dateiname → Herkunft. Alles außer Mods trägt den Ordner im Namen, etwa „shaderpacks/x.zip“. */
export type ContentIndex = Record<string, { projectId: string; title: string; hold?: boolean }>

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
export function folderOf(type: InstanceContent, p: Profile, world?: string): string {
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

export const indexKey = (type: InstanceContent, folder: string, file: string): string => (type === 'mod' ? file : `${folder}/${file}`)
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

export async function searchContent(type: ContentType, query: string, p: Profile | null, offset: number, filter: SearchFilter): Promise<{ hits: ContentHit[]; total: number }> {
  const facets = [[`project_type:${type}`]]
  if (p && type !== 'modpack') {
    facets.push([`versions:${p.mcVersion}`])
    if (type === 'mod') facets.push(modLoaders(p).map((l) => `categories:${l}`))
  }
  if (type === 'modpack') {
    if (filter.mcVersion) facets.push([`versions:${filter.mcVersion}`])
    if (filter.loader) facets.push([`categories:${filter.loader}`])
  }
  for (const category of filter.categories) facets.push([`categories:${category}`])
  if (type === 'mod') facets.push(['client_side:required', 'client_side:optional'])
  const params = new URLSearchParams({
    query, offset: String(offset), limit: String(PAGE_SIZE), index: filter.sort, facets: JSON.stringify(facets)
  })
  const res = await fetchJson<{
    total_hits: number
    hits: { project_id: string; title: string; description: string; author: string; downloads: number; icon_url: string | null; display_categories?: string[]; date_modified: string }[]
  }>(`${MODRINTH}/search?${params}`)
  return {
    total: res.total_hits,
    hits: res.hits.map((h) => ({
      id: h.project_id, title: h.title, description: h.description, author: h.author, downloads: h.downloads, iconUrl: h.icon_url || null,
      categories: h.display_categories ?? [], updated: h.date_modified
    }))
  }
}

/** Alle Versionen eines Projekts, die in der Instanz laufen, neueste zuerst */
export function matchingVersions(type: InstanceContent, projectId: string, p: Profile): Promise<ContentVersion[]> {
  const params = new URLSearchParams({ game_versions: JSON.stringify([p.mcVersion]) })
  if (type === 'mod') params.set('loaders', JSON.stringify(modLoaders(p)))
  if (type === 'datapack') params.set('loaders', '["datapack"]')
  return fetchJson<ContentVersion[]>(`${MODRINTH}/project/${encodeURIComponent(projectId)}/version?${params}`)
}

async function pickVersion(type: InstanceContent, projectId: string, p: Profile, versionId?: string): Promise<ContentVersion> {
  const list = await matchingVersions(type, projectId, p)
  const best = versionId ? list.find((v) => v.id === versionId) : (list.find((v) => v.version_type === 'release') ?? list[0])
  if (best) return best
  throw new Error(
    type === 'mod'
      ? t('Für {0} mit {1} gibt es davon keine passende Datei.', p.mcVersion, LOADER_NAMES[p.loader])
      : t('Für {0} gibt es davon keine passende Datei.', p.mcVersion)
  )
}

export interface ProjectSummary {
  id: string
  title: string
  description: string
  icon_url: string | null
  categories: string[]
}

export async function projectSummaries(ids: string[]): Promise<Map<string, ProjectSummary>> {
  const found = new Map<string, ProjectSummary>()
  for (let i = 0; i < ids.length; i += 100) {
    const params = new URLSearchParams({ ids: JSON.stringify(ids.slice(i, i + 100)) })
    for (const x of await fetchJson<ProjectSummary[]>(`${MODRINTH}/projects?${params}`)) found.set(x.id, x)
  }
  return found
}

export const projectTitles = async (ids: string[]): Promise<Map<string, string>> =>
  new Map([...(await projectSummaries(ids))].map(([id, x]) => [id, x.title]))

export function primaryFile(version: ContentVersion): ContentVersion['files'][number] {
  const file = version.files.find((f) => f.primary) ?? version.files[0]
  if (!file || new URL(file.url).host !== 'cdn.modrinth.com') throw new Error(t('Keine ladbare Datei für {0}.', version.name))
  return file
}

/** Ergänzt die gewählten Versionen um alle Pflicht-Mods, die noch fehlen. */
async function withDependencies(type: InstanceContent, p: Profile, chosen: ContentVersion[], present: Set<string>): Promise<Map<string, ContentVersion>> {
  const picked = new Map(chosen.map((v) => [v.project_id, v]))
  if (type !== 'mod') return picked
  const queue = [...chosen]
  while (queue.length) {
    for (const dep of queue.shift()!.dependencies) {
      if (dep.dependency_type !== 'required') continue
      const id =
        dep.project_id ??
        (dep.version_id ? (await fetchJson<ContentVersion>(`${MODRINTH}/version/${encodeURIComponent(dep.version_id)}`)).project_id : null)
      if (!id || picked.has(id) || present.has(id)) continue
      const version = await pickVersion(type, id, p)
      picked.set(version.project_id, version)
      queue.push(version)
    }
  }
  return picked
}

const presentIds = (list: InstalledContent[]): Set<string> => new Set(list.flatMap((m) => m.projectId ?? []))

/** Zeigt vor der Installation, was geladen wird. */
export async function planInstall(type: InstanceContent, projectId: string, p: Profile, versionId?: string, world?: string): Promise<InstallPlan> {
  const installed = await listContent(type, p, world)
  const main = await pickVersion(type, projectId, p, versionId)
  const picked = await withDependencies(type, p, [main], presentIds(installed))
  const projects = await projectSummaries([...picked.keys()])
  const bad = new Set([...picked.values()].flatMap((v) => v.dependencies.flatMap((d) => (d.dependency_type === 'incompatible' && d.project_id ? [d.project_id] : []))))
  return {
    items: [...picked].map(([id, v]) => ({
      projectId: id, title: projects.get(id)?.title ?? v.name, iconUrl: projects.get(id)?.icon_url || null, version: v.version_number, size: primaryFile(v).size
    })),
    conflicts: installed.filter((m) => m.enabled && m.projectId && bad.has(m.projectId)).map((m) => m.title)
  }
}

type Discard = (path: string) => Promise<void>
const erase: Discard = (path) => rm(path, { force: true })

interface ApplyOptions {
  signal?: AbortSignal
  onProgress?: (p: DownloadProgress) => void
  /** Wohin ersetzte Dateien kommen, im Launcher in den Papierkorb */
  discard?: Discard
}

/** Lädt Versionen in die Instanz. Was sie ersetzen, verschwindet erst, wenn alles Neue da ist. Abgeschaltetes bleibt abgeschaltet. */
async function applyVersions(
  type: InstanceContent, p: Profile, world: string | undefined, picked: Map<string, ContentVersion>, replaced: Map<string, string>,
  { signal, onProgress, discard = erase }: ApplyOptions
): Promise<string[]> {
  const folder = folderOf(type, p, world)
  const dir = join(gameDirOf(p), folder)
  await mkdir(dir, { recursive: true })
  const titles = await projectTitles([...picked.keys()])
  const files = [...picked].map(([id, version]) => {
    const file = primaryFile(version)
    const name = basename(file.filename)
    if (!PATTERN[type].test(name)) throw new Error(t('Unerwartete Datei: {0}', name))
    const old = replaced.get(id)
    const target = old?.endsWith('.disabled') ? `${name}.disabled` : name
    return { id, name, old, target, title: titles.get(id) ?? version.name, task: { url: file.url, sha1: file.hashes.sha1, size: file.size, path: join(dir, target) } satisfies DownloadTask }
  })
  await downloadAll(files.map((f) => f.task), { signal, onProgress })
  // Erst hier lesen: Während des Downloads kann sich die Liste geändert haben.
  const index = await readIndex(p)
  const fresh = new Set(files.map((f) => f.target))
  for (const { id, name, old, title } of files) {
    const before = old && indexKey(type, folder, plainName(old))
    const hold = before ? index[before]?.hold : undefined
    if (old && !fresh.has(old)) await discard(join(dir, old))
    if (before) delete index[before]
    index[indexKey(type, folder, name)] = { projectId: id, title, ...(hold && { hold }) }
  }
  await writeIndex(p, index)
  return files.map((f) => f.title)
}

/** Installiert einen Inhalt, bei Mods samt Pflicht-Abhängigkeiten. Gibt die Namen der neu installierten Projekte zurück. */
export async function installContent(
  type: InstanceContent, projectId: string, p: Profile, world?: string, versionId?: string, options: ApplyOptions = {}
): Promise<string[]> {
  const installed = await listContent(type, p, world)
  const main = await pickVersion(type, projectId, p, versionId)
  const picked = await withDependencies(type, p, [main], presentIds(installed))
  const old = installed.find((m) => m.projectId === main.project_id)
  return applyVersions(type, p, world, picked, new Map(old ? [[main.project_id, old.file]] : []), options)
}

/** Bringt die ausgewählten Dateien auf die jeweils genannte Version. */
export async function updateContent(type: InstanceContent, p: Profile, picks: UpdatePick[], world?: string, options: ApplyOptions = {}): Promise<string[]> {
  for (const pick of picks) contentFile(type, p, pick.file, world)
  const versions: ContentVersion[] = []
  for (let i = 0; i < picks.length; i += 100) {
    const params = new URLSearchParams({ ids: JSON.stringify(picks.slice(i, i + 100).map((x) => x.versionId)) })
    versions.push(...(await fetchJson<ContentVersion[]>(`${MODRINTH}/versions?${params}`)))
  }
  const replaced = new Map<string, string>()
  for (const pick of picks) {
    const version = versions.find((v) => v.id === pick.versionId)
    if (!version) throw new Error(t('Diese Version gibt es nicht mehr.'))
    replaced.set(version.project_id, pick.file)
  }
  const picked = await withDependencies(type, p, versions, presentIds(await listContent(type, p, world)))
  return applyVersions(type, p, world, picked, replaced, options)
}

export const plainName = (file: string): string => file.replace(/\.disabled$/, '')

export async function listContent(type: InstanceContent, p: Profile, world?: string): Promise<InstalledContent[]> {
  if (type === 'datapack' && !world) return []
  const folder = folderOf(type, p, world)
  const dir = join(gameDirOf(p), folder)
  const index = await readIndex(p)
  const files = (await readdir(dir).catch(() => [])).filter((f) => PATTERN[type].test(f))
  return Promise.all(
    files.map(async (file) => {
      const plain = plainName(file)
      const known = index[indexKey(type, folder, plain)]
      return {
        file,
        title: known?.title ?? plain.replace(/\.(jar|zip)$/, ''),
        projectId: known?.projectId ?? null,
        enabled: file === plain,
        size: (await stat(join(dir, file))).size,
        hold: known?.hold ?? false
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

/** Merkt sich, dass eine Datei nicht aktualisiert werden soll. */
export async function holdContent(type: InstanceContent, p: Profile, file: string, hold: boolean, world?: string): Promise<void> {
  contentFile(type, p, file, world)
  const index = await readIndex(p)
  const key = indexKey(type, folderOf(type, p, world), plainName(file))
  const entry = index[key]
  // Ohne Eintrag ist die Datei nicht auf Modrinth bekannt und hat ohnehin keine Updates.
  if (!entry) return
  index[key] = { projectId: entry.projectId, title: entry.title, ...(hold && { hold }) }
  await writeIndex(p, index)
}

export async function listWorlds(p: Profile): Promise<string[]> {
  const saves = join(gameDirOf(p), 'saves')
  return (await readdir(saves).catch(() => [])).filter((name) => existsSync(join(saves, name, 'level.dat')))
}
