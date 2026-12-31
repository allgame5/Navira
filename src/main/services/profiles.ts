import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { t } from '../../shared/i18n.ts'
import { parseServer } from '../../shared/server.ts'
import { LOADERS, type PlaySession, type Profile, type ProfileInput } from '../../shared/types.ts'
import { paths } from '../core/paths.ts'
import { JsonStore } from '../core/store.ts'
import { clampRam } from './settings.ts'

const MAX_SESSIONS = 500

const store = new JsonStore<Profile[]>('profiles.json', () => [])
const sessions = new JsonStore<PlaySession[]>('sessions.json', () => [])

/** Bis 1.2.0 mitgelieferte Bilder und ihr Ersatz. */
const REPLACED_IMAGES: Record<string, string> = {
  'preset:dawn': 'preset:campfire', 'preset:coast': 'preset:bridge', 'preset:frost': 'preset:city',
  'preset:forest': 'preset:bamboo', 'preset:ember': 'preset:dropper', 'preset:mesa': 'preset:autumn'
}
const OLD_FROST_TEXT = 'Eine lange Nacht im Schnee. Halte die Fackeln bereit.'
const CITY_TEXT = 'Tief unter der Erde brennt noch Licht. Bleib leise.'

/** 1.6.0 hat den Launcher nur im Untertitel vermerkt. */
const formerGroup = (p: Profile): string | null => (p.importedFrom && /^(?:Übernommen von|Imported from) (.+)$/.exec(p.subtitle)?.[1]) || null

/** Ergänzt Angaben, die es in Profilen aus früheren Versionen noch nicht gab. */
export function upgradeProfile(p: Profile & { fabricVersion?: string | null }): Profile {
  const { fabricVersion, ...rest } = p
  return {
    ...rest,
    loaderVersion: p.loaderVersion ?? fabricVersion ?? null,
    // Schon gespielte Profile bleiben auf der Startseite.
    favorite: p.favorite ?? p.lastPlayed !== null,
    navira: p.navira ?? null,
    pack: p.pack ?? null,
    importedFrom: p.importedFrom ?? null,
    group: p.group === undefined ? formerGroup(p) : p.group,
    shared: p.shared ?? null,
    server: p.server ?? null,
    image: REPLACED_IMAGES[p.image] ?? p.image,
    subtitle: p.image === 'preset:frost' && p.subtitle === OLD_FROST_TEXT ? CITY_TEXT : p.subtitle
  }
}

export const listProfiles = (): Profile[] => store.get().map(upgradeProfile)

export function getProfile(id: string): Profile {
  const profile = listProfiles().find((p) => p.id === id)
  if (!profile) throw new Error(t('Diese Instanz gibt es nicht mehr.'))
  return profile
}

export function gameDirOf(profile: Profile): string {
  const dir = profile.gameDir ?? join(paths.instances, profile.id)
  mkdirSync(dir, { recursive: true })
  return dir
}

function sanitize(input: ProfileInput): ProfileInput {
  const name = String(input.name).trim().slice(0, 60)
  if (!name) throw new Error(t('Die Instanz braucht einen Namen.'))
  if (!input.mcVersion) throw new Error(t('Bitte wähle eine Minecraft-Version.'))
  if (input.gameDir && !isAbsolute(input.gameDir)) throw new Error(t('Der Spielordner muss ein vollständiger Pfad sein.'))
  if (!/^(preset:[a-z]+|file:[\w-]+\.\w+)$/.test(input.image)) throw new Error(t('Ungültiges Bild.'))
  const server = typeof input.server === 'string' ? input.server.trim() : null
  if (server && !parseServer(server)) throw new Error(t('Das ist keine gültige Serveradresse.'))
  const loader = LOADERS.includes(input.loader) ? input.loader : 'vanilla'
  return {
    name,
    subtitle: String(input.subtitle).trim().slice(0, 140),
    mcVersion: String(input.mcVersion),
    loader,
    loaderVersion: loader === 'vanilla' ? null : (input.loaderVersion ?? null),
    ramMb: input.ramMb === null ? null : clampRam(Number(input.ramMb) || 2048),
    image: input.image,
    gameDir: input.gameDir || null,
    jvmArgs: String(input.jvmArgs ?? '').trim(),
    group: String(input.group ?? '').trim().slice(0, 30) || null,
    shared: typeof input.shared === 'boolean' ? input.shared : null,
    server: server ? parseServer(server)!.address : server
  }
}

export const newProfile = (input: ProfileInput, extra: Partial<Profile> = {}): Profile => ({
  ...sanitize(input), id: randomUUID(), favorite: false, navira: null, pack: null, importedFrom: null, createdAt: Date.now(), lastPlayed: null, playTimeSec: 0, ...extra
})

export function addProfile(profile: Profile): Profile {
  store.set([...listProfiles(), profile])
  return profile
}

export const createProfile = (input: ProfileInput): Profile => addProfile(newProfile(input))

function patch(id: string, change: Partial<Profile>): Profile {
  const next = { ...getProfile(id), ...change }
  store.set(listProfiles().map((p) => (p.id === id ? next : p)))
  return next
}

export const updateProfile = (id: string, input: ProfileInput): Profile => patch(id, sanitize(input))

export const setFavorite = (id: string, favorite: boolean): Profile => patch(id, { favorite: !!favorite })

export const deleteProfile = (id: string): void => void store.set(listProfiles().filter((p) => p.id !== id))

export function recordSession(session: PlaySession): void {
  sessions.set([...sessions.get(), session].slice(-MAX_SESSIONS))
  const profile = listProfiles().find((p) => p.id === session.profileId)
  if (profile) {
    patch(profile.id, { lastPlayed: session.start, playTimeSec: profile.playTimeSec + session.durationSec })
  }
}

export const listSessions = (): PlaySession[] => sessions.get()
