import { ArrowRight, Download, Play, Server, Shirt, SlidersHorizontal, Square } from 'lucide-react'
import { useRef, type WheelEvent } from 'react'
import { t } from '../../../shared/i18n.ts'
import { LOADER_NAMES } from '../../../shared/types.ts'
import { NowPlaying } from '../components/NowPlaying.tsx'
import { ProgressCard } from '../components/ProgressCard.tsx'
import { SkinStage } from '../components/SkinStage.tsx'
import { Button } from '../components/ui.tsx'
import { formatDate } from '../format.ts'
import { imageUrl } from '../images.ts'
import { api, homeProfiles, installOffer, launchProfile, openDialog, selectProfile, setView, useActiveProfile, useServer, useStore } from '../store.ts'
import { play } from '../sounds.ts'
import { usePageWheel } from '../wheel.ts'

/** Die eigene Figur. Ein Klick öffnet die Garderobe. */
function Figure() {
  const { looks, worn, capes } = useStore((s) => s.wardrobe)
  const account = useStore((s) => s.accounts.find((a) => a.active))
  const look = looks.find((l) => l.id === worn)
  const skin = look?.image ?? account?.skinUrl
  if (!skin) return null
  return (
    <div className="group/figure animate-fade relative h-full -mx-10 w-[clamp(17rem,27vw,26rem)] shrink-0 max-[1060px]:hidden">
    <SkinStage
      lively key={account?.uuid} skin={skin} slim={look?.slim ?? false} cape={capes.find((c) => c.active)?.image ?? null} emote={GREETING} zoom={0.98}
      label={t('Garderobe öffnen')} onClick={() => { play('page'); setView('wardrobe') }}
      className="size-full cursor-pointer!"
    />
      <span className="glass pointer-events-none absolute bottom-2 left-1/2 flex -translate-x-1/2 translate-y-1 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap opacity-0 transition duration-200 group-hover/figure:translate-y-0 group-hover/figure:opacity-100 group-has-[:focus-visible]/figure:opacity-100">
        <Shirt size={13} /> {t('Garderobe öffnen')}
      </span>
    </div>
  )
}
const GREETING = { name: 'wave' as const, at: 0 }

/** Die neueste Meldung als kleine Karte */
function Headline() {
  const item = useStore((s) => s.news?.find((n) => n.source !== 'snapshot'))
  if (!item) return null
  return (
    <button type="button" data-sound="page" onClick={() => setView('news')} className="glass animate-rise group w-full overflow-hidden rounded-2xl text-left transition hover:border-white/25">
      {item.image && <img src={item.image} alt="" className="h-24 w-full object-cover transition duration-500 group-hover:brightness-110 [@media(max-height:720px)]:hidden" />}
      <span className="block p-3.5">
        <span className="flex items-center justify-between text-xs text-muted"><b className="text-accent-bright">News</b>{formatDate(Date.parse(item.date))}</span>
        <span className="mt-1 line-clamp-2 block text-sm leading-snug font-bold">{item.title}</span>
      </span>
    </button>
  )
}

/** Zeigt nur die neueste Instanz von Navira und die Favoriten. Alles andere steht unter „Instanzen“. */
export function Home() {
  const profiles = useStore((s) => s.profiles)
  const progress = useStore((s) => s.progress)
  const games = useStore((s) => s.games)
  const selected = useActiveProfile()
  const offer = useStore((s) => s.offers[0])
  const shown = homeProfiles(profiles)
  const active = shown.find((p) => p.id === selected?.id) ?? shown[0]
  const status = active ? (games[active.id]?.status ?? 'idle') : 'idle'
  const server = useServer(active)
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
    <div className="flex h-full flex-col px-9 pb-9" onWheel={wheel}>
      <div className="flex min-h-0 flex-1 gap-5">
      <section className="flex min-w-0 flex-1 flex-col justify-end pb-9">
        {active ? (
          <div key={active.id} className="animate-rise max-w-2xl">
            <p className="flex gap-2 text-sm font-semibold">
              <span className="rounded-md bg-accent px-2.5 py-1 text-white">{LOADER_NAMES[active.loader]}</span>
              <span className="pill rounded-md bg-black/35! px-2.5 py-1">Minecraft {active.mcVersion}</span>
            </p>
            <h1 className="mt-3 text-[clamp(2.75rem,4.4vw,4.25rem)] leading-tight font-bold tracking-[-0.03em] text-balance drop-shadow-lg">{active.name}</h1>
            {active.subtitle && <p className="mt-1 max-w-lg leading-relaxed font-medium text-ink/80 drop-shadow">{active.subtitle}</p>}
            <div className="mt-4 flex items-center gap-2.5">
              {status === 'running' ? (
                <Button className="h-11 px-6!" onClick={() => api.stopGame(active.id)}><Square size={14} fill="currentColor" /> {t('Beenden')}</Button>
              ) : (
                <Button variant="primary" data-sound="launch" className="h-11 px-7! text-[1rem]!" disabled={busy} onClick={() => launchProfile(active)}>
                  <Play size={16} fill="currentColor" /> {status === 'preparing' ? t('Startet …') : 'Launch'}
                </Button>
              )}
              {status === 'idle' && (
                <button
                  type="button"
                  aria-label={t('Server beitreten')}
                  title={t('Server beitreten')}
                  disabled={busy}
                  onClick={() => openDialog({ type: 'server', profile: active })}
                  className="pill grid size-11 place-items-center rounded-lg bg-black/35! transition hover:bg-white/18! disabled:opacity-45"
                >
                  <Server size={19} />
                </button>
              )}
              <button
                type="button"
                aria-label={t('Instanz bearbeiten')}
                title={t('Instanz bearbeiten')}
                onClick={() => openDialog({ type: 'profile', profile: active })}
                className="pill grid size-11 place-items-center rounded-lg bg-black/35! transition hover:bg-white/18!"
              >
                <SlidersHorizontal size={19} />
              </button>
            </div>
            {server && status === 'idle' && <p className="mt-2.5 truncate text-sm font-medium text-ink/80 drop-shadow">{t('Launch tritt direkt {0} bei.', server)}</p>}
          </div>
        ) : offer && !profiles.length ? (
          <div className="animate-rise max-w-2xl">
            <h1 className="text-[clamp(2.75rem,4.4vw,4.25rem)] leading-tight font-bold tracking-[-0.03em] text-balance drop-shadow-lg">{offer.name}</h1>
            <p className="mt-1 max-w-lg leading-relaxed font-medium text-ink/80 drop-shadow">{offer.subtitle}</p>
            <div className="mt-4 flex gap-2.5">
              <Button variant="primary" className="h-11 px-7!" disabled={busy} onClick={() => installOffer(offer)}><Download size={16} /> {t('Installieren')}</Button>
              <Button className="h-11" onClick={() => setView('instances')}>{t('Andere Version')}</Button>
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
      <Figure />
      <aside className="flex w-72 shrink-0 flex-col justify-end gap-3 pb-9 max-[900px]:hidden">
        <Headline />
        <NowPlaying />
      </aside>
      </div>

      {progress && <ProgressCard progress={progress} className="animate-rise mb-4 w-full max-w-md" />}

      <section aria-label={t('Schnellstart')} className="@container flex h-[clamp(8rem,22vh,12rem)] shrink-0 gap-4">
        <div ref={cards} className="-m-1 flex min-w-0 gap-4 overflow-x-auto p-1 [scrollbar-width:none]">
          {shown.map((p) => {
            const current = p.id === active?.id
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={current}
                onClick={() => selectProfile(p.id)}
                onDoubleClick={() => openDialog({ type: 'profile', profile: p })}
                className={`card group shrink-0 transition-[width,box-shadow]! duration-400! ease-out ${current ? 'card-active w-[clamp(15rem,calc((100cqw-12rem)*0.37),27rem)]' : 'w-[clamp(9rem,calc((100cqw-12rem)*0.21),15.25rem)]'}`}
              >
                <img src={imageUrl(p.image)} alt="" className={`absolute inset-0 size-full object-cover transition duration-500 group-hover:scale-105 ${current ? '' : 'brightness-75 group-hover:brightness-100'}`} />
                <span className="absolute inset-0 bg-linear-to-t from-[#070a10]/90 via-[#070a10]/20 to-transparent" />
                {games[p.id]?.status === 'running' && <span className="absolute top-3 left-3 rounded-md bg-black/65 px-2 py-1 text-xs font-semibold text-ok">{t('Läuft')}</span>}
                <span className="absolute inset-x-4 bottom-4">
                  <span className={`block truncate leading-snug font-bold ${current ? 'text-2xl' : 'text-[1rem]'}`}>{p.name}</span>
                  <span className="block truncate text-xs text-ink/75">{p.mcVersion} · {LOADER_NAMES[p.loader]}</span>
                </span>
              </button>
            )
          })}
        </div>
        <button
          type="button"
          onClick={() => setView('instances')}
          className="glass group flex w-32 shrink-0 flex-col justify-between rounded-[0.875rem] p-4 text-left transition hover:border-white/25"
        >
          <ArrowRight size={20} className="self-end transition-transform group-hover:translate-x-1" />
          <span>
            <span className="block text-2xl font-bold">{profiles.length}</span>
            <span className="block text-xs text-ink/75">{t('Alle Instanzen')}</span>
          </span>
        </button>
      </section>
    </div>
  )
}
