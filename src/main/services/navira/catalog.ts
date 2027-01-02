import { createHash } from 'node:crypto'
import { t } from '../../../shared/i18n.ts'
import { LOADERS, type Loader } from '../../../shared/types.ts'
import { fetchText } from '../../core/http.ts'
import { cachedJson } from '../manifest.ts'

/** Katalog aus https://github.com/allgame5/Navira_Instances. Eine Action baut ihn dort nach jeder Änderung neu. */
const BASE = 'https://raw.githubusercontent.com/allgame5/Navira_Instances/main/dist'
const FRESH_MS = 5 * 60_000

export interface CatalogEntry {
  id: string
  name: string
  subtitle: { de: string; en: string }
  minecraft: string
  loader: Loader
  image: string
  published: string
  mods: string[]
  /** Prüfsumme der Instanz-Datei. Ist sie anders als bei der installierten, hat sich etwas geändert. */
  revision: string
}

export interface CatalogFile {
  /** Bleibt über alle Versionen einer Mod gleich */
  mod: string
  title: string
  path: string
  url: string
  sha1?: string
  sha256?: string
  size: number
  /** Liegt bei, ist aber am Anfang ausgeschaltet */
  disabled?: boolean
}

/** Voreinstellungen aus dem Katalog. Sie gelten nur am Anfang, danach zählt, was der Nutzer einstellt. */
export interface Preset {
  ramMb?: number
  jvmArgs?: string
  /** Zeilen der options.txt */
  options?: Record<string, string>
  /** Einstellungen der Mods */
  files?: { path: string; text: string }[]
}

export interface InstanceManifest extends Omit<CatalogEntry, 'mods'> {
  loaderVersion: string | null
  files: CatalogFile[]
  preset?: Preset
}

const isText = (...values: unknown[]): boolean => values.every((v) => typeof v === 'string' && v !== '')

const validHead = (i: any): boolean =>
  isText(i?.id, i?.name, i?.minecraft, i?.subtitle?.de, i?.subtitle?.en) && /^[a-z0-9.-]+$/.test(i.id) &&
  /^preset:[a-z]+$/.test(i.image) && /^\d{4}-\d{2}-\d{2}$/.test(i.published) && LOADERS.includes(i.loader)

function validFile(f: any): boolean {
  if (!isText(f?.mod, f?.title, f?.path, f?.url) || !(isText(f.sha256) || isText(f.sha1)) || !Number.isSafeInteger(f.size)) return false
  const url = URL.canParse(f.url) ? new URL(f.url) : null
  const trusted = url?.protocol === 'https:' && (url.host === 'cdn.modrinth.com' || (url.host === 'github.com' && url.pathname.startsWith('/allgame5/')))
  return trusted && /^(mods\/[^\\/:*?"<>|]+\.jar|(resourcepacks|shaderpacks)\/[^\\/:*?"<>|]+\.zip)$/.test(f.path)
}

/** -XX:OnError und Verwandte starten beliebige Programme, -XX:Flags lädt weitere Argumente nach. */
function validPreset(p: any): boolean {
  if (p === undefined) return true
  if (!p || typeof p !== 'object') return false
  const options = Object.entries(p.options ?? {})
  return (p.ramMb === undefined || (Number.isSafeInteger(p.ramMb) && p.ramMb >= 1024)) &&
    (p.jvmArgs === undefined || (typeof p.jvmArgs === 'string' && p.jvmArgs.split(/\s+/).every((a: string) => !a || /^-(XX:(?!On|Flags|VMOptionsFile)|D)/.test(a)))) &&
    options.every(([k, v]) => /^[\w.:-]+$/.test(k) && typeof v === 'string' && !/[\r\n]/.test(v)) &&
    (p.files === undefined || (Array.isArray(p.files) && p.files.every((f: any) =>
      typeof f?.text === 'string' && typeof f.path === 'string' && !f.path.includes('..') && /^config\/[\w./ -]+\.(json5?|jsonc|toml|properties|cfg|conf|ya?ml|txt)$/.test(f.path))))
}

/** Übernimmt nur vollständige Einträge, damit ein Fehler im Katalog den Launcher nicht stört. */
export function parseCatalog(data: unknown): CatalogEntry[] {
  const o = data as { format?: unknown; instances?: unknown } | null
  if (o?.format !== 1 || !Array.isArray(o.instances)) return []
  return o.instances
    .filter((i): i is CatalogEntry => validHead(i) && isText(i.revision) && Array.isArray(i.mods) && isText(...i.mods))
    .sort((a, b) => b.published.localeCompare(a.published))
}

export function parseManifest(text: string): InstanceManifest {
  const o = JSON.parse(text) as InstanceManifest & { format?: unknown }
  if (o.format !== 1 || !validHead(o) || !Array.isArray(o.files) || !o.files.every(validFile) || !validPreset(o.preset)) throw new Error(t('Diese Instanz versteht der Launcher nicht. Vielleicht braucht er ein Update.'))
  return { ...o, loaderVersion: o.loaderVersion ?? null, revision: createHash('sha256').update(text).digest('hex') }
}

let checked = 0

/** Die Liste aller Instanzen. Ohne Internet gilt die zuletzt geladene. */
export async function loadCatalog(refresh = false): Promise<CatalogEntry[]> {
  const stale = refresh || Date.now() - checked > FRESH_MS
  const data = await cachedJson<unknown>(`${BASE}/index.json`, 'navira-catalog.json', stale)
  if (stale) checked = Date.now()
  return parseCatalog(data)
}

/** Die Dateien einer Instanz. Geladen werden sie nur, wenn man sie installiert oder sich etwas geändert hat. */
export const loadManifest = async (id: string, signal?: AbortSignal): Promise<InstanceManifest> =>
  parseManifest(await fetchText(`${BASE}/instances/${encodeURIComponent(id)}.json`, signal))
