import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { getLanguage, t } from '../../../shared/i18n.ts'
import type { NaviraOffer, Profile } from '../../../shared/types.ts'
import type { DownloadProgress } from '../../core/http.ts'
import { launcherLog } from '../../core/log.ts'
import { paths } from '../../core/paths.ts'
import { readIndex, writeIndex } from '../content.ts'
import { addProfile, gameDirOf, listProfiles, newProfile } from '../profiles.ts'
import { totalRamMb } from '../settings.ts'
import { loadCatalog, loadManifest, type CatalogEntry, type InstanceManifest } from './catalog.ts'
import { applyManifest, isComplete, readState } from './files.ts'

type Report = (stage: string, p?: DownloadProgress) => void

/** Hat der Nutzer Version oder Loader geändert, passen die Mods aus dem Katalog nicht mehr. */
const follows = (p: Profile, e: Pick<CatalogEntry, 'minecraft' | 'loader'>): boolean => p.mcVersion === e.minecraft && p.loader === e.loader

/** Alle Instanzen aus dem Katalog und ob sie hier installiert oder veraltet sind. */
export async function listNavira(refresh = false): Promise<NaviraOffer[]> {
  const profiles = listProfiles()
  return Promise.all((await loadCatalog(refresh)).map(async (e): Promise<NaviraOffer> => {
    const profile = profiles.find((p) => p.navira?.id === e.id)
    const outdated = !!profile && follows(profile, e) && (await readState(gameDirOf(profile))).revision !== e.revision
    return {
      id: e.id, name: e.name, subtitle: e.subtitle[getLanguage()], mcVersion: e.minecraft, loader: e.loader, image: e.image,
      published: e.published, mods: e.mods, profileId: profile?.id ?? null, outdated
    }
  }))
}

async function apply(p: Profile, manifest: InstanceManifest, report: Report, signal?: AbortSignal): Promise<void> {
  const stage = t('Mods werden geladen')
  const removed = await applyManifest(gameDirOf(p), manifest, { signal, onProgress: (x) => x.totalBytes > 0 && report(stage, x) })
  // Damit Browse die Mods mit Namen kennt.
  const index = await readIndex(p)
  for (const path of removed) delete index[path.replace(/^mods\//, '')]
  for (const f of manifest.files) index[f.path.replace(/^mods\//, '')] = { projectId: f.mod, title: f.title }
  await writeIndex(p, index)
}

/** Legt eine Instanz aus dem Katalog an. Minecraft selbst folgt beim ersten Start. */
export async function installNavira(id: string, report: Report, signal: AbortSignal): Promise<Profile> {
  const existing = listProfiles().find((p) => p.navira?.id === id)
  if (existing) return existing
  report(t('Instanz wird geladen'))
  const manifest = await loadManifest(id, signal)
  const { preset } = manifest
  const profile = newProfile({
    name: manifest.name,
    subtitle: manifest.subtitle[getLanguage()],
    mcVersion: manifest.minecraft,
    loader: manifest.loader,
    loaderVersion: manifest.loaderVersion,
    // Auf kleineren PCs bleibt genug für das System übrig.
    ramMb: preset?.ramMb ? Math.min(preset.ramMb, Math.floor(totalRamMb() * 0.6)) : null,
    image: manifest.image,
    gameDir: null,
    jvmArgs: preset?.jvmArgs ?? '',
    group: null,
    shared: null,
    server: null
  }, { id: randomUUID(), favorite: true, navira: { id: manifest.id, published: manifest.published } })
  try {
    await apply(profile, manifest, report, signal)
    return addProfile(profile)
  } catch (e) {
    // Der Ordner gehört nur dieser halben Installation.
    await rm(join(paths.instances, profile.id), { recursive: true, force: true })
    throw e
  }
}

/** Übernimmt Änderungen aus dem Katalog. Hat sich nichts geändert, wird außer der Liste nichts geladen. */
export async function updateNavira(p: Profile, report: Report, signal?: AbortSignal): Promise<void> {
  const dir = gameDirOf(p)
  const state = await readState(dir)
  const complete = isComplete(dir, state)
  try {
    const entry = (await loadCatalog()).find((e) => e.id === p.navira?.id)
    if (!entry || !follows(p, entry) || (complete && state.revision === entry.revision)) return
    const manifest = await loadManifest(entry.id, signal)
    if (follows(p, manifest)) await apply(p, manifest, report, signal)
  } catch (e) {
    signal?.throwIfAborted()
    // Ohne Netz startet die Instanz mit den schon geladenen Mods.
    if (!complete) throw e
    launcherLog('WARN', t('{0} nicht aktualisiert: {1}', p.name, (e as Error).message))
  }
}
