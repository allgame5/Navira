import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { delimiter, dirname, join } from 'node:path'
import { unzipSync } from 'fflate'
import type { Loader } from '../../shared/types.ts'
import { paths, safeJoin } from '../core/paths.ts'
import { downloadAll, parallel, type DownloadProgress, type DownloadTask } from '../core/http.ts'
import { getForgeJson, namedClientJar } from './forge.ts'
import { getMetaJson, isMetaLoader, pickLoaderVersion } from './loaders.ts'
import { clientJarPath, getVersionJson } from './manifest.ts'
import { currentPlatform, libraryFile, mavenPath, mergeVersions, rulesAllow, type Library, type VersionJson } from './version.ts'
import { resolveJava } from './java.ts'
import { t } from '../../shared/i18n.ts'

export interface InstallRequest {
  mcVersion: string
  loader: Loader
  loaderVersion: string | null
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

function libraryTasks(libraries: Library[]): { classpath: string[]; downloads: DownloadTask[]; natives: { task: DownloadTask; exclude: string[] }[] } {
  const platform = currentPlatform()
  const classpath: string[] = []
  const downloads: DownloadTask[] = []
  const natives: { task: DownloadTask; exclude: string[] }[] = []
  for (const lib of libraries) {
    if (!rulesAllow(lib.rules, platform)) continue
    const file = libraryFile(lib)
    if (file) classpath.push(file.path)
    if (file?.task) downloads.push(file.task)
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
  return { classpath, downloads, natives }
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
  report(t('Versionsdaten werden geladen'))
  const vanilla = await getVersionJson(req.mcVersion, signal)
  if (!vanilla.downloads?.client || !vanilla.assetIndex) throw new Error(t('Minecraft {0} ist unvollständig beschrieben.', req.mcVersion))

  report(t('Java wird gesucht'))
  const java = await resolveJava(vanilla.javaVersion ?? { component: 'jre-legacy', majorVersion: 8 }, req.javaPath, signal)

  const client = vanilla.downloads.client
  const clientTask: DownloadTask = { url: client.url, sha1: client.sha1, size: client.size, path: clientJarPath(vanilla.id) }
  const downloading = (p: DownloadProgress): void => {
    if (p.totalBytes > 0) report(t('Dateien werden heruntergeladen'), p)
  }

  let version = vanilla
  let clientJar = clientTask.path
  if (req.loader !== 'vanilla') {
    const wanted = await pickLoaderVersion(req.loader, req.mcVersion, req.loaderVersion)
    if (isMetaLoader(req.loader)) {
      version = mergeVersions(vanilla, await getMetaJson(req.loader, req.mcVersion, wanted, signal))
    } else {
      // Der Installer von Forge und NeoForge braucht Java und die Client-Datei schon vorher.
      await downloadAll([clientTask, ...java.downloads], { signal, onProgress: downloading })
      const child = await getForgeJson(req.loader, req.mcVersion, wanted, java.path, report, signal, req.fullCheck)
      version = mergeVersions(vanilla, child)
      clientJar = await namedClientJar(vanilla.id, child.id)
    }
  }

  const index = vanilla.assetIndex
  const indexPath = safeJoin(join(paths.assets, 'indexes'), `${index.id}.json`)
  await downloadAll([{ url: index.url, sha1: index.sha1, size: index.size, path: indexPath }], { signal })
  const assets = JSON.parse(await readFile(indexPath, 'utf8')) as AssetIndex
  const objectPath = (hash: string): string => join(paths.assets, 'objects', hash.slice(0, 2), hash)

  const { classpath, downloads, natives } = libraryTasks(version.libraries)
  const logFile = version.logging?.client?.file
  const logConfig = logFile ? safeJoin(join(paths.assets, 'log_configs'), logFile.id) : null

  const tasks: DownloadTask[] = [
    clientTask,
    ...downloads,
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

  report(t('Dateien werden geprüft'))
  await downloadAll(req.fullCheck ? tasks.map((t) => ({ ...t, quickCheck: false })) : tasks, {
    signal,
    onProgress: downloading
  })

  report(t('Natives werden entpackt'))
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
    classpath: [...new Set([...classpath, clientJar])].join(delimiter),
    nativesDir,
    assetsRoot: paths.assets,
    legacyAssetsDir,
    logConfig
  }
}
