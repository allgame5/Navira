import { Check, Download, Search, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { t } from '../../../../shared/i18n.ts'
import { LOADER_NAMES, LOADERS, SORT_ORDERS, type ContentHit, type ContentType, type Loader, type Profile, type SearchFilter, type SortOrder } from '../../../../shared/types.ts'
import { formatCount, formatDate } from '../../format.ts'
import { api, attempt, useStore } from '../../store.ts'
import { Button, Empty } from '../ui.tsx'
import { CATEGORY_LABELS, FILTERS, SORT_LABELS, TYPE_LABELS } from './labels.ts'
import { ProjectIcon, Tags } from './parts.tsx'

interface Props {
  type: ContentType
  /** null bei Modpacks */
  profile: Profile | null
  /** Projekte, die es hier schon gibt */
  present: Set<string>
  installing: string | null
  disabled: boolean
  onInstall: (hit: ContentHit) => void
  onOpen: (projectId: string) => void
}

export function Discover({ type, profile, present, installing, disabled, onInstall, onOpen }: Props) {
  const mcVersions = useStore((s) => s.versions)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortOrder | null>(null)
  const [categories, setCategories] = useState<string[]>([])
  const [mcVersion, setMcVersion] = useState('')
  const [loader, setLoader] = useState<Loader | ''>('')
  const [hidePresent, setHidePresent] = useState(false)
  const [result, setResult] = useState<{ hits: ContentHit[]; total: number; loaded: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const searchId = useRef(0)

  const pack = type === 'modpack'
  const text = query.trim()
  // Ohne eigene Wahl: beim Suchen das Passendste, sonst das Beliebteste.
  const order = sort ?? (text ? 'relevance' : 'downloads')
  const filter: SearchFilter = { sort: order, categories, ...(pack && mcVersion && { mcVersion }), ...(pack && loader && { loader }) }
  const key = JSON.stringify(filter)
  const id = profile?.id ?? null

  useEffect(() => {
    const current = ++searchId.current
    setError(null)
    setResult(null)
    // Kurz warten, damit nicht jeder Tastendruck eine Anfrage auslöst.
    const timer = setTimeout(() => {
      api.searchContent(type, text, id, 0, JSON.parse(key) as SearchFilter).then(
        (r) => current === searchId.current && setResult({ ...r, loaded: r.hits.length }),
        (e: Error) => current === searchId.current && setError(e.message)
      )
    }, 300)
    return () => clearTimeout(timer)
  }, [type, text, id, key, profile?.mcVersion, profile?.loader])

  const more = async (): Promise<void> => {
    const current = searchId.current
    setLoadingMore(true)
    await attempt(t('Weitere Ergebnisse nicht geladen'), async () => {
      const next = await api.searchContent(type, text, id, result!.loaded, filter)
      if (current === searchId.current) {
        setResult((r) => r && { total: next.total, loaded: r.loaded + next.hits.length, hits: [...r.hits, ...next.hits.filter((h) => !r.hits.some((x) => x.id === h.id))] })
      }
    })
    setLoadingMore(false)
  }

  const toggle = (c: string): void => setCategories((list) => (list.includes(c) ? list.filter((x) => x !== c) : [...list, c]))
  const active = categories.length + (pack && mcVersion ? 1 : 0) + (pack && loader ? 1 : 0) + (hidePresent ? 1 : 0)
  const reset = (): void => { setCategories([]); setMcVersion(''); setLoader(''); setHidePresent(false) }
  const hits = result?.hits.filter((h) => !hidePresent || !present.has(h.id)) ?? []
  const title = t(TYPE_LABELS[type])

  return (
    <div className="flex min-h-0 flex-1 gap-4">
      <aside aria-label={t('Filter')} className="glass w-52 shrink-0 overflow-y-auto rounded-2xl p-4">
        <div className="flex min-h-7 items-center justify-between">
          <h2 className="text-sm font-bold">{t('Filter')}</h2>
          {active > 0 && <button type="button" onClick={reset} className="flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-semibold text-accent-bright hover:bg-white/8"><X size={12} /> {t('Zurücksetzen')}</button>}
        </div>
        <label className="mt-2 flex cursor-pointer items-center gap-2.5 py-1 text-sm">
          <input type="checkbox" className="size-4 shrink-0 accent-accent" checked={hidePresent} onChange={(e) => setHidePresent(e.target.checked)} />{t('Installierte ausblenden')}
        </label>
        {pack && (
          <div className="mt-3 space-y-2">
            <select className="field" aria-label={t('Minecraft-Version')} value={mcVersion} onChange={(e) => setMcVersion(e.target.value)}>
              <option value="">{t('Jede Version')}</option>
              {mcVersions.filter((v) => v.type === 'release').map((v) => <option key={v.id}>{v.id}</option>)}
            </select>
            <select className="field" aria-label={t('Loader')} value={loader} onChange={(e) => setLoader(e.target.value as Loader | '')}>
              <option value="">{t('Jeder Loader')}</option>
              {LOADERS.filter((l) => l !== 'vanilla').map((l) => <option key={l} value={l}>{LOADER_NAMES[l]}</option>)}
            </select>
          </div>
        )}
        {FILTERS[type].map((group) => (
          <fieldset key={group.title} className="mt-4">
            <legend className="mb-1 text-xs font-semibold text-muted">{t(group.title)}</legend>
            {group.values.map((c) => (
              <label key={c} className={`flex cursor-pointer items-center gap-2.5 py-1 text-sm transition-colors ${categories.includes(c) ? 'font-semibold' : 'text-ink/80 hover:text-ink'}`}>
                <input type="checkbox" className="size-4 shrink-0 accent-accent" checked={categories.includes(c)} onChange={() => toggle(c)} />{CATEGORY_LABELS[c] ? t(CATEGORY_LABELS[c]) : c}
              </label>
            ))}
          </fieldset>
        ))}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="mb-3 flex items-center gap-3">
          <div className="relative min-w-40 flex-1">
            <Search size={16} className="absolute top-3 left-4 text-muted" />
            <input
              className="field pl-10.5"
              aria-label={t('{0} suchen', title)}
              placeholder={profile ? t('{0} für {1} auf Modrinth suchen', title, profile.mcVersion) : t('{0} auf Modrinth suchen', title)}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <select className="field w-48!" aria-label={t('Sortieren nach')} value={order} onChange={(e) => setSort(e.target.value as SortOrder)}>
            {SORT_ORDERS.map((o) => <option key={o} value={o}>{t(SORT_LABELS[o])}</option>)}
          </select>
        </div>
        <div className="glass min-h-0 flex-1 overflow-y-auto rounded-2xl p-2">
          {error ? <Empty>{t('Suche nicht möglich: {0}', error)}</Empty> : !result ? <Empty>{t('Wird geladen …')}</Empty> : (
            <>
              <p className="px-3 pt-1 pb-2 text-xs text-muted" role="status">{t('{0} Treffer', result.total.toLocaleString())}</p>
              {!hits.length && (
                <Empty>
                  <div>
                    {result.hits.length ? t('Alles hier ist schon installiert.') : type === 'mod' && profile ? t('Nichts gefunden für {0} mit {1}.', profile.mcVersion, LOADER_NAMES[profile.loader]) : t('Nichts gefunden.')}
                    {!result.hits.length && active > 0 && <><br /><Button className="mt-4" onClick={reset}>{t('Filter zurücksetzen')}</Button></>}
                  </div>
                </Empty>
              )}
              <ul>
                {hits.map((hit) => (
                  <li key={hit.id} className="relative flex items-center gap-4 rounded-xl p-3 transition-colors hover:bg-white/5">
                    <ProjectIcon url={hit.iconUrl} />
                    <div className="min-w-0 flex-1">
                      {/* Die ganze Zeile öffnet die Übersicht, der Knopf rechts liegt darüber. */}
                      <button type="button" onClick={() => onOpen(hit.id)} className="block max-w-full truncate text-left font-bold after:absolute after:inset-0 after:rounded-xl">
                        {hit.title} <span className="text-sm font-normal text-muted">{t('von {0}', hit.author)}</span>
                      </button>
                      <p className="mt-0.5 line-clamp-2 text-sm text-muted">{hit.description}</p>
                      <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                        <Tags categories={hit.categories} /> <span className="ml-1 tabular-nums">{t('{0} Downloads', formatCount(hit.downloads))} · {t('aktualisiert am {0}', formatDate(hit.updated))}</span>
                      </p>
                    </div>
                    {present.has(hit.id) ? (
                      <span className="flex w-34 items-center justify-center gap-2 text-sm font-semibold text-ok"><Check size={16} /> {t('Installiert')}</span>
                    ) : (
                      <Button className="relative w-34" disabled={disabled || !!installing} onClick={() => onInstall(hit)}><Download size={16} /> {installing === hit.id ? t('Lädt …') : t('Installieren')}</Button>
                    )}
                  </li>
                ))}
              </ul>
              {result.loaded < result.total && <div className="p-3 text-center"><Button disabled={loadingMore} onClick={more}>{t('Mehr anzeigen')}</Button></div>}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
