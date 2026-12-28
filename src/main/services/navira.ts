import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import bundled from '../../../instances/navira.json' with { type: 'json' }
import { getLanguage, t } from '../../shared/i18n.ts'
import { LOADERS, type Loader, type Profile } from '../../shared/types.ts'
import { downloadAll, fetchJson } from '../core/http.ts'
import { launcherLog } from '../core/log.ts'
import { installContent, readIndex } from './content.ts'
import { cachedJson } from './manifest.ts'
import { addProfile, gameDirOf, listProfiles, newProfile } from './profiles.ts'

/** Neue Instanzen erscheinen, sobald sie in dieser Datei auf GitHub stehen. Ein neues Release ist dafür nicht nötig. */
const FEED_URL = 'https://raw.githubusercontent.com/allgame5/Navira/main/instances/navira.json'

type NaviraMod = { modrinth: string } | { github: string; file: string }

export interface NaviraInstance {
  id: string
  published: string
  name: string
  subtitle: { de: string; en: string }
  mcVersion: string
  loader: Loader
  loaderVersion: string | null
  image: string
  mods: NaviraMod[]
}

const validMod = (m: any): m is NaviraMod =>
  (typeof m?.modrinth === 'string' && /^[\w-]+$/.test(m.modrinth)) ||
  (typeof m?.github === 'string' && /^allgame5\/[\w.-]+$/.test(m.github) && /^[\w.+-]+\.jar$/.test(m.file))

/** Übernimmt nur vollständige Einträge, damit ein Tippfehler in der Datei den Launcher nicht stört. */
export function parseFeed(data: unknown): NaviraInstance[] {
  const list = (data as { instances?: unknown })?.instances
  if (!Array.isArray(list)) return []
  return list
    .filter((i): i is NaviraInstance =>
      [i?.id, i?.name, i?.mcVersion, i?.image, i?.subtitle?.de, i?.subtitle?.en].every((x) => typeof x === 'string' && x) &&
      /^\d{4}-\d{2}-\d{2}$/.test(i.published) && LOADERS.includes(i.loader) && Array.isArray(i.mods) && i.mods.every(validMod))
    .sort((a, b) => b.published.localeCompare(a.published))
}

async function feed(refresh = false): Promise<NaviraInstance[]> {
  // Der Feed kann älter sein als der Launcher, zum Beispiel aus dem Zwischenspeicher. Dann zählt der mitgelieferte Stand.
  const online = await cachedJson<unknown>(FEED_URL, 'navira-instances.json', refresh).then(parseFeed).catch(() => [])
  const known = new Set(online.map((i) => i.id))
  return [...online, ...parseFeed(bundled).filter((i) => !known.has(i.id))].sort((a, b) => b.published.localeCompare(a.published))
}

/** Legt die neueste veröffentlichte Instanz an, falls sie noch fehlt. Geladen wird erst beim Start. */
export async function syncNavira(refresh = false): Promise<boolean> {
  const latest = (await feed(refresh))[0]
  if (!latest || listProfiles().some((p) => p.navira?.id === latest.id)) return false
  addProfile(newProfile({
    name: latest.name,
    subtitle: latest.subtitle[getLanguage()],
    mcVersion: latest.mcVersion,
    loader: latest.loader,
    loaderVersion: latest.loaderVersion ?? null,
    ramMb: null,
    image: latest.image,
    gameDir: null,
    jvmArgs: ''
  }, { navira: { id: latest.id, published: latest.published } }))
  return true
}

interface Asset { name: string; digest: string | null; size: number; browser_download_url: string }

/** Hält die Mods einer Navira-Instanz aktuell. Ohne Netz startet sie mit den schon geladenen Dateien. */
export async function updateNaviraMods(p: Profile, signal?: AbortSignal): Promise<void> {
  const entry = p.navira && (await feed()).find((i) => i.id === p.navira!.id)
  // Hat der Nutzer Version oder Loader geändert, passen die Mods eventuell nicht mehr.
  if (!entry || entry.mcVersion !== p.mcVersion || entry.loader !== p.loader) return
  const mods = join(gameDirOf(p), 'mods')
  const stateFile = join(gameDirOf(p), '.navira-instance.json')
  const state = JSON.parse(await readFile(stateFile, 'utf8').catch(() => '{}')) as Record<string, string>
  await mkdir(mods, { recursive: true })
  for (const mod of entry.mods) {
    signal?.throwIfAborted()
    const key = 'github' in mod ? mod.github : mod.modrinth
    const present = (f: string): boolean => existsSync(join(mods, f)) || existsSync(join(mods, `${f}.disabled`))
    try {
      if ('github' in mod) {
        if (existsSync(join(mods, `${mod.file}.disabled`))) continue
        const release = await fetchJson<{ assets: Asset[] }>(`https://api.github.com/repos/${mod.github}/releases/latest`, signal)
        const asset = release.assets.find((a) => a.name === mod.file)
        const sha256 = asset?.digest?.replace(/^sha256:/, '')
        if (!asset || !sha256) throw new Error(t('Keine ladbare Datei für {0}.', mod.file))
        await downloadAll([{ url: `https://github.com/${mod.github}/releases/latest/download/${mod.file}`, sha256, size: asset.size, path: join(mods, mod.file) }], { signal })
        state[key] = mod.file
      } else if (!state[key] || !present(state[key])) {
        const before = new Set(Object.keys(await readIndex(p)))
        await installContent('mod', mod.modrinth, p)
        state[key] = Object.keys(await readIndex(p)).find((f) => !before.has(f)) ?? state[key] ?? ''
      }
    } catch (e) {
      signal?.throwIfAborted()
      if (!state[key] || !present(state[key])) throw e
      launcherLog('WARN', t('{0} nicht aktualisiert: {1}', key, (e as Error).message))
    }
  }
  await writeFile(stateFile, JSON.stringify(state, null, 2))
}
