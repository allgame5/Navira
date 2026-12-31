import { Download, FolderOpen, Import, LayoutGrid, List, Package, Play, Plus, RefreshCw, Search, Server, Settings as Gear, Square, Star } from 'lucide-react'
import { useState } from 'react'
import { t } from '../../../shared/i18n.ts'
import { LOADER_NAMES, type NaviraOffer, type Profile } from '../../../shared/types.ts'
import { ProgressCard } from '../components/ProgressCard.tsx'
import { Button, Empty, IconButton } from '../components/ui.tsx'
import { formatDate, formatDuration } from '../format.ts'
import { imageUrl } from '../images.ts'
import { api, attempt, installOffer, latestNavira, launchProfile, loadOffers, openDialog, selectProfile, setView, useActiveProfile, useServer, useStore } from '../store.ts'
import { usePageWheel } from '../wheel.ts'

const PREVIEW = 4

/** Feste Gruppen, dazu kommen die eigenen des Nutzers mit ihrem Namen */
const GROUPS = [
  { id: 'navira', label: 'Navira', hint: 'Von Navira veröffentlicht' },
  { id: 'own', label: 'Eigene', hint: 'Selbst angelegt' },
  { id: 'pack', label: 'Modpacks', hint: 'Von Modrinth geladen' }
]
const NAMED = 'group:'
const groupOf = (p: Profile): string => (p.group ? NAMED + p.group : p.navira ? 'navira' : p.pack ? 'pack' : 'own')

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
      <button {...open} className={`card block w-full ${selected ? 'card-active' : ''}`}>
        <span className="relative block aspect-[2/1] overflow-hidden">
          <img src={imageUrl(p.image)} alt="" className="size-full object-cover transition duration-500 group-hover:scale-105" />
          {running && <span className="absolute top-2.5 left-2.5 rounded-md bg-black/65 px-2 py-1 text-xs font-semibold text-ok">{t('Läuft')}</span>}
        </span>
        <span className="block px-3.5 pt-2.5 pb-3.5">
          <span className="block truncate font-bold">{p.name}</span>
          <span className="block truncate text-xs text-muted">{detail}</span>
        </span>
      </button>
      <FavoriteButton profile={p} pinned={pinned} className={`absolute! top-2.5 right-2.5 ${pinned || p.favorite ? '' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'}`} />
    </li>
  )
}

/** Instanz aus dem Katalog, die hier noch nicht installiert ist */
function OfferCard({ offer: o, list }: { offer: NaviraOffer; list: boolean }) {
  const busy = useStore((s) => Object.values(s.games).some((g) => g.status === 'preparing'))
  const loading = useStore((s) => s.games[`navira:${o.id}`]?.status === 'preparing')
  const detail = `${o.mcVersion} · ${LOADER_NAMES[o.loader]}`
  const install = (
    <Button className="shrink-0 px-3! py-2!" aria-label={t('{0} installieren', o.name)} title={o.mods.join(', ')} disabled={busy} onClick={() => installOffer(o)}>
      <Download size={15} /> {loading ? t('Lädt …') : t('Installieren')}
    </Button>
  )
  if (list) {
    return (
      <li className="card flex items-center gap-4 p-2">
        <img src={imageUrl(o.image)} alt="" className="h-12 w-20 rounded-lg object-cover opacity-60" />
        <span className="min-w-0 flex-1 truncate font-semibold">{o.name}</span>
        <span className="text-sm text-muted">{detail}</span>
        {install}
      </li>
    )
  }
  return (
    <li className="card">
      <img src={imageUrl(o.image)} alt="" className="aspect-[2/1] w-full object-cover opacity-60" />
      <div className="px-3.5 pt-2.5 pb-3.5">
        <span className="block truncate font-bold">{o.name}</span>
        <span className="mb-2.5 block truncate text-xs text-muted">{detail}</span>
        {install}
      </div>
    </li>
  )
}

function Details({ profile: p, pinned }: { profile: Profile; pinned: boolean }) {
  const status = useStore((s) => s.games[p.id]?.status ?? 'idle')
  const busy = useStore((s) => Object.values(s.games).some((g) => g.status === 'preparing'))
  const outdated = useStore((s) => s.offers.some((o) => o.profileId === p.id && o.outdated))
  const server = useServer(p)
  const rows = [
    ['Minecraft', p.mcVersion],
    [t('Loader'), p.loaderVersion ? `${LOADER_NAMES[p.loader]} ${p.loaderVersion}` : LOADER_NAMES[p.loader]],
    [t('Zuletzt gespielt'), p.lastPlayed ? formatDate(p.lastPlayed) : t('Noch nie')],
    [t('Spielzeit'), p.playTimeSec ? formatDuration(p.playTimeSec) : '–'],
    ...(server ? [[t('Server'), server]] : [])
  ]
  return (
    <section aria-label={p.name} className="glass relative shrink-0 overflow-hidden rounded-2xl">
      <img key={p.id} src={imageUrl(p.image)} alt="" className="animate-fade absolute inset-y-0 right-0 h-full w-3/5 object-cover [mask-image:linear-gradient(to_right,transparent,#000_65%)]" />
      <div className="relative flex min-h-[clamp(10.5rem,27vh,14rem)] flex-col justify-between gap-4 p-5">
        <div className="max-w-[60%]">
          <h2 className="line-clamp-2 text-3xl leading-tight font-bold tracking-[-0.02em]">{p.name}</h2>
          {p.subtitle && <p className="mt-1 truncate text-sm text-ink/75">{p.subtitle}</p>}
        </div>
        <dl className="flex gap-7">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="max-w-56 truncate text-sm font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="flex gap-2">
          {status === 'running' ? (
            <Button className="px-6!" onClick={() => api.stopGame(p.id)}><Square size={13} fill="currentColor" /> {t('Beenden')}</Button>
          ) : (
            <Button variant="primary" className="px-7!" disabled={busy} onClick={() => launchProfile(p)}><Play size={15} fill="currentColor" /> {status === 'preparing' ? t('Startet …') : 'Launch'}</Button>
          )}
          {outdated && status === 'idle' && (
            <Button className="bg-black/40!" disabled={busy} title={t('Passiert sonst beim nächsten Start.')} onClick={() => attempt(t('{0} nicht aktualisiert', p.name), () => api.updateNavira(p.id))}><RefreshCw size={16} /> {t('Aktualisieren')}</Button>
          )}
          {status === 'idle' && <IconButton label={t('Server beitreten')} className="rim size-10! bg-black/40" disabled={busy} onClick={() => openDialog({ type: 'server', profile: p })}><Server size={17} /></IconButton>}
          <Button className="bg-black/40!" onClick={() => setView('browse')}><Package size={16} /> {t('Mods und Packs')}</Button>
          <IconButton label={t('{0} bearbeiten', p.name)} className="rim size-10! bg-black/40" onClick={() => openDialog({ type: 'profile', profile: p })}><Gear size={17} /></IconButton>
          <IconButton label={t('Ordner von {0} öffnen', p.name)} className="rim size-10! bg-black/40" onClick={() => attempt(t('Ordner nicht geöffnet'), () => api.openProfileFolder(p.id))}><FolderOpen size={17} /></IconButton>
        </div>
      </div>
      <FavoriteButton profile={p} pinned={pinned} className="absolute! top-4 right-4" />
    </section>
  )
}

export function Instances() {
  const profiles = useStore((s) => s.profiles)
  const progress = useStore((s) => s.progress)
  const active = useActiveProfile()
  const [query, setQuery] = useState('')
  const [chosen, setTab] = useState('all')
  const [list, setList] = useState(false)
  const wheel = usePageWheel('up', () => setView('home'))
  const offers = useStore((s) => s.offers)
  const latest = latestNavira(profiles)?.id
  const needle = query.trim().toLowerCase()
  const found = profiles
    .filter((p) => `${p.name} ${p.mcVersion} ${LOADER_NAMES[p.loader]}`.toLowerCase().includes(needle))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || (b.lastPlayed ?? b.createdAt) - (a.lastPlayed ?? a.createdAt))
  const named = [...new Set(profiles.flatMap((p) => p.group ?? []))].sort((a, b) => a.localeCompare(b)).map((name) => ({ id: NAMED + name, label: name, hint: '' }))
  const kinds = [...GROUPS, ...named]
  // Die letzte Instanz einer Gruppe kann inzwischen woanders stehen.
  const tab = chosen === 'all' || kinds.some((g) => g.id === chosen) ? chosen : 'all'
  const groups = kinds.filter((g) => tab === 'all' || tab === g.id)
    .map((g) => ({ ...g, items: found.filter((p) => groupOf(p) === g.id) }))
    .filter((g) => g.items.length)
  const available = tab === 'all' || tab === 'navira'
    ? offers.filter((o) => !o.profileId && `${o.name} ${o.mcVersion} ${LOADER_NAMES[o.loader]}`.toLowerCase().includes(needle))
    : []
  // Unter „Alle“ nur die neuesten, sonst gehen die eigenen Instanzen unter.
  const listed = tab === 'all' && !needle ? available.slice(0, PREVIEW) : available

  return (
    <div className="flex h-full flex-col px-9 pt-1 pb-6" onWheel={wheel}>
      {active && <Details profile={active} pinned={active.id === latest} />}
      <header className="mt-5 flex items-center gap-4">
        <h1 className="text-xl font-bold tracking-[-0.01em]">{t('Instanzen')}</h1>
        <div role="group" aria-label={t('Instanzen')} className="-m-1 flex min-w-0 flex-1 gap-1 overflow-x-auto p-1 [scrollbar-width:none]" onWheel={(e) => { if (e.currentTarget.scrollWidth > e.currentTarget.clientWidth) { e.stopPropagation(); e.currentTarget.scrollLeft += e.deltaY } }}>
          {[{ id: 'all', label: 'Alle' }, ...kinds].map((g) => (
            <button
              key={g.id}
              type="button"
              aria-pressed={tab === g.id}
              onClick={() => setTab(g.id)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${tab === g.id ? 'bg-ink text-[#0b0e14]' : 'text-muted hover:bg-white/10 hover:text-ink'}`}
            >
              {g.id.startsWith(NAMED) ? g.label : t(g.label)}
            </button>
          ))}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div className="relative w-[clamp(7rem,13vw,14rem)]">
            <Search size={15} className="absolute top-3 left-3 text-muted" />
            <input className="field pl-9!" aria-label={t('Instanzen durchsuchen')} placeholder={t('Suchen')} value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <IconButton label={list ? t('Kacheln') : t('Liste')} className="rim size-10! bg-white/8" onClick={() => setList(!list)}>{list ? <LayoutGrid size={17} /> : <List size={17} />}</IconButton>
          <IconButton label={t('Aus anderen Launchern übernehmen')} className="rim size-10! bg-white/8" onClick={() => openDialog({ type: 'import' })}><Import size={17} /></IconButton>
          <Button variant="primary" onClick={() => openDialog({ type: 'profile', profile: null })}><Plus size={16} /> {t('Neue Instanz')}</Button>
        </div>
      </header>

      {progress && <ProgressCard progress={progress} className="animate-rise mt-4" />}
      <div data-scroll className="scroll-page -ml-1 pl-1">
        {groups.map((g) => (
          <section key={g.id} className="pt-4">
            <h2 className="mb-2.5 text-sm font-semibold">{g.id.startsWith(NAMED) ? g.label : t(g.label)} <span className="ml-1.5 text-xs font-normal text-muted">{g.hint ? t(g.hint) : g.items.length}</span></h2>
            <ul className={list ? 'flex flex-col gap-2' : 'grid grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))] gap-3'}>
              {g.items.map((p) => <Card key={p.id} profile={p} selected={p.id === active?.id} pinned={p.id === latest} list={list} />)}
            </ul>
          </section>
        ))}
        {listed.length > 0 && (
          <section className="pt-4">
            <div className="mb-2.5 flex items-center gap-2">
              <h2 className="text-sm font-semibold">{t('Verfügbar')} <span className="ml-1.5 text-xs font-normal text-muted">{t('Von Navira, noch nicht installiert')}</span></h2>
              <IconButton label={t('Liste aktualisieren')} className="size-7!" onClick={() => loadOffers(true)}><RefreshCw size={14} /></IconButton>
              {listed.length < available.length && <button type="button" className="ml-auto text-sm font-semibold text-accent-bright hover:underline" onClick={() => setTab('navira')}>{t('Alle {0} anzeigen', available.length)}</button>}
            </div>
            <ul className={list ? 'flex flex-col gap-2' : 'grid grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))] gap-3'}>
              {listed.map((o) => <OfferCard key={o.id} offer={o} list={list} />)}
            </ul>
          </section>
        )}
        {!groups.length && !listed.length && <Empty>{needle ? t('Keine Instanz passt zu „{0}“.', query.trim()) : t('Hier ist noch nichts. Lege eine Instanz an, übernimm eine aus einem anderen Launcher oder lade ein Modpack unter Browse.')}</Empty>}
      </div>
    </div>
  )
}
