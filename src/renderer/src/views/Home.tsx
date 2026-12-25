import { Play, Plus, Settings as Gear, Square } from 'lucide-react'
import { ProgressCard } from '../components/ProgressCard.tsx'
import { formatDuration } from '../format.ts'
import { imageUrl } from '../images.ts'
import { api, launchProfile, openDialog, selectProfile, useActiveProfile, useStore } from '../store.ts'
import { Button } from '../components/ui.tsx'

export function Home() {
  const profiles = useStore((s) => s.profiles)
  const progress = useStore((s) => s.progress)
  const games = useStore((s) => s.games)
  const active = useActiveProfile()
  const status = active ? (games[active.id]?.status ?? 'idle') : 'idle'
  const busy = Object.values(games).some((g) => g.status === 'preparing')

  return (
    <div className="flex h-full flex-col justify-between">
      <section className="flex flex-1 flex-col justify-center px-14">
        {active ? (
          <div key={active.id} className="animate-rise max-w-2xl">
            <h1 className="text-6xl leading-[1.05] font-extrabold tracking-tight text-balance drop-shadow-lg xl:text-7xl">{active.name}</h1>
            <p className="mt-4 max-w-lg text-lg leading-relaxed text-ink/85 drop-shadow">
              {active.subtitle || `Minecraft ${active.mcVersion} ${active.loader === 'fabric' ? 'mit Fabric' : 'ohne Mods'}`}
            </p>
            <div className="mt-8 flex items-center gap-3">
              {status === 'running' ? (
                <button type="button" onClick={() => api.stopGame(active.id)} className="glass inline-flex h-14 items-center gap-3 rounded-2xl px-8 text-lg font-bold transition hover:bg-white/15">
                  <Square size={17} fill="currentColor" /> Beenden
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => launchProfile(active)}
                  className="inline-flex h-14 items-center gap-3 rounded-2xl bg-accent px-10 text-lg font-bold text-white shadow-xl shadow-accent/35 transition hover:bg-[#3d7dfa] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-60"
                >
                  <Play size={19} fill="currentColor" /> {status === 'preparing' ? 'Startet …' : 'Launch'}
                </button>
              )}
              <button
                type="button"
                aria-label="Profil bearbeiten"
                title="Profil bearbeiten"
                onClick={() => openDialog({ type: 'profile', profile: active })}
                className="glass grid size-14 place-items-center rounded-full transition hover:bg-white/15"
              >
                <Gear size={21} />
              </button>
            </div>
            {active.playTimeSec > 0 && <p className="mt-5 text-sm text-ink/75">{formatDuration(active.playTimeSec)} gespielt</p>}
          </div>
        ) : (
          <div className="max-w-lg">
            <h1 className="text-5xl font-extrabold tracking-tight">Noch kein Profil</h1>
            <p className="mt-4 text-lg text-ink/85">Wähle eine Minecraft-Version und lege dein erstes Profil an.</p>
            <Button variant="primary" className="mt-8" onClick={() => openDialog({ type: 'profile', profile: null })}><Plus size={18} /> Profil erstellen</Button>
          </div>
        )}
      </section>

      <section className="px-14 pb-8">
        <div className="mb-4 h-[86px]">{progress && <ProgressCard progress={progress} className="animate-rise max-w-md" />}</div>
        <div className="-mx-3 flex gap-4 overflow-x-auto px-3 pt-2 pb-3">
          {profiles.map((p) => {
            const selected = p.id === active?.id
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={selected}
                onClick={() => selectProfile(p.id)}
                onDoubleClick={() => openDialog({ type: 'profile', profile: p })}
                className={`group relative h-32 w-52 shrink-0 overflow-hidden rounded-2xl text-left shadow-xl shadow-black/40 ring-offset-0 transition hover:-translate-y-1 ${selected ? 'ring-[3px] ring-accent-bright' : 'ring-1 ring-white/15 hover:ring-white/40'}`}
              >
                <img src={imageUrl(p.image)} alt="" className="absolute inset-0 size-full object-cover transition duration-500 group-hover:scale-105" />
                <span className="absolute inset-0 bg-linear-to-t from-black/80 via-black/15 to-transparent" />
                <span className="absolute inset-x-4 bottom-3 truncate text-sm font-bold">{p.name}</span>
                {games[p.id]?.status === 'running' && (
                  <span className="absolute top-3 left-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold text-ok">Läuft</span>
                )}
              </button>
            )
          })}
          <button
            type="button"
            onClick={() => openDialog({ type: 'profile', profile: null })}
            className="glass grid h-32 w-32 shrink-0 place-items-center rounded-2xl text-sm font-semibold text-muted transition hover:-translate-y-1 hover:text-ink"
          >
            <span className="flex flex-col items-center gap-2"><Plus size={22} /> Neues Profil</span>
          </button>
        </div>
      </section>
    </div>
  )
}
