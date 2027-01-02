import { flushSync } from 'react-dom'
import { create } from 'zustand'
import type {
  Account, GameState, SocialsState, LogLine, LoginPhase, McVersion, NaviraOffer, NewsItem, Notice, Profile, Progress, Settings, SyncInfo, SystemInfo, UpdateState, WardrobeState
} from '../../shared/types.ts'
import { THEMES, type Theme } from '../../shared/brand.ts'
import { setLanguage, t } from '../../shared/i18n.ts'
import { serverFor } from '../../shared/server.ts'

export type View = 'home' | 'instances' | 'versions' | 'browse' | 'stats' | 'wardrobe' | 'news' | 'settings'
export type Dialog = { type: 'profile'; profile: Profile | null; mcVersion?: string } | { type: 'login' } | { type: 'import' } | { type: 'server'; profile: Profile } | null

const MAX_LOGS = 5000
const TOAST_MS = 6000

interface State {
  ready: boolean
  view: View
  dialog: Dialog
  /** Einrichtungshilfe über die Einstellungen noch einmal geöffnet */
  setupOpen: boolean
  /** Hier und nicht in der Ansicht, weil ein Sprachwechsel sie neu aufbaut */
  setupStep: number
  profiles: Profile[]
  /** Katalog aus Navira_Instances */
  offers: NaviraOffer[]
  settings: Settings | null
  system: SystemInfo | null
  accounts: Account[]
  /** Ohne Anmeldung unterwegs. Gilt bis zum Beenden, Spielen geht nur mit Konto. */
  guest: boolean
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
  socials: SocialsState | null
  sync: SyncInfo | null
  theme: Theme
  wardrobe: WardrobeState
  /** null = noch nicht geladen */
  news: NewsItem[] | null
  /** Datum der zuletzt gelesenen Meldung. Ist eine neuer, bekommt das Zeichen oben einen Punkt. */
  newsSeen: string
  socialsOpen: boolean
  /** Freund, dessen Verlauf offen ist */
  socialsFriend: string | null
}

const NEWS_SEEN = 'news-seen'
function readNewsSeen(): string {
  try { return localStorage.getItem(NEWS_SEEN) ?? '' } catch { return '' }
}

export const useStore = create<State>(() => ({
  ready: false,
  view: 'home',
  dialog: null,
  setupOpen: false,
  setupStep: 0,
  profiles: [],
  offers: [],
  settings: null,
  system: null,
  accounts: [],
  guest: false,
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
  maximized: false,
  socials: null,
  sync: null,
  theme: 'winter',
  wardrobe: { looks: [], worn: null, capes: [] },
  news: null,
  newsSeen: readNewsSeen(),
  socialsOpen: false,
  socialsFriend: null
}))

const set = useStore.setState
const { api, on } = window.navira
export { api }

let activeTransition: ViewTransition | null = null

/** Zwischen Startseite und Instanzen gleitet die Seite nach oben oder unten, sonst wird überblendet. */
export function setView(view: View): void {
  const from = useStore.getState().view
  const slide = from === 'home' && view === 'instances' ? 'up' : from === 'instances' && view === 'home' ? 'down' : null
  if (!slide || matchMedia('(prefers-reduced-motion: reduce)').matches) return set({ view })
  document.documentElement.dataset.slide = slide
  const transition = (activeTransition = document.startViewTransition(() => flushSync(() => set({ view }))))
  // Ein übersprungener Übergang ist kein Fehler, die Ansicht wechselt trotzdem.
  transition.ready.catch(() => {})
  void transition.finished.finally(() => {
    // Bei schnellen Klicks läuft schon der nächste Übergang und braucht seine Richtung noch.
    if (activeTransition === transition) delete document.documentElement.dataset.slide
  })
}
export const openDialog = (dialog: Dialog): void => set({ dialog })

export const dismissToast = (id: string): void => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))

export const showSocials = (friendId?: string): void => set((s) => ({ socialsOpen: true, socialsFriend: friendId ?? s.socialsFriend }))
export const hideSocials = (): void => set({ socialsOpen: false })

export function pushNotice(notice: Notice): void {
  // Den offenen Verlauf sieht der Nutzer ohnehin.
  const { socialsOpen, socialsFriend } = useStore.getState()
  if (notice.friendId && socialsOpen && socialsFriend === notice.friendId) return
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
    if (!/abgebrochen|cancelled/i.test(body)) pushNotice({ id: crypto.randomUUID(), kind: 'error', title, body, time: Date.now() })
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

export const loadOffers = async (refresh = false): Promise<void> => {
  // Ohne Internet und ohne gespeicherte Liste gibt es eben nichts zu installieren.
  const offers = await api.listNavira(refresh).catch(() => null)
  if (offers) set({ offers })
}

export function markNewsSeen(): void {
  const newest = useStore.getState().news?.find((n) => n.source !== 'snapshot')?.date
  if (!newest) return
  try { localStorage.setItem(NEWS_SEEN, newest) } catch { /* Der Punkt kommt dann beim nächsten Start wieder. */ }
  set({ newsSeen: newest })
}

export const loadNews = async (refresh = false): Promise<void> => set({ news: await api.listNews(refresh) })

export const installOffer = (offer: NaviraOffer): Promise<boolean> =>
  attempt(t('{0} nicht installiert', offer.name), async () => selectProfile((await api.installNavira(offer.id)).id))

function applyLanguage(settings: Settings): void {
  setLanguage(settings.language)
  document.documentElement.lang = settings.language
}

function applyTheme(theme: Theme): void {
  const [area, hover, bright] = THEMES[theme]
  const { style } = document.documentElement
  style.setProperty('--color-accent', area)
  style.setProperty('--color-accent-hover', hover)
  style.setProperty('--color-accent-bright', bright)
  set({ theme })
}

export const chooseTheme = (theme: Theme): Promise<boolean> => attempt(t('Design nicht gespeichert'), () => api.setTheme(theme))

export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  await attempt(t('Einstellung nicht gespeichert'), async () => {
    const settings = await api.updateSettings(patch)
    applyLanguage(settings)
    set({ settings })
  })
}

export async function finishSetup(): Promise<void> {
  await saveSettings({ setupDone: true })
  set({ setupOpen: false, setupStep: 0, view: 'home' })
}

export const useActiveProfile = (): Profile | undefined =>
  useStore((s) => s.profiles.find((p) => p.id === s.settings?.activeProfileId) ?? s.profiles[0])

/** Server, dem Launch bei dieser Instanz gleich beitritt, sonst leer */
export const useServer = (profile: Profile | undefined): string => useStore((s) => (profile && s.settings ? serverFor(profile, s.settings) : ''))

/** Die neueste von Navira veröffentlichte Instanz */
export const latestNavira = (profiles: Profile[]): Profile | undefined =>
  profiles.filter((p) => p.navira).sort((a, b) => b.navira!.published.localeCompare(a.navira!.published))[0]

/** Startseite: die neueste Navira-Instanz, danach die Favoriten */
export function homeProfiles(profiles: Profile[]): Profile[] {
  const latest = latestNavira(profiles)
  return [...(latest ? [latest] : []), ...profiles.filter((p) => p.favorite && p.id !== latest?.id)]
}

export const selectProfile = (id: string): Promise<void> => {
  // Sofort umschalten, gespeichert wird im Hintergrund.
  set((s) => ({ settings: s.settings && { ...s.settings, activeProfileId: id } }))
  return saveSettings({ activeProfileId: id })
}

/** Ohne Anmeldung öffnet sich statt des Spiels die Anmeldung. server: nur für diesen Start, leer = Hauptmenü */
export async function launchProfile(profile: Profile, server?: string): Promise<boolean> {
  if (!isSignedIn(useStore.getState().accounts)) {
    openDialog({ type: 'login' })
    return false
  }
  return attempt(t('{0} startet nicht', profile.name), () => api.launch(profile.id, server))
}

/** Angemeldet heißt: ein aktiver Account, dessen Anmeldung nicht abgelaufen ist. */
const isSignedIn = (accounts: Account[]): boolean => accounts.some((a) => a.active && !a.loginError)
export const useSignedIn = (): boolean => useStore((s) => isSignedIn(s.accounts))

export async function init(): Promise<void> {
  on('progress', (progress) => set({ progress }))
  on('gameState', (state) => {
    set((s) => ({ games: { ...s.games, [state.key]: state } }))
    if (state.status === 'preparing') return
    void loadVersions()
    void loadOffers()
  })
  on('logs', (batch) => set((s) => ({ logs: [...s.logs, ...batch].slice(-MAX_LOGS) })))
  on('notice', pushNotice)
  on('accounts', (accounts) =>
    // Nach dem Abmelden beginnt die nächste Sitzung wieder auf der Startseite.
    set((s) => isSignedIn(accounts) ? { accounts, guest: false } : s.guest ? { accounts } : { accounts, view: 'home', dialog: null, socialsOpen: false, socialsFriend: null })
  )
  on('loginPhase', (loginPhase) => set({ loginPhase }))
  on('update', (update) => set({ update }))
  on('profiles', (profiles) => {
    set({ profiles })
    void loadOffers()
  })
  on('navira', (offers) => set({ offers }))
  on('socials', (socials) => set({ socials }))
  on('sync', (sync) => set({ sync }))
  on('settings', (settings) => {
    applyLanguage(settings)
    set({ settings })
  })
  on('theme', applyTheme)
  on('wardrobe', (wardrobe) => set({ wardrobe }))
  on('maximized', (maximized) => set({ maximized }))

  await attempt(t('Launcher konnte nicht vollständig laden'), async () => {
    const [profiles, settings, system, accounts, games, logs, update, socials, sync, theme, wardrobe] = await Promise.all([
      api.listProfiles(), api.getSettings(), api.getSystemInfo(), api.listAccounts(), api.getGameStates(), api.getLogs(), api.getUpdateState(), api.getSocials(), api.getSync(), api.getTheme(), api.getWardrobe()
    ])
    applyLanguage(settings)
    applyTheme(theme)
    // Während des Ladens können schon Zeilen per Ereignis angekommen sein.
    const known = new Set(logs.map((l) => l.id))
    set((s) => ({ profiles, settings, system, accounts, update, socials, sync, wardrobe, logs: [...logs, ...s.logs.filter((l) => !known.has(l.id))], games: Object.fromEntries(games.map((g) => [g.key, g])) }))
  })
  set({ ready: true })
  void api.rendererReady()
  // Ohne Internet bleiben die News leer, das ist beim Start kein Fehler.
  await Promise.all([loadVersions(), loadOffers(), loadNews().catch(() => {})])
}
