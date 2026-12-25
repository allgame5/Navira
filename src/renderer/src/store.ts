import { create } from 'zustand'
import type {
  Account, GameState, LogLine, LoginPhase, McVersion, Notice, Profile, Progress, Settings, SystemInfo, UpdateState
} from '../../shared/types.ts'

export type View = 'home' | 'versions' | 'browse' | 'stats' | 'settings'
export type Dialog = { type: 'profile'; profile: Profile | null; mcVersion?: string } | { type: 'login' } | null

const MAX_LOGS = 5000
const TOAST_MS = 6000

interface State {
  ready: boolean
  view: View
  dialog: Dialog
  profiles: Profile[]
  settings: Settings | null
  system: SystemInfo | null
  accounts: Account[]
  loginPhase: LoginPhase
  update: UpdateState | null
  dismissedUpdate: string | null
  versions: McVersion[]
  versionsError: string | null
  progress: Progress | null
  games: Record<string, GameState>
  logs: LogLine[]
  notices: Notice[]
  unread: number
  toasts: Notice[]
  maximized: boolean
}

export const useStore = create<State>(() => ({
  ready: false,
  view: 'home',
  dialog: null,
  profiles: [],
  settings: null,
  system: null,
  accounts: [],
  loginPhase: 'browser',
  update: null,
  dismissedUpdate: null,
  versions: [],
  versionsError: null,
  progress: null,
  games: {},
  logs: [],
  notices: [],
  unread: 0,
  toasts: [],
  maximized: false
}))

const set = useStore.setState
const { api, on } = window.navira
export { api }

export const setView = (view: View): void => set({ view })
export const openDialog = (dialog: Dialog): void => set({ dialog })

export const dismissToast = (id: string): void => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))

export function pushNotice(notice: Notice): void {
  set((s) => ({
    notices: [notice, ...s.notices].slice(0, 50),
    unread: s.unread + 1,
    toasts: [...s.toasts, notice].slice(-3)
  }))
  setTimeout(() => dismissToast(notice.id), TOAST_MS)
}

/** Führt eine Aktion aus und zeigt Fehler als Benachrichtigung. Gibt zurück, ob sie geklappt hat. */
export async function attempt(title: string, action: () => Promise<unknown>): Promise<boolean> {
  try {
    await action()
    return true
  } catch (e) {
    const body = (e as Error).message
    // Selbst abgebrochene Vorgänge sind kein Fehler.
    if (!/abgebrochen/i.test(body)) pushNotice({ id: crypto.randomUUID(), kind: 'error', title, body, time: Date.now() })
    return false
  }
}

export async function loadVersions(refresh = false): Promise<void> {
  try {
    set({ versions: await api.listVersions(refresh), versionsError: null })
  } catch (e) {
    set({ versionsError: (e as Error).message })
  }
}

export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  await attempt('Einstellung nicht gespeichert', async () => set({ settings: await api.updateSettings(patch) }))
}

export const useActiveProfile = (): Profile | undefined =>
  useStore((s) => s.profiles.find((p) => p.id === s.settings?.activeProfileId) ?? s.profiles[0])

export const selectProfile = (id: string): Promise<void> => {
  // Sofort umschalten, gespeichert wird im Hintergrund.
  set((s) => ({ settings: s.settings && { ...s.settings, activeProfileId: id } }))
  return saveSettings({ activeProfileId: id })
}

export const launchProfile = (profile: Profile): Promise<boolean> =>
  attempt(`${profile.name} startet nicht`, () => api.launch(profile.id))

/** Angemeldet heißt: ein aktiver Account, dessen Anmeldung nicht abgelaufen ist. */
export const useSignedIn = (): boolean => useStore((s) => s.accounts.some((a) => a.active && !a.loginError))

export async function init(): Promise<void> {
  on('progress', (progress) => set({ progress }))
  on('gameState', (state) => {
    set((s) => ({ games: { ...s.games, [state.key]: state } }))
    if (state.status !== 'preparing') void loadVersions()
  })
  on('logs', (batch) => set((s) => ({ logs: [...s.logs, ...batch].slice(-MAX_LOGS) })))
  on('notice', pushNotice)
  on('accounts', (accounts) =>
    // Nach dem Abmelden beginnt die nächste Sitzung wieder auf der Startseite.
    set(accounts.some((a) => a.active && !a.loginError) ? { accounts } : { accounts, view: 'home', dialog: null })
  )
  on('loginPhase', (loginPhase) => set({ loginPhase }))
  on('update', (update) => set({ update }))
  on('profiles', (profiles) => set({ profiles }))
  on('maximized', (maximized) => set({ maximized }))

  await attempt('Launcher konnte nicht vollständig laden', async () => {
    const [profiles, settings, system, accounts, games, logs, update] = await Promise.all([
      api.listProfiles(), api.getSettings(), api.getSystemInfo(), api.listAccounts(), api.getGameStates(), api.getLogs(), api.getUpdateState()
    ])
    // Während des Ladens können schon Zeilen per Ereignis angekommen sein.
    const known = new Set(logs.map((l) => l.id))
    set((s) => ({ profiles, settings, system, accounts, update, logs: [...logs, ...s.logs.filter((l) => !known.has(l.id))], games: Object.fromEntries(games.map((g) => [g.key, g])) }))
  })
  set({ ready: true })
  void api.rendererReady()
  await loadVersions()
}
