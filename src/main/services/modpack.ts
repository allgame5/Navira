import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { t } from '../../shared/i18n.ts'
import type { Loader, Profile } from '../../shared/types.ts'
import { downloadAll, fetchJson, type DownloadProgress, type DownloadTask } from '../core/http.ts'
import { launcherLog } from '../core/log.ts'
import { paths, safeJoin } from '../core/paths.ts'
import { MODRINTH, primaryFile, projectTitles, writeIndex, type ContentIndex, type ContentVersion } from './content.ts'
import { addProfile, newProfile } from './profiles.ts'

/** Nur diese Server erlaubt das Modpack-Format von Modrinth. */
const HOSTS = new Set(['cdn.modrinth.com', 'github.com', 'raw.githubusercontent.com', 'gitlab.com'])
const LOADER_KEYS: Record<string, Loader> = {
  'fabric-loader': 'fabric', 'quilt-loader': 'quilt', forge: 'forge', neoforge: 'neoforge'
}

/** So viel dürfen die beiliegenden Dateien entpackt belegen. Ein winziges Archiv kann sonst den Arbeitsspeicher füllen. */
const MAX_UNPACKED = 2 << 30 >>> 0

export interface PackIndex {
  formatVersion: number
  game: string
  name: string
  summary?: string
  dependencies: Record<string, string>
  files: { path: string; hashes: { sha1: string }; env?: { client?: string }; downloads: string[]; fileSize: number }[]
}

/** Liest die .mrpack-Datei: welche Version, welcher Loader, welche Downloads und welche beiliegenden Dateien. */
export function readPack(archive: Uint8Array, gameDir: string): {
  index: PackIndex; mcVersion: string; loader: Loader; loaderVersion: string | null; tasks: DownloadTask[]; content: Record<string, string>; extra: [string, Uint8Array][]
} {
  let unpacked = 0
  const files = unzipSync(archive, {
    filter: (f) => {
      if (f.name.endsWith('/')) return false
      if ((unpacked += f.originalSize) > MAX_UNPACKED) throw new Error(t('Dieses Modpack-Format kennt der Launcher nicht.'))
      return true
    }
  })
  const raw = files['modrinth.index.json']
  if (!raw) throw new Error(t('Diese Datei ist kein Modpack von Modrinth.'))
  const index = JSON.parse(strFromU8(raw)) as PackIndex
  const mcVersion = index.dependencies?.minecraft
  if (index.formatVersion !== 1 || index.game !== 'minecraft' || !mcVersion) throw new Error(t('Dieses Modpack-Format kennt der Launcher nicht.'))
  const [key, loaderVersion = null] = Object.entries(index.dependencies).find(([k]) => k in LOADER_KEYS) ?? []

  const content: Record<string, string> = {}
  const tasks = index.files.filter((f) => f.env?.client !== 'unsupported').map((f): DownloadTask => {
    const url = f.downloads.find((u) => URL.canParse(u) && new URL(u).protocol === 'https:' && HOSTS.has(new URL(u).host))
    // Ohne Prüfsumme ließe sich nicht erkennen, ob eine Datei unterwegs ausgetauscht wurde.
    if (!url || !/^[0-9a-f]{40}$/i.test(f.hashes?.sha1)) throw new Error(t('Keine ladbare Datei für {0}.', f.path))
    const project = /^https:\/\/cdn\.modrinth\.com\/data\/(\w+)\//.exec(url)?.[1]
    if (project) content[f.path.replaceAll('\\', '/').replace(/^mods\//, '')] = project
    return { url, sha1: f.hashes.sha1.toLowerCase(), size: f.fileSize, path: safeJoin(gameDir, f.path) }
  })
  // client-overrides steht im Format über overrides und kommt deshalb zuletzt.
  const extra = ['overrides/', 'client-overrides/'].flatMap((prefix) =>
    Object.entries(files)
      .filter(([name]) => name.startsWith(prefix))
      .map(([name, data]): [string, Uint8Array] => [safeJoin(gameDir, name.slice(prefix.length)), data])
  )
  return { index, mcVersion, loader: key ? LOADER_KEYS[key]! : 'vanilla', loaderVersion, tasks, content, extra }
}

async function packImage(gallery: { url: string; featured: boolean }[]): Promise<string | null> {
  const url = (gallery.find((g) => g.featured) ?? gallery[0])?.url
  if (!url || new URL(url).host !== 'cdn.modrinth.com') return null
  const ext = extname(new URL(url).pathname).toLowerCase()
  if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) return null
  const name = `${randomUUID()}${ext}`
  await downloadAll([{ url, path: join(paths.images, name) }])
  return `file:${name}`
}

/** Lädt ein Modpack und legt daraus eine neue Instanz an. Minecraft selbst folgt beim ersten Start. */
export async function installModpack(
  projectId: string, report: (stage: string, p?: DownloadProgress) => void, signal: AbortSignal, versionId?: string
): Promise<Profile> {
  report(t('Modpack wird geladen'))
  const id = encodeURIComponent(projectId)
  const [project, versions] = await Promise.all([
    fetchJson<{ id: string; title: string; description: string; gallery: { url: string; featured: boolean }[] }>(`${MODRINTH}/project/${id}`, signal),
    fetchJson<ContentVersion[]>(`${MODRINTH}/project/${id}/version`, signal)
  ])
  const version = versionId ? versions.find((v) => v.id === versionId) : (versions.find((v) => v.version_type === 'release') ?? versions[0])
  if (!version) throw new Error(t('Keine ladbare Datei für {0}.', project.title))
  const file = primaryFile(version)
  const profileId = randomUUID()
  const gameDir = join(paths.instances, profileId)
  const archive = join(paths.root, 'cache', `${profileId}.mrpack`)
  try {
    await downloadAll([{ url: file.url, sha1: file.hashes.sha1, size: file.size, path: archive }], { signal })
    const pack = readPack(await readFile(archive), gameDir)
    await downloadAll(pack.tasks, { signal, onProgress: (p) => p.totalBytes > 0 && report(t('Modpack wird geladen'), p) })
    for (const [path, data] of pack.extra) {
      signal.throwIfAborted()
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, data)
    }
    const image = await packImage(project.gallery ?? []).catch((e: Error) => {
      launcherLog('WARN', e.message)
      return null
    })
    const profile = newProfile({
      name: project.title.slice(0, 60),
      subtitle: project.description.slice(0, 140),
      mcVersion: pack.mcVersion,
      loader: pack.loader,
      loaderVersion: pack.loaderVersion,
      ramMb: null,
      image: image ?? 'preset:camp',
      gameDir: null,
      jvmArgs: '',
      group: null,
      shared: null,
      server: null
    }, { id: profileId, pack: { projectId: project.id, title: project.title, version: version.version_number } })
    await mkdir(gameDir, { recursive: true })
    const titles = await projectTitles([...new Set(Object.values(pack.content))]).catch(() => new Map<string, string>())
    const index: ContentIndex = {}
    for (const [path, project] of Object.entries(pack.content)) {
      const title = titles.get(project)
      if (title) index[path] = { projectId: project, title }
    }
    await writeIndex(profile, index)
    signal.throwIfAborted()
    return addProfile(profile)
  } catch (e) {
    // Der Ordner gehört nur dieser halben Installation.
    await rm(gameDir, { recursive: true, force: true })
    throw e
  } finally {
    await rm(archive, { force: true })
  }
}
