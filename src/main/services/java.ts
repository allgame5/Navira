import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readdir, readFile, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { promisify } from 'node:util'
import type { JavaInstall } from '../../shared/types.ts'
import { paths, safeJoin } from '../core/paths.ts'
import { fetchJson, type DownloadTask } from '../core/http.ts'
import { t } from '../../shared/i18n.ts'

const RUNTIMES_URL =
  'https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json'
const run = promisify(execFile)
const EXE = process.platform === 'win32' ? 'java.exe' : 'java'

export const parseMajor = (version: string): number => {
  const [first = 0, second = 0] = version.split(/[._+-]/).map(Number)
  return first === 1 ? second : first
}

/** Prüft eine java-Datei. Liest zuerst die "release"-Datei, sonst wird Java kurz gestartet. */
export async function inspectJava(file: string): Promise<JavaInstall | null> {
  const path = await realpath(file).catch(() => null)
  if (!path) return null
  const managed = path.startsWith(paths.runtimes)
  const release = await readFile(join(dirname(dirname(path)), 'release'), 'utf8').catch(() => '')
  let version = /^JAVA_VERSION="([^"]+)"/m.exec(release)?.[1]
  let arch = /^OS_ARCH="([^"]+)"/m.exec(release)?.[1]
  if (!version || !arch) {
    try {
      const { stderr } = await run(path, ['-XshowSettings:properties', '-version'], { timeout: 15_000, windowsHide: true })
      version = /java\.version = (\S+)/.exec(stderr)?.[1]
      arch = /os\.arch = (\S+)/.exec(stderr)?.[1]
    } catch {
      return null
    }
  }
  if (!version || !arch) return null
  return { path, version, major: parseMajor(version), arch: arch === 'x86_64' ? 'amd64' : arch, managed }
}

async function candidates(): Promise<string[]> {
  const found: string[] = []
  const env = process.env
  if (env.JAVA_HOME) found.push(join(env.JAVA_HOME, 'bin', EXE))
  for (const dir of (env.PATH ?? '').split(process.platform === 'win32' ? ';' : ':')) {
    if (dir) found.push(join(dir, EXE))
  }
  const vendors = ['Java', 'Eclipse Adoptium', 'Microsoft', 'Zulu', 'BellSoft', 'Amazon Corretto', 'AdoptOpenJDK', 'Semeru']
  const roots =
    process.platform === 'win32'
      ? [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs')]
          .filter((d): d is string => !!d)
          .flatMap((d) => vendors.map((v) => join(d, v)))
      : process.platform === 'darwin'
        ? ['/Library/Java/JavaVirtualMachines', join(homedir(), 'Library/Java/JavaVirtualMachines')]
        : ['/usr/lib/jvm', '/usr/java', join(homedir(), '.sdkman/candidates/java')]
  roots.push(join(homedir(), '.jdks'), paths.runtimes)
  for (const root of roots) {
    for (const name of await readdir(root).catch(() => [])) {
      found.push(join(root, name, 'bin', EXE), join(root, name, 'Contents/Home/bin', EXE), join(root, name, 'jre.bundle/Contents/Home/bin', EXE))
    }
  }
  return found.filter((f) => existsSync(f))
}

export async function listJava(): Promise<JavaInstall[]> {
  const all = await Promise.all((await candidates()).map(inspectJava))
  const unique = new Map(all.filter((j): j is JavaInstall => !!j).map((j) => [j.path.toLowerCase(), j]))
  return [...unique.values()].sort((a, b) => b.major - a.major)
}

const nativeArch = (): string => ({ x64: 'amd64', arm64: 'aarch64', ia32: 'x86' })[process.arch as string] ?? process.arch

export interface JavaPlan {
  path: string
  /** Leer, wenn passendes Java schon vorhanden ist */
  downloads: DownloadTask[]
}

/** Wählt Java: manueller Pfad → passende Installation → offizielle Mojang-Laufzeit herunterladen. */
export async function resolveJava(
  need: { component: string; majorVersion: number },
  manual: string | null,
  signal?: AbortSignal
): Promise<JavaPlan> {
  if (manual) {
    const java = await inspectJava(manual)
    if (!java) throw new Error(t('Die gewählte Java-Datei lässt sich nicht verwenden: {0}', manual))
    if (java.major < need.majorVersion) {
      throw new Error(
        t('Diese Version braucht Java {0}, eingestellt ist Java {1}. Stelle Java in den Einstellungen auf „Automatisch“.', need.majorVersion, java.major)
      )
    }
    return { path: java.path, downloads: [] }
  }

  // Verwaltete Laufzeiten werden unten Datei für Datei geprüft, damit ein abgebrochener Download auffällt.
  const match = (await listJava()).find((j) => !j.managed && j.major === need.majorVersion && j.arch === nativeArch())
  if (match) return { path: match.path, downloads: [] }
  return planRuntime(need.component, signal)
}

interface RuntimeIndex {
  [platform: string]: Record<string, { manifest: { url: string; sha1: string } }[]>
}
interface RuntimeManifest {
  files: Record<string, { type: string; executable?: boolean; downloads?: { raw: { sha1: string; size: number; url: string } } }>
}

async function planRuntime(component: string, signal?: AbortSignal): Promise<JavaPlan> {
  const platforms: Record<string, string[]> = {
    'win32-x64': ['windows-x64'],
    'win32-arm64': ['windows-arm64', 'windows-x64'],
    'win32-ia32': ['windows-x86'],
    'darwin-arm64': ['mac-os-arm64', 'mac-os'],
    'darwin-x64': ['mac-os'],
    'linux-x64': ['linux'],
    'linux-ia32': ['linux-i386']
  }
  const base = join(paths.runtimes, component)
  const exe = join(base, process.platform === 'darwin' ? `jre.bundle/Contents/Home/bin/${EXE}` : `bin/${EXE}`)
  let index: RuntimeIndex
  let manifest: RuntimeManifest
  try {
    index = await fetchJson<RuntimeIndex>(RUNTIMES_URL, signal)
    const entry = (platforms[`${process.platform}-${process.arch}`] ?? []).map((p) => index[p]?.[component]?.[0]).find(Boolean)
    if (!entry) throw new Error(t('Mojang bietet {0} für dieses System nicht an. Bitte Java in den Einstellungen wählen.', component))
    manifest = await fetchJson<RuntimeManifest>(entry.manifest.url, signal)
  } catch (e) {
    signal?.throwIfAborted()
    // Ohne Netz mit einer schon geladenen Laufzeit weiterarbeiten.
    if (await inspectJava(exe)) return { path: exe, downloads: [] }
    throw e
  }
  const downloads = Object.entries(manifest.files).flatMap(([rel, f]): DownloadTask[] =>
    f.type === 'file' && f.downloads
      ? [{ ...f.downloads.raw, path: safeJoin(base, rel), executable: f.executable, quickCheck: true }]
      : []
  )
  return { path: exe, downloads }
}

/** javaw.exe vermeidet unter Windows ein leeres Konsolenfenster. */
export function windowlessJava(path: string): string {
  if (basename(path).toLowerCase() !== 'java.exe') return path
  const javaw = join(dirname(path), 'javaw.exe')
  return existsSync(javaw) ? javaw : path
}
