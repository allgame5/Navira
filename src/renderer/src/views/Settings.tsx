import { useEffect, useState, type ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { THEMES, APP_NAME, type Theme } from '../../../shared/brand.ts'
import type { JavaInstall, Settings, UpdateState } from '../../../shared/types.ts'
import { Avatar, Button, Field, Page, Segmented, Toggle } from '../components/ui.tsx'
import { RamSlider } from '../components/ProfileDialog.tsx'
import { SyncSettings } from '../components/SyncSettings.tsx'
import { api, attempt, chooseTheme, openDialog, saveSettings, setView, useStore } from '../store.ts'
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

const THEME_NAMES: Record<Theme, () => string> = {
  winter: () => t('Winter'), autumn: () => t('Herbst'), bamboo: () => t('Bambus'), coral: () => t('Koralle'), city: () => t('Tiefe Stadt')
}

function ThemePicker() {
  const current = useStore((s) => s.theme)
  return (
    <div>
      <span className="mb-2.5 block text-sm font-semibold">{t('Design')}</span>
      <div role="group" aria-label={t('Design')} className="flex gap-3">
        {(Object.keys(THEMES) as Theme[]).map((a) => (
          <button
            key={a}
            type="button"
            aria-label={THEME_NAMES[a]()}
            aria-pressed={a === current}
            title={THEME_NAMES[a]()}
            onClick={() => chooseTheme(a)}
            className={`size-8 rounded-full transition ${a === current ? 'ring-2 ring-ink ring-offset-2 ring-offset-panel' : 'opacity-75 hover:opacity-100'}`}
            style={{ background: THEMES[a][0] }}
          />
        ))}
      </div>
      <p className="mt-2.5 text-xs text-muted">{t('Gilt auch für NaviraMENUS und NaviraSOCIALS in jeder Instanz.')}</p>
    </div>
  )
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
      <div className="min-h-0 flex-1 overflow-y-auto">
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
              <ThemePicker />
              <Toggle label={t('Gleiche Minecraft-Einstellungen überall')} hint={t('Tasten, Grafik und Ton gelten in allen Instanzen. Modpacks und eigene Spielordner behalten ihre.')} checked={settings.sharedOptions} onChange={(sharedOptions) => saveSettings({ sharedOptions })} />
            </Section>
            <Section title="Sprache / Language">
              <Segmented value={settings.language} onChange={(language) => saveSettings({ language })} options={[{ value: 'de', label: 'Deutsch' }, { value: 'en', label: 'English' }]} />
            </Section>
            <Section title="NaviraSocials">
              <Toggle label={t('NaviraSocials im Launcher')} hint={t('Nachrichten deiner Freunde lesen und beantworten. Solange der Launcher offen ist, bist du für sie online.')} checked={settings.socials} onChange={(socials) => saveSettings({ socials })} />
            </Section>
            <Section title={t('Discord')}>
              <Toggle label={t('Discord Rich Presence')} hint={t('Zeigt in deinem Discord-Status, was du gerade spielst.')} checked={settings.discordPresence} onChange={(discordPresence) => saveSettings({ discordPresence })} />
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
              <Button onClick={() => setView('stats')}>{t('Zu Stats')}</Button>
              <p className="text-xs leading-relaxed break-all text-muted select-text">{t('Daten: {0}', system.dataDir)}</p>
            </Section>
          </div>
        </div>
        <p className="mt-6 pb-2 text-center text-xs text-muted">{t('Kein offizielles Minecraft-Produkt. Nicht von Mojang oder Microsoft genehmigt oder mit ihnen verbunden.')}</p>
      </div>
    </Page>
  )
}
