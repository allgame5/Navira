import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { delimiter, dirname, join } from 'node:path'
import { unzipSync } from 'fflate'
import type { Loader } from '../../shared/types.ts'
import { paths, safeJoin } from '../core/paths.ts'
import { downloadAll, parallel, type DownloadProgress, type DownloadTask } from '../core/http.ts'
import { clientJarPath, getFabricJson, getVersionJson, mavenPath } from './manifest.ts'
import { currentPlatform, mergeVersions, rulesAllow, type Library, type VersionJson } from './version.ts'
import { resolveJava } from './java.ts'

export interface InstallRequest {
  mcVersion: string
  loader: Loader
  fabricVersion: string | null
  javaPath: string | null
  /** Ordner für sehr alte Versionen, die Assets im Spielordner erwarten */
  gameDir?: string
  /** true = auch Assets und Java vollständig per SHA-1 prüfen */
  fullCheck?: boolean
}

export interface Installation {
  version: VersionJson
  javaPath: string
  classpath: string
  nativesDir: string
  assetsRoot: string
  legacyAssetsDir: string
  logConfig: string | null
}

interface AssetIndex {
  objects: Record<string, { hash: string; size: number }>
  virtual?: boolean
  map_to_resources?: boolean
}

type Report = (stage: string, progress?: DownloadProgress) => void

function libraryTasks(libraries: Library[]): { classpath: DownloadTask[]; natives: { task: DownloadTask; exclude: string[] }[] } {
  const platform = currentPlatform()
  const classpath: DownloadTask[] = []
  const natives: { task: DownloadTask; exclude: string[] }[] = []
  for (const lib of libraries) {
    if (!rulesAllow(lib.rules, platform)) continue
    const artifact = lib.downloads?.artifact
    if (artifact) {
      classpath.push({
        url: artifact.url,
        sha1: artifact.sha1,
        size: artifact.size,
        path: safeJoin(paths.libraries, artifact.path ?? mavenPath(lib.name))
      })
    } else if (!lib.downloads) {
      const rel = mavenPath(lib.name)
      const base = lib.url ?? 'https://libraries.minecraft.net/'
      classpath.push({ url: base + rel, sha1: lib.sha1, size: lib.size, path: safeJoin(paths.libraries, rel) })
    }
    const classifier = lib.natives?.[platform.name]?.replace('${arch}', platform.arch === 'x86' ? '32' : '64')
    const native = classifier ? lib.downloads?.classifiers?.[classifier] : undefined
    if (native) {
      natives.push({
        exclude: lib.extract?.exclude ?? ['META-INF/'],
        task: {
          url: native.url,
          sha1: native.sha1,
          size: native.size,
          path: safeJoin(paths.libraries, native.path ?? mavenPath(`${lib.name}:${classifier}`))
        }
      })
    }
  }
  return { classpath, natives }
}

async function extractNatives(archives: { task: DownloadTask; exclude: string[] }[], target: string): Promise<void> {
  // Neuere Versionen erwarten diese Unterordner und entpacken ihre Natives selbst dorthin.
  await Promise.all(['java', 'jna', 'lwjgl', 'netty'].map((d) => mkdir(join(target, d), { recursive: true })))
  for (const { task, exclude } of archives) {
    const entries = unzipSync(await readFile(task.path), {
      filter: (f) => !f.name.endsWith('/') && !exclude.some((e) => f.name.startsWith(e))
    })
    for (const [name, data] of Object.entries(entries)) {
      const out = safeJoin(target, name)
      // Nicht überschreiben: eine laufende Instanz hält die DLL eventuell offen.
      if ((await stat(out).catch(() => null))?.size === data.length) continue
      await mkdir(dirname(out), { recursive: true })
      await writeFile(out, data)
    }
  }
}

export async function install(req: InstallRequest, report: Report, signal?: AbortSignal): Promise<Installation> {
  report('Versionsdaten werden geladen')
  const vanilla = await getVersionJson(req.mcVersion, signal)
  const version =
    req.loader === 'fabric' ? mergeVersions(vanilla, await getFabricJson(req.mcVersion, req.fabricVersion, signal)) : vanilla
  if (!vanilla.downloads?.client || !version.assetIndex) throw new Error(`Minecraft ${req.mcVersion} ist unvollständig beschrieben.`)

  report('Java wird gesucht')
  const java = await resolveJava(version.javaVersion ?? { component: 'jre-legacy', majorVersion: 8 }, req.javaPath, signal)

  const index = version.assetIndex
  const indexPath = safeJoin(join(paths.assets, 'indexes'), `${index.id}.json`)
  await downloadAll([{ url: index.url, sha1: index.sha1, size: index.size, path: indexPath }], { signal })
  const assets = JSON.parse(await readFile(indexPath, 'utf8')) as AssetIndex
  const objectPath = (hash: string): string => join(paths.assets, 'objects', hash.slice(0, 2), hash)

  const { classpath, natives } = libraryTasks(version.libraries)
  const client = vanilla.downloads.client
  const clientTask: DownloadTask = { url: client.url, sha1: client.sha1, size: client.size, path: clientJarPath(vanilla.id) }
  const logFile = version.logging?.client?.file
  const logConfig = logFile ? safeJoin(join(paths.assets, 'log_configs'), logFile.id) : null

  const tasks: DownloadTask[] = [
    clientTask,
    ...classpath,
    ...natives.map((n) => n.task),
    ...java.downloads,
    ...Object.values(assets.objects).map(({ hash, size }) => ({
      url: `https://resources.download.minecraft.net/${hash.slice(0, 2)}/${hash}`,
      sha1: hash,
      size,
      path: objectPath(hash),
      quickCheck: true
    }))
  ]
  if (logFile && logConfig) tasks.push({ url: logFile.url, sha1: logFile.sha1, size: logFile.size, path: logConfig })

  report('Dateien werden geprüft')
  await downloadAll(req.fullCheck ? tasks.map((t) => ({ ...t, quickCheck: false })) : tasks, {
    signal,
    onProgress: (p) => {
      if (p.totalBytes > 0) report('Dateien werden heruntergeladen', p)
    }
  })

  report('Natives werden entpackt')
  const nativesDir = join(paths.natives, version.id)
  await extractNatives(natives, nativesDir)

  // Vor 1.7.10 liest das Spiel Assets unter ihrem Klarnamen statt unter dem Hash.
  const legacyAssetsDir =
    assets.map_to_resources && req.gameDir ? join(req.gameDir, 'resources') : join(paths.assets, 'virtual', index.id)
  if (assets.virtual || (assets.map_to_resources && req.gameDir)) {
    await parallel(Object.entries(assets.objects), 16, async ([name, { hash, size }]) => {
      const out = safeJoin(legacyAssetsDir, name)
      if ((await stat(out).catch(() => null))?.size === size) return
      await mkdir(dirname(out), { recursive: true })
      await copyFile(objectPath(hash), out)
    })
  }

  return {
    version,
    javaPath: java.path,
    classpath: [...new Set([...classpath.map((t) => t.path), clientTask.path])].join(delimiter),
    nativesDir,
    assetsRoot: paths.assets,
    legacyAssetsDir,
    logConfig
  }
}
