import { Play, Plus, Settings as Gear, Square } from 'lucide-react'
import { t } from '../../../shared/i18n.ts'
import { LOADER_NAMES } from '../../../shared/types.ts'
import { ProgressCard } from '../components/ProgressCard.tsx'
import { formatDuration } from '../format.ts'
import { imageUrl } from '../images.ts'
import { api, homeProfiles, launchProfile, openDialog, selectProfile, setView, useActiveProfile, useStore } from '../store.ts'
import { Button } from '../components/ui.tsx'

/** Zeigt nur die neueste Instanz von Navira und die Favoriten. Alles andere steht unter „Instanzen“. */
export function Home() {
  const profiles = useStore((s) => s.profiles)
  const progress = useStore((s) => s.progress)
  const games = useStore((s) => s.games)
  const selected = useActiveProfile()
  const shown = homeProfiles(profiles)
  const active = shown.find((p) => p.id === selected?.id) ?? shown[0]
  const status = active ? (games[active.id]?.status ?? 'idle') : 'idle'
  const busy = Object.values(games).some((g) => g.status === 'preparing')

  return (
    <div className="flex h-full flex-col justify-end px-10 pb-6">
      <section>
        {active ? (
          <div key={active.id} className="animate-rise max-w-3xl">
            {active.navira && <p className="mb-3 text-sm font-semibold text-accent-bright drop-shadow">{t('Neu von Navira')}</p>}
            <h1 className="text-6xl leading-none font-extrabold tracking-[-0.045em] text-balance drop-shadow-lg xl:text-7xl">{active.name}</h1>
            <p className="mt-4 max-w-lg text-lg leading-relaxed text-ink/85 drop-shadow">
              {active.subtitle || `Minecraft ${active.mcVersion} · ${LOADER_NAMES[active.loader]}`}
            </p>
            <div className="mt-7 flex items-center gap-3">
              {status === 'running' ? (
                <button type="button" onClick={() => api.stopGame(active.id)} className="glass inline-flex h-14 items-center gap-3 rounded-full px-8 text-lg font-bold transition hover:brightness-125">
                  <Square size={17} fill="currentColor" /> {t('Beenden')}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => launchProfile(active)}
                  className="gloss inline-flex h-14 items-center gap-3 rounded-full bg-accent px-10 text-lg font-bold text-white transition hover:bg-[#3d7dfa] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-60"
                >
                  <Play size={19} fill="currentColor" /> {status === 'preparing' ? t('Startet …') : 'Launch'}
                </button>
              )}
              <button
                type="button"
                aria-label={t('Instanz bearbeiten')}
                title={t('Instanz bearbeiten')}
                onClick={() => openDialog({ type: 'profile', profile: active })}
                className="glass grid size-14 place-items-center rounded-full transition hover:brightness-125"
              >
                <Gear size={21} />
              </button>
              {active.playTimeSec > 0 && <p className="ml-2 text-sm text-ink/75">{t('{0} gespielt', formatDuration(active.playTimeSec))}</p>}
            </div>
          </div>
        ) : (
          <div className="max-w-lg">
            <h1 className="text-5xl font-extrabold tracking-[-0.045em]">{t('Noch keine Favoriten')}</h1>
            <p className="mt-4 text-lg text-ink/85">{t('Markiere eine Instanz mit dem Stern, dann startest du sie direkt von hier.')}</p>
            <Button variant="primary" className="mt-8" onClick={() => setView('instances')}>{t('Instanzen öffnen')}</Button>
          </div>
        )}
      </section>

      <div className="flex min-h-10 items-end py-4">{progress && <ProgressCard progress={progress} className="animate-rise w-full max-w-md" />}</div>

      <section aria-label={t('Schnellstart')} onWheel={(e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY }} className="glass flex w-fit max-w-full gap-1.5 overflow-x-auto rounded-[1.9rem] p-2 [scrollbar-width:none]">
        {shown.map((p) => {
          const current = p.id === active?.id
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={current}
              onClick={() => selectProfile(p.id)}
              onDoubleClick={() => openDialog({ type: 'profile', profile: p })}
              className={`relative flex w-56 shrink-0 items-center gap-3.5 rounded-[1.55rem] p-2 pr-4 text-left transition-colors ${current ? 'pill' : 'hover:bg-white/7'}`}
            >
              <img src={imageUrl(p.image)} alt="" className="h-16 w-20 shrink-0 rounded-[1.2rem] object-cover" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold">{p.name}</span>
                <span className={`mt-0.5 block truncate text-xs ${games[p.id]?.status === 'running' ? 'font-semibold text-ok' : 'text-muted'}`}>
                  {games[p.id]?.status === 'running' ? t('Läuft') : `${p.mcVersion} · ${LOADER_NAMES[p.loader]}`}
                </span>
              </span>
              {current && <span className="absolute bottom-2 left-[6.6rem] h-[3px] w-7 rounded-full bg-accent-bright" />}
            </button>
          )
        })}
        <button type="button" onClick={() => setView('instances')} className="flex h-20 shrink-0 items-center gap-2 rounded-[1.55rem] px-5 text-sm font-semibold text-muted transition-colors hover:bg-white/7 hover:text-ink">
          <Plus size={18} /> {t('Alle Instanzen')}
        </button>
      </section>
    </div>
  )
}
