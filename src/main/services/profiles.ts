import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import type { PlaySession, Profile, ProfileInput } from '../../shared/types.ts'
import { paths } from '../core/paths.ts'
import { JsonStore } from '../core/store.ts'
import { clampRam } from './settings.ts'

const MAX_SESSIONS = 500

const CITY_TEXT = 'Tief unter der Erde brennt noch Licht. Bleib leise.'

const seed = (mcVersion: string, subtitle: string, image: string, order: number): Profile => ({
  id: randomUUID(),
  name: `${mcVersion} Fabric`,
  subtitle,
  mcVersion,
  loader: 'fabric',
  fabricVersion: null,
  ramMb: null,
  image: `preset:${image}`,
  gameDir: null,
  jvmArgs: '',
  createdAt: Date.now() + order,
  lastPlayed: null,
  playTimeSec: 0
})

const store: JsonStore<Profile[]> = new JsonStore<Profile[]>('profiles.json', () =>
  store.set([
    seed('26.2', 'Klare Sicht über die Gipfel. Bereit für die nächste Welt.', 'campfire', 0),
    seed('26.1.2', 'Ruhige Küste, tiefes Wasser, alles noch unentdeckt.', 'bridge', 1),
    seed('1.21.11', CITY_TEXT, 'city', 2)
  ])
)
const sessions = new JsonStore<PlaySession[]>('sessions.json', () => [])

/** Bis 1.2.0 mitgelieferte Bilder und ihr Ersatz. */
const REPLACED_IMAGES: Record<string, string> = {
  'preset:dawn': 'preset:campfire', 'preset:coast': 'preset:bridge', 'preset:frost': 'preset:city',
  'preset:forest': 'preset:bamboo', 'preset:ember': 'preset:dropper', 'preset:mesa': 'preset:autumn'
}
const OLD_FROST_TEXT = 'Eine lange Nacht im Schnee. Halte die Fackeln bereit.'

export const listProfiles = (): Profile[] =>
  store.get().map((p) => ({
    ...p,
    image: REPLACED_IMAGES[p.image] ?? p.image,
    subtitle: p.image === 'preset:frost' && p.subtitle === OLD_FROST_TEXT ? CITY_TEXT : p.subtitle
  }))

export function getProfile(id: string): Profile {
  const profile = listProfiles().find((p) => p.id === id)
  if (!profile) throw new Error('Dieses Profil gibt es nicht mehr.')
  return profile
}

export function gameDirOf(profile: Profile): string {
  const dir = profile.gameDir ?? join(paths.instances, profile.id)
  mkdirSync(dir, { recursive: true })
  return dir
}

function sanitize(input: ProfileInput): ProfileInput {
  const name = String(input.name).trim().slice(0, 60)
  if (!name) throw new Error('Das Profil braucht einen Namen.')
  if (!input.mcVersion) throw new Error('Bitte wähle eine Minecraft-Version.')
  if (input.gameDir && !isAbsolute(input.gameDir)) throw new Error('Der Spielordner muss ein vollständiger Pfad sein.')
  if (!/^(preset:[a-z]+|file:[\w-]+\.\w+)$/.test(input.image)) throw new Error('Ungültiges Profilbild.')
  return {
    name,
    subtitle: String(input.subtitle).trim().slice(0, 140),
    mcVersion: String(input.mcVersion),
    loader: input.loader === 'fabric' ? 'fabric' : 'vanilla',
    fabricVersion: input.loader === 'fabric' ? (input.fabricVersion ?? null) : null,
    ramMb: input.ramMb === null ? null : clampRam(Number(input.ramMb) || 2048),
    image: input.image,
    gameDir: input.gameDir || null,
    jvmArgs: String(input.jvmArgs ?? '').trim()
  }
}

export function createProfile(input: ProfileInput): Profile {
  const profile: Profile = { ...sanitize(input), id: randomUUID(), createdAt: Date.now(), lastPlayed: null, playTimeSec: 0 }
  store.set([...listProfiles(), profile])
  return profile
}

function patch(id: string, change: Partial<Profile>): Profile {
  const next = { ...getProfile(id), ...change }
  store.set(listProfiles().map((p) => (p.id === id ? next : p)))
  return next
}

export const updateProfile = (id: string, input: ProfileInput): Profile => patch(id, sanitize(input))

export const deleteProfile = (id: string): void => void store.set(listProfiles().filter((p) => p.id !== id))

export function recordSession(session: PlaySession): void {
  sessions.set([...sessions.get(), session].slice(-MAX_SESSIONS))
  const profile = listProfiles().find((p) => p.id === session.profileId)
  if (profile) {
    patch(profile.id, { lastPlayed: session.start, playTimeSec: profile.playTimeSec + session.durationSec })
  }
}

export const listSessions = (): PlaySession[] => sessions.get()
