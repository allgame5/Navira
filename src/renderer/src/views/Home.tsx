import { Grip, Play, SlidersHorizontal, Square } from 'lucide-react'
import { useRef, type WheelEvent } from 'react'
import { t } from '../../../shared/i18n.ts'
import { LOADER_NAMES } from '../../../shared/types.ts'
import { ProgressCard } from '../components/ProgressCard.tsx'
import { Button } from '../components/ui.tsx'
import { imageUrl } from '../images.ts'
import { api, homeProfiles, launchProfile, openDialog, selectProfile, setView, useActiveProfile, useStore } from '../store.ts'
import { usePageWheel } from '../wheel.ts'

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
  const cards = useRef<HTMLDivElement>(null)
  const pageWheel = usePageWheel('down', () => setView('instances'))

  const wheel = (e: WheelEvent): void => {
    const row = cards.current
    // Passen nicht alle Karten nebeneinander, blättert das Mausrad über ihnen seitlich.
    if (row?.contains(e.target as Node) && row.scrollWidth > row.clientWidth + 1) {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) row.scrollLeft += e.deltaY
    } else pageWheel(e)
  }

  return (
    <div className="flex h-full flex-col px-11 pb-9" onWheel={wheel}>
      <section className="flex min-h-0 flex-1 flex-col justify-center">
        {active ? (
          <div key={active.id} className="animate-rise max-w-2xl">
            <h1 className="text-[clamp(2.75rem,4.4vw,4.25rem)] leading-tight font-bold tracking-[-0.03em] text-balance drop-shadow-lg">{active.name}</h1>
            <p className="mt-1 max-w-lg leading-relaxed font-medium text-ink/75 drop-shadow">
              {active.subtitle || `Minecraft ${active.mcVersion} · ${LOADER_NAMES[active.loader]}`}
            </p>
            <div className="mt-4 flex items-center gap-2.5">
              {status === 'running' ? (
                <Button className="h-11 px-6!" onClick={() => api.stopGame(active.id)}><Square size={14} fill="currentColor" /> {t('Beenden')}</Button>
              ) : (
                <Button variant="primary" className="h-11 px-7! text-[1rem]!" disabled={busy} onClick={() => launchProfile(active)}>
                  <Play size={16} fill="currentColor" /> {status === 'preparing' ? t('Startet …') : 'Launch'}
                </Button>
              )}
              <button
                type="button"
                aria-label={t('Instanz bearbeiten')}
                title={t('Instanz bearbeiten')}
                onClick={() => openDialog({ type: 'profile', profile: active })}
                className="grid size-11 place-items-center rounded-lg transition hover:bg-white/12"
              >
                <SlidersHorizontal size={19} />
              </button>
            </div>
          </div>
        ) : (
          <div className="max-w-lg">
            <h1 className="text-5xl font-bold tracking-[-0.03em]">{t('Noch keine Favoriten')}</h1>
            <p className="mt-3 text-ink/80">{t('Markiere eine Instanz mit dem Stern, dann startest du sie direkt von hier.')}</p>
            <Button variant="primary" className="mt-6" onClick={() => setView('instances')}>{t('Instanzen öffnen')}</Button>
          </div>
        )}
      </section>

      {progress && <ProgressCard progress={progress} className="animate-rise mb-4 w-full max-w-md" />}

      <section aria-label={t('Schnellstart')} className="@container flex h-[clamp(8.5rem,24vh,13rem)] shrink-0 gap-5">
        <div ref={cards} className="-m-1 flex min-w-0 gap-5 overflow-x-auto p-1 [scrollbar-width:none]">
          {shown.map((p) => {
            const current = p.id === active?.id
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={current}
                onClick={() => selectProfile(p.id)}
                onDoubleClick={() => openDialog({ type: 'profile', profile: p })}
                className={`card group w-[clamp(12.5rem,calc((100cqw-11rem)/4),20rem)] shrink-0 ${current ? 'card-active' : ''}`}
              >
                <img src={imageUrl(p.image)} alt="" className="absolute inset-0 size-full object-cover transition duration-500 group-hover:scale-105" />
                <span className="absolute inset-0 bg-linear-to-t from-[#070a10]/85 via-[#070a10]/15 to-transparent" />
                {games[p.id]?.status === 'running' && <span className="absolute top-3 left-3 rounded-md bg-black/65 px-2 py-1 text-xs font-semibold text-ok">{t('Läuft')}</span>}
                <span className="absolute inset-x-5 bottom-4 truncate text-[clamp(1.1rem,1.9vw,1.85rem)] leading-tight font-semibold">{p.name}</span>
              </button>
            )
          })}
        </div>
        <button
          type="button"
          aria-label={t('Alle Instanzen')}
          title={t('Alle Instanzen')}
          onClick={() => setView('instances')}
          className="grid w-[clamp(4rem,6.4vw,6rem)] shrink-0 place-items-center rounded-xl border border-white/10 bg-white/12 backdrop-blur-md transition hover:bg-white/20"
        >
          <Grip size={34} />
        </button>
      </section>
    </div>
  )
}
