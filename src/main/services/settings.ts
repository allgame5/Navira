import os from 'node:os'
import { setLanguage } from '../../shared/i18n.ts'
import { parseServer } from '../../shared/server.ts'
import type { Settings } from '../../shared/types.ts'
import { JsonStore } from '../core/store.ts'

export const totalRamMb = (): number => Math.floor(os.totalmem() / 1024 / 1024)

/** Ab 16 GB (Windows meldet etwas weniger) bekommt das Spiel mehr, darunter braucht das System den Rest. */
const defaultRamMb = (): number => (totalRamMb() >= 15_000 ? 6144 : Math.min(4096, Math.floor(totalRamMb() / 2)))

const defaults = (): Settings => ({
  ramMb: defaultRamMb(),
  javaPath: null,
  msClientId: '',
  width: 1280,
  height: 720,
  fullscreen: false,
  minimizeOnLaunch: true,
  discordPresence: true,
  showSnapshots: false,
  language: new Intl.NumberFormat().resolvedOptions().locale.startsWith('de') ? 'de' : 'en',
  socials: true,
  sharedOptions: true,
  sharedServers: true,
  sharedPacks: true,
  joinServer: false,
  serverAddress: '',
  lastServer: '',
  activeProfileId: null,
  lastSeenRelease: null,
  setupDone: false,
  nowPlaying: true,
  uiSounds: true,
  discordUser: null
})

const store = new JsonStore<Settings>('settings.json', defaults)

export const clampRam = (mb: number): number => Math.round(Math.min(Math.max(mb, 1024), totalRamMb()))

export function getSettings(): Settings {
  const saved: Partial<Settings> = store.get()
  // Wer den Launcher schon vor der Einrichtungshilfe benutzt hat, braucht sie nicht mehr.
  return { ...defaults(), ...saved, setupDone: saved.setupDone ?? true }
}

export function updateSettings(patch: Partial<Settings>): Settings {
  const base = defaults()
  const next = getSettings()
  for (const key of Object.keys(base) as (keyof Settings)[]) {
    if (patch[key] !== undefined) Object.assign(next, { [key]: patch[key] })
  }
  next.ramMb = clampRam(Number(next.ramMb) || base.ramMb)
  next.width = Math.max(640, Math.round(Number(next.width) || base.width))
  next.height = Math.max(480, Math.round(Number(next.height) || base.height))
  if (next.language !== 'en') next.language = 'de'
  setLanguage(next.language)
  for (const key of ['serverAddress', 'lastServer'] as const) next[key] = parseServer(String(next[key]))?.address ?? ''
  next.msClientId = String(next.msClientId).trim()
  return store.set(next)
}
