import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Download, Package, Search, Trash2 } from 'lucide-react'
import { t } from '../../../shared/i18n.ts'
import { CONTENT_TYPES, LOADER_NAMES, type ContentHit, type ContentType, type InstalledContent } from '../../../shared/types.ts'
import { ProgressCard } from '../components/ProgressCard.tsx'
import { Button, Empty, IconButton, Page, Segmented } from '../components/ui.tsx'
import { formatBytes, formatCount } from '../format.ts'
import { api, attempt, openDialog, pushNotice, selectProfile, useActiveProfile, useStore } from '../store.ts'

const LABELS: Record<ContentType, string> = {
  mod: 'Mods', modpack: 'Modpacks', resourcepack: 'Resource Packs', shader: 'Shader', datapack: 'Datapacks'
}

function ProjectIcon({ url }: { url: string | null }) {
  const [broken, setBroken] = useState(false)
  return (
    <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-[1.1rem] bg-white/8 text-muted">
      {url && !broken ? <img src={url} alt="" loading="lazy" className="size-full object-cover" onError={() => setBroken(true)} /> : <Package size={22} />}
    </span>
  )
}

export function Browse() {
  const profiles = useStore((s) => s.profiles)
  const progress = useStore((s) => s.progress)
  const profile = useActiveProfile()
  const [type, setType] = useState<ContentType>('mod')
  const [tab, setTab] = useState<'discover' | 'installed'>('discover')
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<{ hits: ContentHit[]; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [installed, setInstalled] = useState<InstalledContent[]>([])
  const [worlds, setWorlds] = useState<string[]>([])
  const [world, setWorld] = useState('')
  const [installing, setInstalling] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const searchId = useRef(0)

  const pack = type === 'modpack'
  // Modpacks werden eine eigene Instanz und brauchen deshalb keine ausgewählte.
  const id = pack ? null : (profile?.id ?? null)
  const noLoader = type === 'mod' && profile?.loader === 'vanilla'
  const noWorld = type === 'datapack' && !worlds.includes(world)
  const blocked = noLoader || (!pack && !profile)
  const title = t(LABELS[type])

  useEffect(() => {
    if (type !== 'datapack' || !id) return
    let current = true
    void api.listWorlds(id).catch((): string[] => []).then((list) => {
      if (!current) return
      setWorlds(list)
      setWorld((w) => (list.includes(w) ? w : (list[0] ?? '')))
    })
    return () => { current = false }
  }, [type, id])

  // Zählt mit, damit eine späte Antwort nicht die Liste einer anderen Auswahl überschreibt.
  const listId = useRef(0)
  const reload = useCallback(async () => {
    const current = ++listId.current
    const list = id && type !== 'modpack' ? await api.listContent(type, id, world || undefined).catch(() => []) : []
    if (current === listId.current) setInstalled(list)
  }, [id, type, world])
  useEffect(() => void reload(), [reload])

  useEffect(() => {
    const current = ++searchId.current
    setError(null)
    setResult(null)
    if (blocked) return
    // Kurz warten, damit nicht jeder Tastendruck eine Anfrage auslöst.
    const timer = setTimeout(() => {
      api.searchContent(type, query.trim(), id, 0).then(
        (r) => current === searchId.current && setResult(r),
        (e: Error) => current === searchId.current && setError(e.message)
      )
    }, 300)
    return () => clearTimeout(timer)
  }, [type, query, id, blocked, profile?.mcVersion, profile?.loader])

  const more = async (): Promise<void> => {
    const current = searchId.current
    setLoadingMore(true)
    await attempt(t('Weitere Ergebnisse nicht geladen'), async () => {
      const next = await api.searchContent(type, query.trim(), id, result!.hits.length)
      if (current === searchId.current) setResult((r) => r && { total: next.total, hits: [...r.hits, ...next.hits.filter((h) => !r.hits.some((x) => x.id === h.id))] })
    })
    setLoadingMore(false)
  }

  const install = async (hit: ContentHit): Promise<void> => {
    setInstalling(hit.id)
    await attempt(t('{0} nicht installiert', hit.title), async () => {
      if (type === 'modpack') return void (await selectProfile((await api.installModpack(hit.id)).id))
      const [, ...deps] = await api.installContent(type, hit.id, id!, world || undefined)
      pushNotice({
        id: crypto.randomUUID(), kind: 'success', time: Date.now(), title: t('{0} ist installiert', hit.title),
        body: deps.length ? t('Für {0}, zusammen mit {1}.', profile!.name, deps.join(', ')) : t('Für {0}.', profile!.name)
      })
    })
    setInstalling(null)
    void reload()
  }

  const hint =
    type === 'shader' ? t('Shader brauchen im Spiel einen Shader-Mod, zum Beispiel Iris.')
    : pack ? t('Ein Modpack wird als eigene Instanz angelegt, mit passender Version und passendem Loader.')
    : type === 'datapack' && !worlds.length && profile ? t('{0} hat noch keine Welt. Lege zuerst im Spiel eine an.', profile.name)
    : null

  return (
    <Page
      title="Browse"
      actions={!pack && (
        <>
          <Segmented value={tab} onChange={setTab} options={[{ value: 'discover', label: t('Entdecken') }, { value: 'installed', label: t('Installiert ({0})', installed.length) }]} />
          {profile && (
            <select className="field w-52!" aria-label={t('Instanz')} value={profile.id} onChange={(e) => selectProfile(e.target.value)}>
              {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          )}
        </>
      )}
    >
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented value={type} onChange={setType} options={CONTENT_TYPES.map((value) => ({ value, label: t(LABELS[value]) }))} />
        {type === 'datapack' && worlds.length > 0 && (
          <select className="field w-48!" aria-label={t('Welt')} value={world} onChange={(e) => setWorld(e.target.value)}>
            {worlds.map((w) => <option key={w}>{w}</option>)}
          </select>
        )}
        {(pack || tab === 'discover') && (
          <div className="relative min-w-56 flex-1">
            <Search size={16} className="absolute top-3 left-4 text-muted" />
            <input
              className="field pl-10.5"
              aria-label={t('{0} suchen', title)}
              placeholder={pack || !profile ? t('{0} auf Modrinth suchen', title) : t('{0} für {1} auf Modrinth suchen', title, profile.mcVersion)}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        )}
      </div>
      {hint && <p className="mb-3 px-2 text-sm text-muted">{hint}</p>}
      {progress && <ProgressCard progress={progress} className="animate-rise mb-4" />}

      <div className="glass min-h-0 flex-1 overflow-y-auto rounded-[2rem] p-2">
        {!pack && !profile ? <Empty>{t('Lege zuerst eine Instanz an.')}</Empty> : noLoader && profile ? (
          <Empty>
            <div>
              {t('{0} läuft ohne Loader. Mods brauchen Fabric, Forge, NeoForge oder Quilt.', profile.name)}<br />
              <Button className="mt-4" onClick={() => openDialog({ type: 'profile', profile })}>{t('Instanz bearbeiten')}</Button>
            </div>
          </Empty>
        ) : pack || tab === 'discover' ? (
          error ? <Empty>{t('Suche nicht möglich: {0}', error)}</Empty> : !result ? <Empty>{t('Wird geladen …')}</Empty> : !result.hits.length ? (
            <Empty>{type === 'mod' ? t('Nichts gefunden für {0} mit {1}.', profile!.mcVersion, LOADER_NAMES[profile!.loader]) : t('Nichts gefunden.')}</Empty>
          ) : (
            <ul>
              {result.hits.map((hit) => {
                const has = pack ? profiles.some((p) => p.pack?.projectId === hit.id) : installed.some((i) => i.projectId === hit.id)
                return (
                  <li key={hit.id} className="flex items-center gap-4 rounded-[1.55rem] p-3 transition-colors hover:bg-white/5">
                    <ProjectIcon url={hit.iconUrl} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold">{hit.title} <span className="text-sm font-normal text-muted">{t('von {0}', hit.author)}</span></p>
                      <p className="mt-0.5 line-clamp-2 text-sm text-muted">{hit.description}</p>
                    </div>
                    <span className="w-36 text-right text-sm whitespace-nowrap text-muted tabular-nums">{t('{0} Downloads', formatCount(hit.downloads))}</span>
                    {has ? (
                      <span className="flex w-36 items-center justify-center gap-2 text-sm font-semibold text-ok"><Check size={16} /> {t('Installiert')}</span>
                    ) : (
                      <Button className="w-36" disabled={!!installing || noWorld || (pack && !!progress)} onClick={() => install(hit)}><Download size={16} /> {installing === hit.id ? t('Lädt …') : t('Installieren')}</Button>
                    )}
                  </li>
                )
              })}
              {result.hits.length < result.total && <li className="p-3 text-center"><Button disabled={loadingMore} onClick={more}>{t('Mehr anzeigen')}</Button></li>}
            </ul>
          )
        ) : !installed.length ? <Empty>{t('In {0} ist hier noch nichts installiert.', profile!.name)}</Empty> : (
          <ul>
            {installed.map((item) => (
              <li key={item.file} className="flex items-center gap-4 rounded-[1.55rem] py-2.5 pr-3 pl-4 transition-colors hover:bg-white/5">
                <div className="min-w-0 flex-1">
                  <p className={`truncate font-bold ${item.enabled ? '' : 'text-muted line-through'}`}>{item.title}</p>
                  <p className="truncate text-xs text-muted">{item.file} · {formatBytes(item.size)}</p>
                </div>
                <Button onClick={() => !pack && attempt(t('Nicht geändert'), () => api.toggleContent(type, id!, item.file, world || undefined)).then(reload)}>{item.enabled ? t('Deaktivieren') : t('Aktivieren')}</Button>
                <IconButton label={t('{0} in den Papierkorb', item.title)} className="hover:text-danger!" onClick={() => !pack && attempt(t('Nicht entfernt'), () => api.removeContent(type, id!, item.file, world || undefined)).then(reload)}><Trash2 size={17} /></IconButton>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Page>
  )
}
