import { useEffect, useState, type ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { APP_NAME } from '../../../shared/brand.ts'
import type { JavaInstall, Settings, UpdateState } from '../../../shared/types.ts'
import { Avatar, Button, Field, Page, Toggle } from '../components/ui.tsx'
import { RamSlider } from '../components/ProfileDialog.tsx'
import { LanguagePicker } from '../components/LanguagePicker.tsx'
import { SyncSettings } from '../components/SyncSettings.tsx'
import { ServerField } from '../components/ServerDialog.tsx'
import { ThemePicker } from '../components/ThemePicker.tsx'
import { api, attempt, openDialog, saveSettings, setView, useStore } from '../store.ts'
import { t } from '../../../shared/i18n.ts'

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="glass space-y-5 rounded-2xl p-6">
    <h2 className="font-bold">{title}</h2>
    {children}
  </section>
)

function updateText(u: UpdateState | null): string {
  if (u?.status === 'checking') return t('Suche läuft…')
  if (u?.status === 'downloading') return t('Version {0} wird geladen: {1} %', u.version, Math.floor(u.percent))
  if (u?.status === 'ready') return t('Version {0} ist bereit zur Installation.', u.version)
  if (u?.status === 'available') return t('Version {0} ist verfügbar.', u.version)
  return u?.message ?? t('Noch nicht geprüft.')
}

export function SettingsView() {
  const settings = useStore((s) => s.settings)
  const system = useStore((s) => s.system)
  const accounts = useStore((s) => s.accounts)
  const update = useStore((s) => s.update)
  const [draft, setDraft] = useState<Settings | null>(settings)
  const [javas, setJavas] = useState<JavaInstall[] | null>(null)
  useEffect(() => setDraft(settings), [settings])
  useEffect(() => {
    void attempt(t('Java-Suche fehlgeschlagen'), async () => setJavas(await api.listJava()))
  }, [])
  if (!settings || !draft || !system) return null

  const edit = (patch: Partial<Settings>): void => setDraft({ ...draft, ...patch })
  const commit = (key: keyof Settings) => (): void => {
    if (draft[key] !== settings[key]) void saveSettings({ [key]: draft[key] })
  }
  const customJava = settings.javaPath && !javas?.some((j) => j.path === settings.javaPath)

  return (
    <Page title={t('Einstellungen')}>
      <div className="scroll-page">
        <div className="grid grid-cols-2 items-start gap-4">
          <div className="space-y-4">
            <Section title={t('Java und Speicher')}>
              <div>
                <span className="mb-3 block text-sm font-semibold">{t('RAM-Limit')}</span>
                <RamSlider value={draft.ramMb} total={system.totalRamMb} onChange={(ramMb) => edit({ ramMb })} onCommit={commit('ramMb')} />
                <p className="mt-2 text-xs text-muted">{t('Gilt für alle Instanzen ohne eigenes Limit. Ohne viele Mods reichen meist 4 GB.')}</p>
              </div>
              <Field label="Java" hint={t('Automatisch nutzt eine passende Installation oder lädt die offizielle Laufzeit von Mojang. Eine feste Auswahl gilt für alle Instanzen.')}>
                <select className="field" value={settings.javaPath ?? ''} onChange={(e) => saveSettings({ javaPath: e.target.value || null })}>
                  <option value="">{t('Automatisch (empfohlen)')}</option>
                  {customJava && <option value={settings.javaPath!}>{settings.javaPath}</option>}
                  {javas?.map((j) => <option key={j.path} value={j.path}>Java {j.major} ({j.version}) · {j.path}</option>)}
                </select>
              </Field>
              <Button onClick={() => attempt(t('Java nicht übernommen'), async () => { const java = await api.pickJava(); if (java) await saveSettings({ javaPath: java.path }) })}>{t('Java-Datei wählen')}</Button>
            </Section>
            <Section title={t('Spielfenster')}>
              <Toggle label={t('Vollbild')} checked={settings.fullscreen} onChange={(fullscreen) => saveSettings({ fullscreen })} />
              {!settings.fullscreen && (
                <div className="grid grid-cols-2 gap-4">
                  <Field label={t('Breite')}><input type="number" min={640} className="field" value={draft.width} onChange={(e) => edit({ width: Number(e.target.value) })} onBlur={commit('width')} /></Field>
                  <Field label={t('Höhe')}><input type="number" min={480} className="field" value={draft.height} onChange={(e) => edit({ height: Number(e.target.value) })} onBlur={commit('height')} /></Field>
                </div>
              )}
              <Toggle label={t('Launcher beim Start minimieren')} checked={settings.minimizeOnLaunch} onChange={(minimizeOnLaunch) => saveSettings({ minimizeOnLaunch })} />
            </Section>
            <Section title={t('Server')}>
              <Toggle label={t('Direkt einem Server beitreten')} hint={t('Launch überspringt das Hauptmenü. Jede Instanz kann etwas anderes festlegen.')} checked={settings.joinServer} onChange={(joinServer) => saveSettings({ joinServer })} />
              {settings.joinServer && <ServerField label={t('Serveradresse')} hint={t('Leer führt weiter ins Hauptmenü. Geht ab Minecraft 1.6.')} value={settings.serverAddress} profileId={null} onCommit={(serverAddress) => saveSettings({ serverAddress })} />}
            </Section>
            <Section title={t('Umzug und Hilfe')}>
              <p className="text-sm leading-relaxed text-muted">{t('Hol Instanzen aus anderen Launchern herüber oder geh die Einrichtung noch einmal durch.')}</p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => openDialog({ type: 'import' })}>{t('Aus anderen Launchern übernehmen')}</Button>
                <Button onClick={() => useStore.setState({ setupOpen: true, setupStep: 0 })}>{t('Einrichtung öffnen')}</Button>
              </div>
            </Section>
            <Section title={t('Updates')}>
              <div className="flex items-center gap-4">
                <p className="min-w-0 flex-1 text-sm" role="status">
                  <b>{APP_NAME} {system.appVersion}</b>
                  <span className={`mt-0.5 block text-xs leading-relaxed ${update?.status === 'error' ? 'text-danger' : 'text-muted'}`}>{updateText(update)}</span>
                </p>
                <Button
                  disabled={update?.status === 'checking' || update?.status === 'downloading'}
                  onClick={() => { useStore.setState({ dismissedUpdate: null }); void attempt(t('Suche nicht möglich'), () => api.checkForUpdate()) }}
                >
                  <RefreshCw size={16} className={update?.status === 'checking' ? 'animate-spin' : ''} />{t('Nach Updates suchen')}
                </Button>
              </div>
            </Section>
            <Section title={t('Diagnose')}>
              <p className="text-sm leading-relaxed text-muted">{t('Live-Ausgabe und Absturzberichte findest du unter Stats.')}</p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => setView('stats')}>{t('Zu Stats')}</Button>
                <Button onClick={() => attempt(t('Ordner nicht geöffnet'), () => api.openSharedFolder())}>{t('Gemeinsamen Ordner öffnen')}</Button>
              </div>
              <p className="text-xs leading-relaxed break-all text-muted select-text">{t('Daten: {0}', system.dataDir)}</p>
            </Section>
          </div>
          <div className="space-y-4">
            <Section title={t('Account')}>
              {accounts.map((a) => (
                <div key={a.uuid} className="flex items-center gap-3">
                  <Avatar account={a} size={36} />
                  <span className="flex-1 truncate text-sm font-semibold">{a.name}{a.active && <span className="font-normal text-muted"> · {t('aktiv')}</span>}</span>
                  <Button onClick={() => attempt(t('Abmelden fehlgeschlagen'), () => api.removeAccount(a.uuid))}>{t('Abmelden')}</Button>
                </div>
              ))}
              <Button onClick={() => openDialog({ type: 'login' })}>{accounts.length ? t('Weiteren Account hinzufügen') : t('Anmelden')}</Button>
              <Field label={t('Microsoft-Client-ID')} hint={system.builtInClientId ? t('Leer lassen, um die mitgelieferte ID zu nutzen.') : t('ID deiner App-Registrierung bei Microsoft. Die Schritte stehen im README.')}>
                <input className="field font-mono" spellCheck={false} value={draft.msClientId} placeholder="00000000-0000-0000-0000-000000000000" onChange={(e) => edit({ msClientId: e.target.value })} onBlur={commit('msClientId')} />
              </Field>
            </Section>
            <Section title={t('Sync')}>
              <SyncSettings />
            </Section>
            <Section title={t('In allen Instanzen gleich')}>
              <Toggle label={t('Tasten und Einstellungen')} hint={t('Tastenbelegung, Grafik und Ton. Einmal geändert, gilt es überall.')} checked={settings.sharedOptions} onChange={(sharedOptions) => saveSettings({ sharedOptions })} />
              <Toggle label={t('Serverliste')} hint={t('Ein neuer Server steht beim nächsten Start in jeder Instanz.')} checked={settings.sharedServers} onChange={(sharedServers) => saveSettings({ sharedServers })} />
              <Toggle label={t('Resource Packs und Shader')} hint={t('Liegen in jeder Instanz bereit und belegen nur einmal Platz.')} checked={settings.sharedPacks} onChange={(sharedPacks) => saveSettings({ sharedPacks })} />
              <p className="text-xs leading-relaxed text-muted">{t('Welten und Mods bleiben getrennt. Modpacks machen nur mit, wenn du es in der Instanz einschaltest.')}</p>
            </Section>
            <Section title={t('Aussehen')}>
              <ThemePicker />
              <div>
                <span className="mb-2.5 block text-sm font-semibold">Sprache / Language</span>
                <LanguagePicker />
              </div>
            </Section>
            <Section title="NaviraSocials">
              <Toggle label={t('NaviraSocials im Launcher')} hint={t('Nachrichten deiner Freunde lesen und beantworten. Solange der Launcher offen ist, bist du für sie online.')} checked={settings.socials} onChange={(socials) => saveSettings({ socials })} />
            </Section>
            <Section title={t('Ton und Musik')}>
              <Toggle label={t('Klänge')} hint={t('Beim Klicken und Umschalten.')} checked={settings.uiSounds} onChange={(uiSounds) => saveSettings({ uiSounds })} />
              <Toggle label={t('Musik im Spiel')} hint={t('Navira Menus zeigt in Minecraft, was in Spotify, Browsern und anderen Playern läuft. Wo und wie, stellst du dort unter Optionen → Musik & Geräusche ein. Nichts davon verlässt deinen PC.')} checked={settings.nowPlaying} onChange={(nowPlaying) => saveSettings({ nowPlaying })} />
            </Section>
            <Section title={t('Discord')}>
              {settings.discordUser ? (
                <div className="flex items-center gap-3">
                  {settings.discordUser.avatar
                    ? <img src={settings.discordUser.avatar} alt="" className="size-10 rounded-full" />
                    : <span className="grid size-10 place-items-center rounded-full bg-[#5865f2] font-bold text-white">{settings.discordUser.name[0]}</span>}
                  <p className="min-w-0 flex-1 truncate text-sm font-semibold">{settings.discordUser.name}<span className="block text-xs font-normal text-muted">{t('Verbunden')}</span></p>
                  <Button onClick={() => attempt(t('Discord nicht getrennt'), async () => useStore.setState({ settings: await api.unlinkDiscord() }))}>{t('Trennen')}</Button>
                </div>
              ) : (
                <div>
                  <Button className="bg-[#5865f2]! text-white hover:bg-[#6b77f5]!" onClick={() => attempt(t('Discord nicht verbunden'), async () => useStore.setState({ settings: await api.linkDiscord() }))}>{t('Mit Discord verbinden')}</Button>
                  <p className="mt-2 text-xs leading-relaxed text-muted">{t('Nimmt das Konto, das in Discord auf diesem PC angemeldet ist. Ohne Passwort und ohne Zugriff auf deine Nachrichten.')}</p>
                </div>
              )}
              <Toggle label={t('Discord Rich Presence')} hint={t('Zeigt in deinem Discord-Status, was du gerade spielst.')} checked={settings.discordPresence} onChange={(discordPresence) => saveSettings({ discordPresence })} />
            </Section>
          </div>
        </div>
        <p className="mt-6 text-center text-xs text-muted">{t('Kein offizielles Minecraft-Produkt. Nicht von Mojang oder Microsoft genehmigt oder mit ihnen verbunden.')}</p>
      </div>
    </Page>
  )
}
