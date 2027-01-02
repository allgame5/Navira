import { useEffect, useState } from 'react'
import { ExternalLink, RefreshCw } from 'lucide-react'
import type { NewsItem } from '../../../shared/types.ts'
import { t } from '../../../shared/i18n.ts'
import { Logo } from '../components/Logo.tsx'
import { Empty, IconButton, Page, Segmented } from '../components/ui.tsx'
import { formatDate } from '../format.ts'
import { api, attempt, loadNews, markNewsSeen, useStore } from '../store.ts'

type Filter = 'all' | NewsItem['source']

const BADGE: Record<NewsItem['source'], string> = { navira: 'bg-accent text-white', minecraft: 'bg-[#3c8527] text-white', snapshot: 'bg-black/55 text-ink' }

/** Bild oder, wenn keines da ist, eine ruhige Fläche mit Logo */
function Cover({ item, className }: { item: NewsItem; className: string }) {
  const [broken, setBroken] = useState(false)
  if (item.image && !broken) return <img src={item.image} alt="" loading="lazy" onError={() => setBroken(true)} className={`object-cover transition duration-500 group-hover:scale-[1.04] ${className}`} />
  return <div className={`grid place-items-center bg-linear-to-br from-accent/45 to-panel ${className}`}><span className="scale-[2.2] opacity-90"><Logo /></span></div>
}

function Card({ item, big }: { item: NewsItem; big?: boolean }) {
  const [open, setOpen] = useState(false)
  const long = item.text.length > (big ? 320 : 130)
  return (
    <article className={`glass group flex flex-col overflow-hidden rounded-2xl transition-colors hover:border-white/25 ${big ? 'col-span-full @2xl:flex-row' : ''}`}>
      <div className={`relative shrink-0 overflow-hidden ${big ? 'h-56 @2xl:h-64 @2xl:w-[55%]' : 'h-36'}`}>
        <Cover item={item} className="absolute inset-0 size-full" />
        <span className={`absolute top-3 left-3 rounded-md px-2 py-0.5 text-xs font-bold ${BADGE[item.source]}`}>{item.label}</span>
      </div>
      <div className={`flex min-w-0 flex-1 flex-col ${big ? 'p-6' : 'p-4'}`}>
        <p className="text-xs text-muted">{formatDate(Date.parse(item.date))}</p>
        <h2 className={`mt-1 font-bold text-balance ${big ? 'text-2xl leading-tight' : 'leading-snug'}`}>{item.title}</h2>
        {item.text && <p className={`mt-2 text-sm leading-relaxed whitespace-pre-line text-ink/75 select-text ${open ? '' : big ? 'line-clamp-5' : 'line-clamp-3'}`}>{item.text}</p>}
        <div className="mt-auto flex items-center gap-4 pt-3 text-sm font-semibold">
          {long && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="text-muted hover:text-ink">{open ? t('Weniger') : t('Mehr')}</button>}
          {item.url && (
            <button type="button" onClick={() => attempt(t('Link nicht geöffnet'), () => api.openExternal(item.url!))} className="inline-flex items-center gap-1.5 text-accent-bright hover:underline">
              {t('Im Browser öffnen')} <ExternalLink size={14} />
            </button>
          )}
        </div>
      </div>
    </article>
  )
}

export function News() {
  const news = useStore((s) => s.news)
  const [filter, setFilter] = useState<Filter>('all')
  const [loading, setLoading] = useState(false)
  const load = async (refresh: boolean): Promise<void> => {
    setLoading(true)
    await attempt(t('News nicht geladen'), () => loadNews(refresh))
    setLoading(false)
  }
  useEffect(() => void load(false), [])
  useEffect(markNewsSeen, [news])

  // In „Alle“ würden die vielen Snapshots den Rest verdrängen.
  const shown = (news ?? []).filter((n) => (filter === 'all' ? n.source !== 'snapshot' : n.source === filter))
  return (
    <Page
      title="News"
      actions={
        <>
          <Segmented value={filter} onChange={setFilter} options={[{ value: 'all', label: t('Alle') }, { value: 'navira', label: 'Navira' }, { value: 'minecraft', label: 'Minecraft' }, { value: 'snapshot', label: 'Snapshots' }]} />
          <IconButton label={t('Neu laden')} disabled={loading} onClick={() => load(true)}><RefreshCw size={17} className={loading ? 'animate-spin' : ''} /></IconButton>
        </>
      }
    >
      <div className="scroll-page">
        {shown.length ? (
          <div className="@container">
            <div key={filter} className="animate-rise grid grid-cols-2 gap-4 @4xl:grid-cols-3">
              {shown.map((item, i) => <Card key={item.id} item={item} big={i === 0} />)}
            </div>
          </div>
        ) : <Empty>{loading || !news ? t('Lädt …') : t('Hier ist gerade nichts.')}</Empty>}
      </div>
    </Page>
  )
}
