import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, link, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { strFromU8, unzipSync } from 'fflate'
import { t } from '../../shared/i18n.ts'
import { LOADER_NAMES } from '../../shared/types.ts'
import { downloadAll, fetchText, parallel, sha1File, type DownloadProgress } from '../core/http.ts'
import { launcherLog } from '../core/log.ts'
import { paths, safeJoin } from '../core/paths.ts'
import { clientJarPath, mavenPath } from './manifest.ts'
import { libraryDownloads, type Library, type VersionJson } from './version.ts'

const run = promisify(execFile)
type ForgeLike = 'forge' | 'neoforge'
type Report = (stage: string, progress?: DownloadProgress) => void

interface Processor {
  sides?: string[]
  jar: string
  classpath: string[]
  args: string[]
  outputs?: Record<string, string>
}
interface InstallProfile {
  json?: string
  libraries?: Library[]
  processors?: Processor[]
  data?: Record<string, { client: string }>
  /** Altes Format bis etwa 1.12 */
  install?: { path: string; filePath: string }
  versionInfo?: VersionJson
}

/** Fertige Versionsdatei plus die Dateien, die der Installer selbst erzeugt hat */
type ForgeJson = VersionJson & { naviraFiles?: string[] }

const libraryPath = (name: string): string => safeJoin(paths.libraries, mavenPath(name))

function installerUrl(loader: ForgeLike, version: string): string {
  if (loader === 'forge') return `https://maven.minecraftforge.net/net/minecraftforge/forge/${version}/forge-${version}-installer.jar`
  const artifact = version.startsWith('1.20.1-') ? 'forge' : 'neoforge'
  return `https://maven.neoforged.net/releases/net/neoforged/${artifact}/${version}/${artifact}-${version}-installer.jar`
}

/** Alte Einträge nennen oft tote Server. Der erste Server, der die Prüfsumme kennt, wird benutzt. */
async function locateOldLibraries(libraries: Library[], signal?: AbortSignal): Promise<void> {
  await parallel(libraries, 8, async (lib) => {
    if (lib.downloads || existsSync(libraryPath(lib.name))) return
    const bases = new Set([
      ...(lib.url ? [lib.url.replace(/^http:/, 'https:').replace('files.minecraftforge.net/maven', 'maven.minecraftforge.net')] : []),
      'https://libraries.minecraft.net/', 'https://maven.minecraftforge.net/', 'https://repo1.maven.org/maven2/'
    ])
    for (const base of bases) {
      const sha1 = (await fetchText(`${base}${mavenPath(lib.name)}.sha1`, signal).catch(() => '')).trim().slice(0, 40)
      signal?.throwIfAborted()
      if (!/^[0-9a-f]{40}$/.test(sha1)) continue
      lib.url = base
      lib.sha1 = sha1
      return
    }
  })
}

/** Führt die Schritte des offiziellen Installers aus, zum Beispiel das Patchen der Client-Datei. */
async function runProcessors(
  profile: InstallProfile, files: Record<string, Uint8Array>, installer: string, mc: string, java: string, report: Report, signal?: AbortSignal
): Promise<string[]> {
  const work = await mkdtemp(join(tmpdir(), 'navira-forge-'))
  try {
    const produced: string[] = []
    const vars: Record<string, string> = {
      SIDE: 'client', MINECRAFT_JAR: clientJarPath(mc), MINECRAFT_VERSION: mc,
      ROOT: dirname(paths.libraries), INSTALLER: installer, LIBRARY_DIR: paths.libraries
    }
    /** [maven] → Pfad, 'Text' → Text, {NAME} → Variable */
    const resolve = (value: string): string => {
      if (/^\[.+\]$/.test(value)) return libraryPath(value.slice(1, -1))
      if (/^'.*'$/.test(value)) return value.slice(1, -1)
      return value.replace(/\{(\w+)\}/g, (all, key: string) => vars[key] ?? all)
    }
    for (const [key, { client }] of Object.entries(profile.data ?? {})) {
      if (client.startsWith('/')) {
        const data = files[client.slice(1)]
        if (!data) throw new Error(t('Im Installer fehlt {0}.', client))
        const out = safeJoin(work, client.slice(1))
        await mkdir(dirname(out), { recursive: true })
        await writeFile(out, data)
        vars[key] = out
      } else {
        vars[key] = resolve(client)
        if (client.startsWith('[')) {
          produced.push(vars[key])
          await mkdir(dirname(vars[key]), { recursive: true })
        }
      }
    }
    const steps = (profile.processors ?? []).filter((p) => !p.sides || p.sides.includes('client'))
    for (const [i, step] of steps.entries()) {
      signal?.throwIfAborted()
      report(t('Loader wird eingerichtet ({0} von {1})', i + 1, steps.length))
      const outputs = Object.entries(step.outputs ?? {}).map(([file, hash]) => [resolve(file), resolve(hash)] as const)
      const done = await Promise.all(outputs.map(async ([file, hash]) => existsSync(file) && (await sha1File(file)) === hash))
      if (done.length && done.every(Boolean)) continue
      const jar = libraryPath(step.jar)
      const manifest = unzipSync(await readFile(jar), { filter: (f) => f.name === 'META-INF/MANIFEST.MF' })['META-INF/MANIFEST.MF']
      const main = manifest && /^Main-Class:\s*(\S+)/m.exec(strFromU8(manifest))?.[1]
      if (!main) throw new Error(t('Der Installer ist beschädigt: {0}', step.jar))
      const classpath = [jar, ...step.classpath.map(libraryPath)].join(delimiter)
      try {
        await run(java, ['-cp', classpath, main, ...step.args.map(resolve)], { signal, windowsHide: true, maxBuffer: 64 << 20, cwd: work })
      } catch (e) {
        signal?.throwIfAborted()
        const { stderr = '', stdout = '' } = e as { stderr?: string; stdout?: string }
        launcherLog('ERROR', `${step.jar}\n${(stderr || stdout).slice(-2000)}`)
        throw new Error(t('Der Loader ließ sich nicht einrichten. Details unter Stats → Konsole.'), { cause: e })
      }
      for (const [file, hash] of outputs) {
        if (!existsSync(file) || (await sha1File(file)) !== hash) throw new Error(t('Prüfsumme stimmt nicht: {0}', file))
      }
    }
    return produced.filter((f) => existsSync(f))
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

/** Richtet Forge oder NeoForge ein und gibt die Versionsdatei zurück, die von Vanilla erbt. */
export async function getForgeJson(
  loader: ForgeLike, mc: string, version: string, java: string, report: Report, signal?: AbortSignal, force = false
): Promise<VersionJson> {
  const id = `${loader}-${version}`
  const path = join(paths.versions, id, `${id}.json`)
  if (!force && existsSync(path)) {
    const known = JSON.parse(await readFile(path, 'utf8')) as ForgeJson
    if ((known.naviraFiles ?? []).every((f) => existsSync(safeJoin(paths.libraries, f)))) return known
  }

  const label = t('{0} wird geladen', LOADER_NAMES[loader])
  report(label)
  const url = installerUrl(loader, version)
  const installer = join(paths.root, 'cache', `${id}-installer.jar`)
  const sha1 = (await fetchText(`${url}.sha1`, signal)).trim().slice(0, 40)
  await downloadAll([{ url, sha1, path: installer }], { signal })
  const files = unzipSync(await readFile(installer), { filter: (f) => !f.name.endsWith('/') && !f.name.endsWith('.class') })
  const raw = files['install_profile.json']
  if (!raw) throw new Error(t('Diesen Installer von {0} kann der Launcher nicht lesen.', LOADER_NAMES[loader]))
  const profile = JSON.parse(strFromU8(raw)) as InstallProfile
  const generated: string[] = []

  let json: ForgeJson
  if (profile.versionInfo && profile.install) {
    json = profile.versionInfo
    const universal = files[profile.install.filePath]
    if (!universal) throw new Error(t('Im Installer fehlt {0}.', profile.install.filePath))
    const rel = mavenPath(profile.install.path)
    const target = safeJoin(paths.libraries, rel)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, universal)
    generated.push(rel)
    await locateOldLibraries(json.libraries, signal)
  } else {
    const body = files[(profile.json ?? '/version.json').replace(/^\//, '')]
    if (!body) throw new Error(t('Im Installer fehlt {0}.', 'version.json'))
    json = JSON.parse(strFromU8(body)) as ForgeJson
    for (const [name, data] of Object.entries(files)) {
      if (!name.startsWith('maven/')) continue
      const rel = name.slice('maven/'.length)
      const target = safeJoin(paths.libraries, rel)
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, data)
      if (rel.endsWith('.jar')) generated.push(rel)
    }
    await downloadAll(libraryDownloads([...(profile.libraries ?? []), ...json.libraries]), {
      signal,
      onProgress: (p) => p.totalBytes > 0 && report(label, p)
    })
    const produced = await runProcessors(profile, files, installer, mc, java, report, signal)
    generated.push(...produced.map((f) => f.slice(paths.libraries.length + 1).replaceAll('\\', '/')))
  }

  json.id = id
  json.naviraFiles = generated
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, JSON.stringify(json))
  await rm(installer, { force: true })
  return json
}

/** Forge erkennt die Client-Datei nur, wenn sie so heißt wie die eigene Version. */
export async function namedClientJar(mc: string, id: string): Promise<string> {
  const source = clientJarPath(mc)
  const target = clientJarPath(id)
  await mkdir(dirname(target), { recursive: true })
  if (existsSync(target)) {
    if ((await sha1File(target)) === (await sha1File(source))) return target
    await rm(target)
  }
  await link(source, target).catch(() => copyFile(source, target))
  return target
}
