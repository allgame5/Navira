import { useState } from 'react'
import { FolderOpen, Package, Play, Plus, Search, Settings as Gear, Square, Star } from 'lucide-react'
import { t } from '../../../shared/i18n.ts'
import { LOADER_NAMES, type Profile } from '../../../shared/types.ts'
import { ProgressCard } from '../components/ProgressCard.tsx'
import { Button, Empty, IconButton, Page } from '../components/ui.tsx'
import { formatDuration } from '../format.ts'
import { imageUrl } from '../images.ts'
import { api, attempt, latestNavira, launchProfile, openDialog, selectProfile, setView, useStore } from '../store.ts'

function Card({ profile: p, pinned }: { profile: Profile; pinned: boolean }) {
  const status = useStore((s) => s.games[p.id]?.status ?? 'idle')
  const busy = useStore((s) => Object.values(s.games).some((g) => g.status === 'preparing'))
  const starred = pinned || p.favorite
  return (
    <li className="glass group flex flex-col overflow-hidden rounded-[2rem] p-2">
      <div className="relative h-36 overflow-hidden rounded-[1.55rem]">
        <img src={imageUrl(p.image)} alt="" className="size-full object-cover transition duration-500 group-hover:scale-105" />
        <button
          type="button"
          aria-pressed={starred}
          disabled={pinned}
          aria-label={pinned ? t('Die neueste Navira-Instanz steht immer auf der Startseite') : p.favorite ? t('{0} aus den Favoriten nehmen', p.name) : t('{0} zu den Favoriten', p.name)}
          title={pinned ? t('Die neueste Navira-Instanz steht immer auf der Startseite') : p.favorite ? t('Aus den Favoriten nehmen') : t('Zu den Favoriten')}
          onClick={() => attempt(t('Favorit nicht gespeichert'), () => api.setFavorite(p.id, !p.favorite))}
          className={`glass absolute top-2.5 right-2.5 grid size-9 place-items-center rounded-full transition hover:brightness-125 ${starred ? 'text-warn' : 'text-ink/80'}`}
        >
          <Star size={17} fill={starred ? 'currentColor' : 'none'} />
        </button>
        {status === 'running' && <span className="absolute top-3 left-3 rounded-full bg-black/65 px-2.5 py-1 text-xs font-semibold text-ok">{t('Läuft')}</span>}
      </div>
      <div className="flex flex-1 items-end gap-2 px-3 pt-3 pb-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-bold" title={p.name}>{p.name}</h2>
          <p className="truncate text-sm text-muted">{p.mcVersion} · {LOADER_NAMES[p.loader]}</p>
          <p className="truncate text-xs text-muted">{p.playTimeSec > 0 ? t('{0} gespielt', formatDuration(p.playTimeSec)) : t('Noch nicht gespielt')}</p>
        </div>
        <IconButton label={t('Mods und Packs von {0}', p.name)} onClick={() => { void selectProfile(p.id); setView('browse') }}><Package size={17} /></IconButton>
        <IconButton label={t('Ordner von {0} öffnen', p.name)} onClick={() => attempt(t('Ordner nicht geöffnet'), () => api.openProfileFolder(p.id))}><FolderOpen size={17} /></IconButton>
        <IconButton label={t('{0} bearbeiten', p.name)} onClick={() => openDialog({ type: 'profile', profile: p })}><Gear size={17} /></IconButton>
        {status === 'running' ? (
          <button type="button" aria-label={t('{0} beenden', p.name)} title={t('Beenden')} onClick={() => api.stopGame(p.id)} className="rim grid size-11 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/18"><Square size={15} fill="currentColor" /></button>
        ) : (
          <button
            type="button"
            aria-label={t('{0} starten', p.name)}
            title={t('Starten')}
            disabled={busy}
            onClick={() => { void selectProfile(p.id); void launchProfile(p) }}
            className="gloss grid size-11 shrink-0 place-items-center rounded-full bg-accent text-white transition hover:bg-[#3d7dfa] active:scale-95 disabled:opacity-50"
          >
            <Play size={17} fill="currentColor" />
          </button>
        )}
      </div>
    </li>
  )
}

export function Instances() {
  const profiles = useStore((s) => s.profiles)
  const progress = useStore((s) => s.progress)
  const [query, setQuery] = useState('')
  const latest = latestNavira(profiles)?.id
  const rank = (p: Profile): number => (p.id === latest ? 0 : p.favorite ? 1 : 2)
  const needle = query.trim().toLowerCase()
  const listed = profiles
    .filter((p) => `${p.name} ${p.mcVersion} ${LOADER_NAMES[p.loader]}`.toLowerCase().includes(needle))
    .sort((a, b) => rank(a) - rank(b) || (b.lastPlayed ?? b.createdAt) - (a.lastPlayed ?? a.createdAt))

  return (
    <Page
      title={t('Instanzen')}
      actions={
        <>
          <div className="relative w-60">
            <Search size={16} className="absolute top-3 left-4 text-muted" />
            <input className="field pl-10.5" aria-label={t('Instanzen durchsuchen')} placeholder={t('Suchen')} value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <Button variant="primary" onClick={() => openDialog({ type: 'profile', profile: null })}><Plus size={17} /> {t('Neue Instanz')}</Button>
        </>
      }
    >
      {progress && <ProgressCard progress={progress} className="animate-rise mb-4" />}
      {listed.length ? (
        <ul className="-mx-2 grid min-h-0 flex-1 auto-rows-max grid-cols-[repeat(auto-fill,minmax(19rem,1fr))] gap-4 overflow-y-auto px-2 pb-2">
          {listed.map((p) => <Card key={p.id} profile={p} pinned={p.id === latest} />)}
        </ul>
      ) : (
        <div className="glass flex-1 rounded-[2rem]"><Empty>{needle ? t('Keine Instanz passt zu „{0}“.', query.trim()) : t('Noch keine Instanz. Lege eine an oder lade ein Modpack unter Browse.')}</Empty></div>
      )}
    </Page>
  )
}
