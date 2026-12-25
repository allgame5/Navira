import { useEffect, useState, type ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { APP_NAME } from '../../../shared/brand.ts'
import type { JavaInstall, Settings, UpdateState } from '../../../shared/types.ts'
import { Avatar, Button, Field, Page, Toggle } from '../components/ui.tsx'
import { RamSlider } from '../components/ProfileDialog.tsx'
import { api, attempt, openDialog, saveSettings, setView, useStore } from '../store.ts'

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="glass space-y-5 rounded-3xl p-6">
    <h2 className="font-bold">{title}</h2>
    {children}
  </section>
)

function updateText(u: UpdateState | null): string {
  if (u?.status === 'checking') return 'Suche läuft…'
  if (u?.status === 'downloading') return `Version ${u.version} wird geladen: ${Math.floor(u.percent)} %`
  if (u?.status === 'ready') return `Version ${u.version} ist bereit zur Installation.`
  if (u?.status === 'available') return `Version ${u.version} ist verfügbar.`
  return u?.message ?? 'Noch nicht geprüft.'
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
    void attempt('Java-Suche fehlgeschlagen', async () => setJavas(await api.listJava()))
  }, [])
  if (!settings || !draft || !system) return null

  const edit = (patch: Partial<Settings>): void => setDraft({ ...draft, ...patch })
  const commit = (key: keyof Settings) => (): void => {
    if (draft[key] !== settings[key]) void saveSettings({ [key]: draft[key] })
  }
  const customJava = settings.javaPath && !javas?.some((j) => j.path === settings.javaPath)

  return (
    <Page title="Einstellungen">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid grid-cols-2 items-start gap-4">
          <div className="space-y-4">
            <Section title="Java und Speicher">
              <div>
                <span className="mb-3 block text-sm font-semibold">RAM-Limit</span>
                <RamSlider value={draft.ramMb} total={system.totalRamMb} onChange={(ramMb) => edit({ ramMb })} onCommit={commit('ramMb')} />
                <p className="mt-2 text-xs text-muted">Gilt für alle Profile ohne eigenes Limit. Ohne viele Mods reichen meist 4 GB.</p>
              </div>
              <Field label="Java" hint="Automatisch nutzt eine passende Installation oder lädt die offizielle Laufzeit von Mojang. Eine feste Auswahl gilt für alle Profile.">
                <select className="field" value={settings.javaPath ?? ''} onChange={(e) => saveSettings({ javaPath: e.target.value || null })}>
                  <option value="">Automatisch (empfohlen)</option>
                  {customJava && <option value={settings.javaPath!}>{settings.javaPath}</option>}
                  {javas?.map((j) => <option key={j.path} value={j.path}>Java {j.major} ({j.version}) · {j.path}</option>)}
                </select>
              </Field>
              <Button onClick={() => attempt('Java nicht übernommen', async () => { const java = await api.pickJava(); if (java) await saveSettings({ javaPath: java.path }) })}>Java-Datei wählen</Button>
            </Section>
            <Section title="Spielfenster">
              <Toggle label="Vollbild" checked={settings.fullscreen} onChange={(fullscreen) => saveSettings({ fullscreen })} />
              {!settings.fullscreen && (
                <div className="grid grid-cols-2 gap-4">
                  <Field label="Breite"><input type="number" min={640} className="field" value={draft.width} onChange={(e) => edit({ width: Number(e.target.value) })} onBlur={commit('width')} /></Field>
                  <Field label="Höhe"><input type="number" min={480} className="field" value={draft.height} onChange={(e) => edit({ height: Number(e.target.value) })} onBlur={commit('height')} /></Field>
                </div>
              )}
              <Toggle label="Launcher beim Start minimieren" checked={settings.minimizeOnLaunch} onChange={(minimizeOnLaunch) => saveSettings({ minimizeOnLaunch })} />
            </Section>
          </div>
          <div className="space-y-4">
            <Section title="Account">
              {accounts.map((a) => (
                <div key={a.uuid} className="flex items-center gap-3">
                  <Avatar account={a} size={36} />
                  <span className="flex-1 truncate text-sm font-semibold">{a.name}{a.active && <span className="font-normal text-muted"> · aktiv</span>}</span>
                  <Button onClick={() => attempt('Abmelden fehlgeschlagen', () => api.removeAccount(a.uuid))}>Abmelden</Button>
                </div>
              ))}
              <Button onClick={() => openDialog({ type: 'login' })}>Weiteren Account hinzufügen</Button>
              <Field label="Microsoft-Client-ID" hint={system.builtInClientId ? 'Leer lassen, um die mitgelieferte ID zu nutzen.' : 'ID deiner App-Registrierung bei Microsoft. Die Schritte stehen im README.'}>
                <input className="field font-mono" spellCheck={false} value={draft.msClientId} placeholder="00000000-0000-0000-0000-000000000000" onChange={(e) => edit({ msClientId: e.target.value })} onBlur={commit('msClientId')} />
              </Field>
            </Section>
            <Section title="Discord">
              <Toggle label="Discord Rich Presence" hint="Zeigt in deinem Discord-Status, was du gerade spielst." checked={settings.discordPresence} onChange={(discordPresence) => saveSettings({ discordPresence })} />
            </Section>
            <Section title="Updates">
              <div className="flex items-center gap-4">
                <p className="min-w-0 flex-1 text-sm" role="status">
                  <b>{APP_NAME} {system.appVersion}</b>
                  <span className={`mt-0.5 block text-xs leading-relaxed ${update?.status === 'error' ? 'text-danger' : 'text-muted'}`}>{updateText(update)}</span>
                </p>
                <Button
                  disabled={update?.status === 'checking' || update?.status === 'downloading'}
                  onClick={() => { useStore.setState({ dismissedUpdate: null }); void attempt('Suche nicht möglich', () => api.checkForUpdate()) }}
                >
                  <RefreshCw size={16} className={update?.status === 'checking' ? 'animate-spin' : ''} /> Nach Updates suchen
                </Button>
              </div>
            </Section>
            <Section title="Diagnose">
              <p className="text-sm leading-relaxed text-muted">Live-Ausgabe und Absturzberichte findest du unter Stats.</p>
              <Button onClick={() => setView('stats')}>Zu Stats</Button>
              <p className="text-xs leading-relaxed break-all text-muted select-text">Daten: {system.dataDir}</p>
            </Section>
          </div>
        </div>
        <p className="mt-6 pb-2 text-center text-xs text-muted">Kein offizielles Minecraft-Produkt. Nicht von Mojang oder Microsoft genehmigt oder mit ihnen verbunden.</p>
      </div>
    </Page>
  )
}
