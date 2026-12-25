import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { InstalledMod, ModHit, Profile } from '../../shared/types.ts'
import { downloadAll, fetchJson } from '../core/http.ts'
import { gameDirOf } from './profiles.ts'

const API = 'https://api.modrinth.com/v2'
const PAGE_SIZE = 20

interface ModVersion {
  id: string
  project_id: string
  name: string
  version_type: 'release' | 'beta' | 'alpha'
  files: { url: string; filename: string; primary: boolean; size: number; hashes: { sha1: string } }[]
  dependencies: { project_id: string | null; version_id: string | null; dependency_type: string }[]
}

type ModIndex = Record<string, { projectId: string; title: string }>

const modsDir = (p: Profile): string => join(gameDirOf(p), 'mods')
const indexPath = (p: Profile): string => join(gameDirOf(p), '.navira-mods.json')

async function readIndex(p: Profile): Promise<ModIndex> {
  // Weitere Namen: Index aus der Zeit vor der Umbenennung des Launchers.
  for (const file of [indexPath(p), ...['.nivra-mods.json', '.basalt-mods.json'].map((f) => join(gameDirOf(p), f))]) {
    try {
      return JSON.parse(await readFile(file, 'utf8')) as ModIndex
    } catch {
      continue
    }
  }
  return {}
}

const requireFabric = (p: Profile): void => {
  if (p.loader !== 'fabric') throw new Error('Mods brauchen ein Fabric-Profil. Stelle den Loader im Profil auf Fabric um.')
}

export async function searchMods(query: string, p: Profile, offset: number): Promise<{ hits: ModHit[]; total: number }> {
  requireFabric(p)
  const params = new URLSearchParams({
    query,
    offset: String(offset),
    limit: String(PAGE_SIZE),
    index: query ? 'relevance' : 'downloads',
    facets: JSON.stringify([['project_type:mod'], ['categories:fabric'], [`versions:${p.mcVersion}`], ['client_side:required', 'client_side:optional']])
  })
  const res = await fetchJson<{
    total_hits: number
    hits: { project_id: string; title: string; description: string; author: string; downloads: number; icon_url: string | null }[]
  }>(`${API}/search?${params}`)
  return {
    total: res.total_hits,
    hits: res.hits.map((h) => ({
      id: h.project_id, title: h.title, description: h.description, author: h.author, downloads: h.downloads, iconUrl: h.icon_url || null
    }))
  }
}

async function bestVersion(projectId: string, p: Profile): Promise<ModVersion> {
  const params = new URLSearchParams({ loaders: '["fabric"]', game_versions: JSON.stringify([p.mcVersion]) })
  const list = await fetchJson<ModVersion[]>(`${API}/project/${encodeURIComponent(projectId)}/version?${params}`)
  const best = list.find((v) => v.version_type === 'release') ?? list[0]
  if (!best) throw new Error(`Für ${p.mcVersion} mit Fabric gibt es davon keine passende Datei.`)
  return best
}

/** Installiert eine Mod samt Pflicht-Abhängigkeiten. Gibt die Namen der neu installierten Mods zurück. */
export async function installMod(projectId: string, p: Profile): Promise<string[]> {
  requireFabric(p)
  const index = await readIndex(p)
  const present = new Set((await listMods(p)).flatMap((m) => m.projectId ?? []))
  const picked = new Map<string, ModVersion>()
  const queue = [projectId]
  while (queue.length) {
    const id = queue.shift()!
    if (picked.has(id) || (present.has(id) && id !== projectId)) continue
    const version = await bestVersion(id, p)
    picked.set(id, version)
    for (const dep of version.dependencies) {
      if (dep.dependency_type !== 'required') continue
      const depId =
        dep.project_id ??
        (dep.version_id ? (await fetchJson<ModVersion>(`${API}/version/${encodeURIComponent(dep.version_id)}`)).project_id : null)
      if (depId) queue.push(depId)
    }
  }

  const dir = modsDir(p)
  await mkdir(dir, { recursive: true })
  const titles = new Map(
    (await fetchJson<{ id: string; title: string }[]>(
      `${API}/projects?${new URLSearchParams({ ids: JSON.stringify([...picked.keys()]) })}`
    )).map((x) => [x.id, x.title])
  )
  const tasks = [...picked].map(([id, version]) => {
    const file = version.files.find((f) => f.primary) ?? version.files[0]
    if (!file || new URL(file.url).host !== 'cdn.modrinth.com') throw new Error(`Keine ladbare Datei für ${version.name}.`)
    const name = basename(file.filename)
    if (!name.endsWith('.jar')) throw new Error(`Unerwartete Datei: ${name}`)
    index[name] = { projectId: id, title: titles.get(id) ?? version.name }
    return { url: file.url, sha1: file.hashes.sha1, size: file.size, path: join(dir, name) }
  })
  await downloadAll(tasks)
  await writeFile(indexPath(p), JSON.stringify(index, null, 2))
  return [...picked.keys()].map((id) => titles.get(id) ?? id)
}

export async function listMods(p: Profile): Promise<InstalledMod[]> {
  const dir = modsDir(p)
  const index = await readIndex(p)
  const files = (await readdir(dir).catch(() => [])).filter((f) => /\.jar(\.disabled)?$/.test(f))
  return Promise.all(
    files.map(async (file) => {
      const jar = file.replace(/\.disabled$/, '')
      return {
        file,
        title: index[jar]?.title ?? jar.replace(/\.jar$/, ''),
        projectId: index[jar]?.projectId ?? null,
        enabled: file === jar,
        size: (await stat(join(dir, file))).size
      }
    })
  )
}

export function modFile(p: Profile, file: string): string {
  const path = join(modsDir(p), basename(file))
  if (!/\.jar(\.disabled)?$/.test(path) || !existsSync(path)) throw new Error('Diese Mod-Datei gibt es nicht mehr.')
  return path
}

export async function toggleMod(p: Profile, file: string): Promise<void> {
  const path = modFile(p, file)
  await rename(path, path.endsWith('.disabled') ? path.slice(0, -'.disabled'.length) : `${path}.disabled`)
}
