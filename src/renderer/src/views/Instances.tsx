import { FolderOpen, LayoutGrid, List, Package, Play, Plus, Search, Settings as Gear, Square, Star } from 'lucide-react'
import { useState } from 'react'
import { t } from '../../../shared/i18n.ts'
import { LOADER_NAMES, type Profile } from '../../../shared/types.ts'
import { ProgressCard } from '../components/ProgressCard.tsx'
import { Button, Empty, IconButton } from '../components/ui.tsx'
import { formatDate, formatDuration } from '../format.ts'
import { imageUrl } from '../images.ts'
import { api, attempt, latestNavira, launchProfile, openDialog, selectProfile, setView, useActiveProfile, useStore } from '../store.ts'
import { usePageWheel } from '../wheel.ts'

type Group = 'navira' | 'own' | 'pack'
const groupOf = (p: Profile): Group => (p.navira ? 'navira' : p.pack ? 'pack' : 'own')
const GROUPS: { id: Group; label: string; hint: string }[] = [
  { id: 'navira', label: 'Navira', hint: 'Von Navira veröffentlicht' },
  { id: 'own', label: 'Eigene', hint: 'Selbst angelegt' },
  { id: 'pack', label: 'Modpacks', hint: 'Von Modrinth geladen' }
]

function FavoriteButton({ profile: p, pinned, className = '' }: { profile: Profile; pinned: boolean; className?: string }) {
  const starred = pinned || p.favorite
  const label = pinned ? t('Die neueste Navira-Instanz steht immer auf der Startseite') : p.favorite ? t('{0} aus den Favoriten nehmen', p.name) : t('{0} zu den Favoriten', p.name)
  return (
    <button
      type="button"
      aria-pressed={starred}
      aria-label={label}
      title={label}
      disabled={pinned}
      onClick={() => attempt(t('Favorit nicht gespeichert'), () => api.setFavorite(p.id, !p.favorite))}
      className={`grid size-8 place-items-center rounded-lg bg-black/55 transition hover:bg-black/80 ${starred ? 'text-warn' : 'text-ink/85'} ${className}`}
    >
      <Star size={15} fill={starred ? 'currentColor' : 'none'} />
    </button>
  )
}

function Card({ profile: p, selected, pinned, list }: { profile: Profile; selected: boolean; pinned: boolean; list: boolean }) {
  const running = useStore((s) => s.games[p.id]?.status === 'running')
  const detail = `${p.mcVersion} · ${LOADER_NAMES[p.loader]}`
  const open = { type: 'button' as const, 'aria-pressed': selected, onClick: () => void selectProfile(p.id), onDoubleClick: () => void launchProfile(p) }
  if (list) {
    return (
      <li className="relative">
        <button {...open} className={`card flex w-full items-center gap-4 p-2 pr-14 ${selected ? 'card-active' : ''}`}>
          <img src={imageUrl(p.image)} alt="" className="h-12 w-20 rounded-lg object-cover" />
          <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
          {running && <span className="text-xs font-semibold text-ok">{t('Läuft')}</span>}
          <span className="text-sm text-muted">{detail}</span>
        </button>
        <FavoriteButton profile={p} pinned={pinned} className="absolute! top-4 right-4" />
      </li>
    )
  }
  return (
    <li className="group relative">
      <button {...open} className={`card block aspect-[16/9] w-full ${selected ? 'card-active' : ''}`}>
        <img src={imageUrl(p.image)} alt="" className="absolute inset-0 size-full object-cover transition duration-500 group-hover:scale-105" />
        <span className="absolute inset-0 bg-linear-to-t from-[#070a10]/90 via-[#070a10]/35 to-[#070a10]/5" />
        {running && <span className="absolute top-2.5 left-2.5 rounded-md bg-black/65 px-2 py-1 text-xs font-semibold text-ok">{t('Läuft')}</span>}
        <span className="absolute inset-x-3.5 bottom-3">
          <span className="block truncate text-xl leading-snug font-semibold">{p.name}</span>
          <span className="block truncate text-xs text-ink/75">{detail}</span>
        </span>
      </button>
      <FavoriteButton profile={p} pinned={pinned} className={`absolute! top-2.5 right-2.5 ${pinned || p.favorite ? '' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'}`} />
    </li>
  )
}

function Details({ profile: p, pinned }: { profile: Profile; pinned: boolean }) {
  const status = useStore((s) => s.games[p.id]?.status ?? 'idle')
  const busy = useStore((s) => Object.values(s.games).some((g) => g.status === 'preparing'))
  const rows = [
    ['Minecraft', p.mcVersion],
    [t('Loader'), p.loaderVersion ? `${LOADER_NAMES[p.loader]} ${p.loaderVersion}` : LOADER_NAMES[p.loader]],
    [t('Zuletzt gespielt'), p.lastPlayed ? formatDate(p.lastPlayed) : t('Noch nie')],
    [t('Spielzeit'), p.playTimeSec ? formatDuration(p.playTimeSec) : '–']
  ]
  return (
    <aside aria-label={p.name} className="glass flex w-[clamp(17rem,24vw,22rem)] shrink-0 flex-col overflow-hidden rounded-2xl">
      <div key={p.id} className="animate-fade flex min-h-0 flex-1 flex-col">
        <div className="relative h-[clamp(8rem,24vh,12rem)] shrink-0">
          <img src={imageUrl(p.image)} alt="" className="size-full object-cover [mask-image:linear-gradient(#000_55%,transparent)]" />
          <span className="absolute top-3.5 left-3.5 rounded-md bg-black/60 px-2 py-1 text-xs font-semibold">{t(GROUPS.find((g) => g.id === groupOf(p))!.label)}</span>
          <FavoriteButton profile={p} pinned={pinned} className="absolute! top-3 right-3" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
          <h2 className="mt-1 text-2xl leading-snug font-semibold break-words">{p.name}</h2>
          <p className="mt-0.5 text-sm text-muted">{p.mcVersion} · {LOADER_NAMES[p.loader]}</p>
          <dl className="mt-3">
            {rows.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 border-b border-white/10 py-2 text-sm">
                <dt className="text-muted">{label}</dt>
                <dd className="truncate font-medium" title={value}>{value}</dd>
              </div>
            ))}
          </dl>
          {p.subtitle && <p className="mt-4 text-sm leading-relaxed text-muted select-text">{p.subtitle}</p>}
        </div>
      </div>
      <div className="flex flex-col gap-2 px-5 pt-2 pb-5">
        <Button onClick={() => setView('browse')}><Package size={16} /> {t('Mods und Packs')}</Button>
        <div className="flex gap-2">
          {status === 'running' ? (
            <Button className="flex-1" onClick={() => api.stopGame(p.id)}><Square size={13} fill="currentColor" /> {t('Beenden')}</Button>
          ) : (
            <Button variant="primary" className="flex-1" disabled={busy} onClick={() => launchProfile(p)}><Play size={15} fill="currentColor" /> {status === 'preparing' ? t('Startet …') : 'Launch'}</Button>
          )}
          <IconButton label={t('{0} bearbeiten', p.name)} className="rim size-10! bg-white/8" onClick={() => openDialog({ type: 'profile', profile: p })}><Gear size={17} /></IconButton>
          <IconButton label={t('Ordner von {0} öffnen', p.name)} className="rim size-10! bg-white/8" onClick={() => attempt(t('Ordner nicht geöffnet'), () => api.openProfileFolder(p.id))}><FolderOpen size={17} /></IconButton>
        </div>
      </div>
    </aside>
  )
}

export function Instances() {
  const profiles = useStore((s) => s.profiles)
  const progress = useStore((s) => s.progress)
  const active = useActiveProfile()
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<Group | 'all'>('all')
  const [list, setList] = useState(false)
  const wheel = usePageWheel('up', () => setView('home'))
  const latest = latestNavira(profiles)?.id
  const needle = query.trim().toLowerCase()
  const found = profiles
    .filter((p) => `${p.name} ${p.mcVersion} ${LOADER_NAMES[p.loader]}`.toLowerCase().includes(needle))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || (b.lastPlayed ?? b.createdAt) - (a.lastPlayed ?? a.createdAt))
  const groups = GROUPS.filter((g) => tab === 'all' || tab === g.id)
    .map((g) => ({ ...g, items: found.filter((p) => groupOf(p) === g.id) }))
    .filter((g) => g.items.length)

  return (
    <div className="flex h-full gap-5 px-6 pt-2 pb-6">
      <div className="flex min-w-0 flex-1 flex-col" onWheel={wheel}>
        <header className="flex items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-[-0.02em]">{t('Instanzen')}</h1>
            <p className="mt-1 text-sm text-muted">{t('Wähle eine Version von Navira oder starte eine eigene Instanz.')}</p>
          </div>
          <Button variant="primary" onClick={() => openDialog({ type: 'profile', profile: null })}><Plus size={16} /> {t('Neue Instanz')}</Button>
        </header>

        <div className="mt-4 flex items-end justify-between gap-4 border-b border-white/12">
          <div role="group" aria-label={t('Instanzen')} className="flex gap-5">
            {[{ id: 'all' as const, label: 'Alle' }, ...GROUPS].map((g) => (
              <button
                key={g.id}
                type="button"
                aria-pressed={tab === g.id}
                onClick={() => setTab(g.id)}
                className={`relative pb-3 text-sm font-semibold transition-colors after:absolute after:bottom-1 after:left-1/2 after:h-0.5 after:w-3 after:-translate-x-1/2 after:rounded-full ${tab === g.id ? 'text-ink after:bg-ink' : 'text-muted hover:text-ink'}`}
              >
                {t(g.label)}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 pb-2">
            <div className="relative w-[clamp(9rem,16vw,14rem)]">
              <Search size={15} className="absolute top-2.5 left-3 text-muted" />
              <input className="field py-2! pl-9!" aria-label={t('Instanzen durchsuchen')} placeholder={t('Suchen')} value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <div role="group" aria-label={t('Ansicht')} className="flex rounded-lg border border-white/10 bg-black/30 p-0.5">
              {[{ value: true, label: t('Liste'), Icon: List }, { value: false, label: t('Kacheln'), Icon: LayoutGrid }].map(({ value, label, Icon }) => (
                <button key={label} type="button" aria-label={label} title={label} aria-pressed={list === value} onClick={() => setList(value)} className={`grid h-8 w-9 place-items-center rounded-md transition ${list === value ? 'bg-white/14 text-ink' : 'text-muted hover:text-ink'}`}><Icon size={16} /></button>
              ))}
            </div>
          </div>
        </div>

        {progress && <ProgressCard progress={progress} className="animate-rise mt-4" />}
        <div data-scroll className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-1">
          {groups.map((g) => (
            <section key={g.id} className="pt-4">
              <h2 className="mb-2.5 text-sm font-semibold">{t(g.label)} <span className="ml-1.5 text-xs font-normal text-muted">{t(g.hint)}</span></h2>
              <ul className={list ? 'flex flex-col gap-2' : 'grid grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))] gap-3'}>
                {g.items.map((p) => <Card key={p.id} profile={p} selected={p.id === active?.id} pinned={p.id === latest} list={list} />)}
              </ul>
            </section>
          ))}
          {!groups.length && <Empty>{needle ? t('Keine Instanz passt zu „{0}“.', query.trim()) : t('Hier ist noch nichts. Lege eine Instanz an oder lade ein Modpack unter Browse.')}</Empty>}
        </div>
      </div>
      {active && <Details profile={active} pinned={active.id === latest} />}
    </div>
  )
}
