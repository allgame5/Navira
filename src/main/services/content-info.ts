import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type {
  ContentInfo, ContentType, ContentUpdate, InstanceContent, Profile, ProjectDetails, ProjectVersion, VersionType
} from '../../shared/types.ts'
import { fetchJson, parallel, sha1File } from '../core/http.ts'
import { readFileInfo } from '../core/mod-file.ts'
import {
  folderOf, indexKey, listContent, matchingVersions, modLoaders, MODRINTH, plainName, projectSummaries, readIndex, writeIndex, type ContentVersion
} from './content.ts'
import { loadCatalog } from './navira/catalog.ts'
import { readState } from './navira/files.ts'
import { gameDirOf } from './profiles.ts'

const MAX_TEXT = 20_000
const MAX_CHANGES = 15
/** Ersatz für Fabric API unter Quilt und NeoForge */
const FABRIC_API = 'P7dR8mSH'
const FABRIC_API_ALTERNATIVES = ['qvIfYCYJ', 'Aqlf1Shp']

const toVersion = (v: ContentVersion): ProjectVersion => ({
  id: v.id, number: v.version_number, type: v.version_type, published: v.date_published, mcVersions: v.game_versions,
  size: (v.files.find((f) => f.primary) ?? v.files[0])?.size ?? 0, changelog: (v.changelog ?? '').slice(0, MAX_TEXT)
})

export async function getProject(type: ContentType, projectId: string, p: Profile | null): Promise<ProjectDetails> {
  const id = encodeURIComponent(projectId)
  const [x, members, versions] = await Promise.all([
    fetchJson<{
      id: string; slug: string; title: string; description: string; body: string; icon_url: string | null; source_url: string | null; issues_url: string | null
      categories: string[]; downloads: number; followers: number; published: string; updated: string
      license: { id: string; name: string } | null; gallery: { url: string; title: string | null; ordering: number }[]
    }>(`${MODRINTH}/project/${id}`),
    fetchJson<{ role: string; user: { username: string } }[]>(`${MODRINTH}/project/${id}/members`).catch(() => []),
    type !== 'modpack' && p && !(type === 'mod' && p.loader === 'vanilla')
      ? matchingVersions(type, projectId, p)
      : fetchJson<ContentVersion[]>(`${MODRINTH}/project/${id}/version`)
  ])
  const author = ['Owner', 'Project Lead'].map((role) => members.find((m) => m.role === role)).find(Boolean) ?? members[0]
  return {
    id: x.id, title: x.title, author: author?.user.username ?? '', description: x.description, body: x.body, iconUrl: x.icon_url || null,
    url: `https://modrinth.com/${type}/${x.slug}`, sourceUrl: x.source_url || null, issuesUrl: x.issues_url || null,
    categories: x.categories, downloads: x.downloads, follows: x.followers, published: x.published, updated: x.updated,
    license: x.license?.name || (x.license?.id ?? '').replace(/^LicenseRef-/, '').replaceAll('-', ' '),
    gallery: [...x.gallery].sort((a, b) => a.ordering - b.ordering).map((g) => ({ url: g.url, title: g.title ?? '' })),
    versions: versions.slice(0, 50).map(toVersion)
  }
}

interface Installed extends ContentInfo {
  sha1: string
  found: ContentVersion | null
}

/** Prüfsummen bleiben gültig, solange sich Größe und Änderungszeit nicht ändern. */
const hashes = new Map<string, { stamp: string; sha1: string }>()

async function hashOf(path: string): Promise<string> {
  const { size, mtimeMs } = await stat(path)
  const stamp = `${size}:${mtimeMs}`
  const known = hashes.get(path)
  if (known?.stamp === stamp) return known.sha1
  const sha1 = await sha1File(path)
  hashes.set(path, { stamp, sha1 })
  return sha1
}

/** Dateien, die der Katalog von Navira verwaltet. Nach einem Wechsel der Version gehören sie dem Nutzer. */
async function managedFiles(p: Profile): Promise<Set<string>> {
  if (!p.navira) return new Set()
  const entry = (await loadCatalog().catch(() => null))?.find((e) => e.id === p.navira!.id)
  if (entry && (entry.minecraft !== p.mcVersion || entry.loader !== p.loader)) return new Set()
  return new Set((await readState(gameDirOf(p))).files.map((f) => f.path))
}

async function inspect(type: InstanceContent, p: Profile, world?: string): Promise<Installed[]> {
  const list = await listContent(type, p, world)
  if (!list.length) return []
  const folder = folderOf(type, p, world)
  const dir = join(gameDirOf(p), folder)
  const managed = await managedFiles(p)
  const sums = new Map<string, string>()
  await parallel(list, 8, async (m) => void sums.set(m.file, await hashOf(join(dir, m.file))))

  const versions = await fetchJson<Record<string, ContentVersion>>(`${MODRINTH}/version_files`, undefined, { hashes: [...new Set(sums.values())], algorithm: 'sha1' })
  const needsOf = (v: ContentVersion): string[] => v.dependencies.flatMap((d) => (d.dependency_type === 'required' && d.project_id ? [d.project_id] : []))
  const ids = new Set(Object.values(versions).flatMap((v) => [v.project_id, ...needsOf(v)]))
  const projects = await projectSummaries([...ids])

  const present = new Set(list.flatMap((m) => versions[sums.get(m.file)!]?.project_id ?? m.projectId ?? []))
  if (FABRIC_API_ALTERNATIVES.some((id) => present.has(id))) present.add(FABRIC_API)

  const result = await Promise.all(list.map(async (m): Promise<Installed> => {
    const sha1 = sums.get(m.file)!
    const found = versions[sha1] ?? null
    const isManaged = managed.has(`${folder}/${plainName(m.file)}`)
    if (!found) {
      const own = readFileInfo(await readFile(join(dir, m.file)))
      // Bei Mods ohne Eintrag ist der Name aus der Datei besser als der Dateiname.
      const title = m.projectId ? m.title : own.title || m.title
      return { file: m.file, projectId: null, versionId: null, iconUrl: null, categories: [], needs: [], missing: [], ...own, title, managed: isManaged, sha1, found }
    }
    const project = projects.get(found.project_id)
    const needs = needsOf(found)
    return {
      file: m.file, projectId: found.project_id, title: project?.title ?? m.title, description: project?.description ?? '', iconUrl: project?.icon_url || null,
      version: found.version_number, versionId: found.id, categories: project?.categories ?? [], needs,
      missing: isManaged ? [] : needs.filter((id) => !present.has(id)).map((id) => ({ projectId: id, title: projects.get(id)?.title ?? id })),
      managed: isManaged, sha1, found
    }
  }))

  // Selbst hineingelegte oder importierte Dateien sind ab jetzt mit Namen bekannt.
  const index = await readIndex(p)
  let changed = false
  for (const m of result) {
    const key = indexKey(type, folder, plainName(m.file))
    if (!m.projectId || m.managed || index[key]?.projectId === m.projectId) continue
    index[key] = { ...index[key], projectId: m.projectId, title: m.title }
    changed = true
  }
  if (changed) await writeIndex(p, index)
  return result
}

export const inspectContent = async (type: InstanceContent, p: Profile, world?: string): Promise<ContentInfo[]> =>
  (await inspect(type, p, world)).map(({ sha1: _, found: __, ...info }) => info)

const STABILITY: VersionType[] = ['release', 'beta', 'alpha']

/** Versionen nach der installierten, neueste zuerst. Wer eine stabile Version nutzt, bekommt keine Betas angeboten. */
export function newerVersions<T extends Pick<ContentVersion, 'id' | 'version_type' | 'date_published'>>(list: T[], current: T): T[] {
  const allowed = STABILITY.slice(0, STABILITY.indexOf(current.version_type) + 1)
  return list
    .filter((v) => v.id !== current.id && allowed.includes(v.version_type) && Date.parse(v.date_published) > Date.parse(current.date_published))
    .sort((a, b) => Date.parse(b.date_published) - Date.parse(a.date_published))
}

export async function checkUpdates(type: InstanceContent, p: Profile, world?: string): Promise<ContentUpdate[]> {
  let candidates = (await inspect(type, p, world)).filter((m) => m.found && !m.managed)
  if (type === 'mod' && candidates.length) {
    // Eine Anfrage für alle sortiert aus, was schon auf dem neuesten Stand ist.
    const latest = await fetchJson<Record<string, ContentVersion>>(`${MODRINTH}/version_files/update`, undefined, {
      hashes: candidates.map((m) => m.sha1), algorithm: 'sha1', loaders: modLoaders(p), game_versions: [p.mcVersion]
    })
    candidates = candidates.filter((m) => latest[m.sha1] && latest[m.sha1]!.id !== m.found!.id)
  }
  const updates: ContentUpdate[] = []
  await parallel(candidates, 6, async (m) => {
    const changes = newerVersions(await matchingVersions(type, m.projectId!, p), m.found!)
    if (!changes[0]) return
    updates.push({
      file: m.file, projectId: m.projectId!, title: m.title, iconUrl: m.iconUrl, current: m.version,
      next: toVersion(changes[0]), changes: changes.slice(0, MAX_CHANGES).map(toVersion)
    })
  })
  return updates.sort((a, b) => a.title.localeCompare(b.title))
}
