import { ArrowLeft, ArrowRight, Check, Download, Package, Play, Star } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { APP_NAME } from '../../../shared/brand.ts'
import { t } from '../../../shared/i18n.ts'
import type { Settings } from '../../../shared/types.ts'
import { ImportList } from '../components/Import.tsx'
import { LanguagePicker } from '../components/LanguagePicker.tsx'
import { Logo } from '../components/Logo.tsx'
import { RamSlider } from '../components/ProfileDialog.tsx'
import { ProgressCard } from '../components/ProgressCard.tsx'
import { SyncSettings } from '../components/SyncSettings.tsx'
import { ThemePicker } from '../components/ThemePicker.tsx'
import { Button } from '../components/ui.tsx'
import { WindowControls } from '../components/WindowControls.tsx'
import { imageUrl } from '../images.ts'
import { finishSetup, installOffer, saveSettings, useSignedIn, useStore } from '../store.ts'

const OFFERS = 6

function Look() {
  return (
    <div className="space-y-6">
      <div>
        <span className="mb-2.5 block text-sm font-semibold">Sprache / Language</span>
        <LanguagePicker />
      </div>
      <ThemePicker />
    </div>
  )
}

function PlayStep() {
  const offers = useStore((s) => s.offers)
  const system = useStore((s) => s.system)
  const settings = useStore((s) => s.settings)
  const progress = useStore((s) => s.progress)
  const busy = useStore((s) => Object.values(s.games).some((g) => g.status === 'preparing'))
  const [chosen, setChosen] = useState<string | null>(null)
  const [ram, setRam] = useState(settings?.ramMb ?? 4096)
  const listed = offers.slice(0, OFFERS)
  const offer = listed.find((o) => o.id === chosen) ?? listed[0]
  return (
    <div className="space-y-5">
      {offer ? (
        <>
          <div role="group" aria-label={t('Minecraft-Version')} className="grid grid-cols-3 gap-3 p-px">
            {listed.map((o) => (
              <button key={o.id} type="button" aria-pressed={o === offer} onClick={() => setChosen(o.id)} className={`card h-20 ${o === offer ? 'card-active' : ''}`}>
                <img src={imageUrl(o.image)} alt="" className="absolute inset-0 size-full object-cover opacity-55" />
                <span className="absolute inset-x-3 bottom-2.5 flex items-center justify-between gap-2 text-sm font-bold">
                  <span className="truncate">{o.mcVersion}</span>
                  {o.profileId && <Check size={16} className="shrink-0 text-ok" aria-label={t('Installiert')} />}
                </span>
              </button>
            ))}
          </div>
          {progress ? <ProgressCard progress={progress} /> : (
            <div className="flex items-center justify-between gap-4">
              <p className="min-w-0 text-xs leading-relaxed text-muted">{offer.subtitle}</p>
              {offer.profileId
                ? <span className="flex h-10 shrink-0 items-center gap-2 text-sm font-semibold text-ok"><Check size={16} /> {t('Installiert')}</span>
                : <Button variant="primary" className="shrink-0" disabled={busy} onClick={() => installOffer(offer)}><Download size={16} /> {t('{0} installieren', offer.name)}</Button>}
            </div>
          )}
        </>
      ) : <p className="text-sm text-muted">{t('Die Liste der Navira-Instanzen ist gerade nicht erreichbar. Du findest sie später unter Instanzen.')}</p>}
      {system && (
        <div>
          <span className="mb-3 block text-sm font-semibold">{t('Arbeitsspeicher für Minecraft')}</span>
          <RamSlider value={ram} total={system.totalRamMb} onChange={setRam} onCommit={() => { if (ram !== settings?.ramMb) void saveSettings({ ramMb: ram } satisfies Partial<Settings>) }} />
          <p className="mt-2 text-xs text-muted">{t('Der Vorschlag passt zu deinem PC. Ändern kannst du ihn jederzeit in den Einstellungen.')}</p>
        </div>
      )}
    </div>
  )
}

function Tips() {
  const tips = [
    [Play, t('Spielen'), t('Wähle auf der Startseite eine Instanz und drücke Launch. Beim ersten Mal lädt Minecraft noch.')],
    [Package, t('Mods und Packs'), t('Unter Browse findest du Mods, Shader und Modpacks von Modrinth.')],
    [Star, t('Favoriten'), t('Markiere Instanzen mit dem Stern, dann stehen sie auf der Startseite.')]
  ] as const
  return (
    <ul className="space-y-4">
      {tips.map(([Icon, title, text]) => (
        <li key={title} className="flex gap-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent/20 text-accent-bright"><Icon size={18} /></span>
          <div>
            <p className="text-sm font-semibold">{title}</p>
            <p className="mt-0.5 text-sm leading-relaxed text-muted">{text}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}

/** Führt nach der Installation einmal durch das Wichtigste. Jeder Schritt darf übersprungen werden. */
export function Setup() {
  const step = useStore((s) => s.setupStep)
  const signedIn = useSignedIn()
  const syncable = useStore((s) => !!s.sync && s.sync.status !== 'unavailable')
  const busy = useStore((s) => s.progress !== null)
  const steps: { title: string; text: string; content: ReactNode }[] = [
    { title: t('Willkommen beim {0}', APP_NAME), text: t('In einer Minute ist alles eingerichtet. Wie soll der Launcher aussehen?'), content: <Look /> },
    { title: t('Schon woanders gespielt?'), text: t('Übernimm Instanzen aus anderen Launchern, mit Welten und Mods.'), content: <ImportList /> },
    { title: t('Womit möchtest du spielen?'), text: t('Navira-Instanzen bringen Mods für mehr FPS, Shader und Freunde schon mit.'), content: <PlayStep /> },
    ...(signedIn && syncable ? [{ title: t('Mehrere PCs?'), text: t('Sync hält deine Einstellungen überall gleich. Mit nur einem PC brauchst du das nicht.'), content: <SyncSettings /> }] : []),
    { title: t('Alles bereit'), text: t('Drei Dinge, die du wissen solltest:'), content: <Tips /> }
  ]
  const at = Math.min(step, steps.length - 1)
  const last = at === steps.length - 1
  const go = (setupStep: number): void => useStore.setState({ setupStep })
  const { title, text, content } = steps[at]!

  return (
    <div className="flex h-full flex-col">
      <header className="drag flex h-18 shrink-0 items-center justify-between pr-5 pl-9">
        <div className="flex items-center gap-2.5"><Logo /><span className="text-lg font-bold tracking-tight">{APP_NAME}</span></div>
        <div className="no-drag flex items-center gap-1"><WindowControls /></div>
      </header>
      <main className="grid min-h-0 flex-1 place-items-center px-9 pb-9">
        <section aria-label={t('Einrichtung')} className="glass flex max-h-full min-h-[min(30rem,100%)] w-full max-w-2xl flex-col rounded-2xl">
          <ol aria-label={t('Schritt {0} von {1}', at + 1, steps.length)} className="flex shrink-0 gap-2 px-8 pt-7">
            {steps.map((s, i) => <li key={s.title} aria-current={i === at ? 'step' : undefined} className={`h-1 flex-1 rounded-full transition-colors ${i <= at ? 'bg-accent-bright' : 'bg-white/12'}`} />)}
          </ol>
          <div key={at} className="animate-fade min-h-0 flex-1 overflow-y-auto pt-6 pr-5.5 pb-7 pl-8 [scrollbar-gutter:stable]">
            <h1 className="text-2xl font-bold tracking-tight text-balance">{title}</h1>
            <p className="mt-1.5 mb-6 text-sm leading-relaxed text-muted">{text}</p>
            {content}
          </div>
          <footer className="flex shrink-0 items-center gap-2 border-t border-white/8 px-8 py-4">
            {at > 0 && <Button onClick={() => go(at - 1)}><ArrowLeft size={16} /> {t('Zurück')}</Button>}
            {!last && <Button className={`bg-transparent! text-muted shadow-none! hover:text-ink ${at === 0 ? '-ml-4' : ''}`} onClick={finishSetup}>{t('Einrichtung überspringen')}</Button>}
            <Button variant="primary" className="ml-auto" disabled={busy && at === 1} onClick={() => (last ? finishSetup() : go(at + 1))}>
              {last ? t('Los geht’s') : <>{t('Weiter')} <ArrowRight size={16} /></>}
            </Button>
          </footer>
        </section>
      </main>
    </div>
  )
}
