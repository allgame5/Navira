import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Download, Package, Search, Trash2 } from 'lucide-react'
import type { InstalledMod, ModHit } from '../../../shared/types.ts'
import { Button, Empty, IconButton, Page, Segmented } from '../components/ui.tsx'
import { formatBytes, formatCount } from '../format.ts'
import { api, attempt, openDialog, pushNotice, selectProfile, useActiveProfile, useStore } from '../store.ts'

function ModIcon({ url }: { url: string | null }) {
  const [broken, setBroken] = useState(false)
  return (
    <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white/8 text-muted">
      {url && !broken ? <img src={url} alt="" loading="lazy" className="size-full object-cover" onError={() => setBroken(true)} /> : <Package size={22} />}
    </span>
  )
}

export function Browse() {
  const profiles = useStore((s) => s.profiles)
  const profile = useActiveProfile()
  const [tab, setTab] = useState<'discover' | 'installed'>('discover')
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<{ hits: ModHit[]; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [installed, setInstalled] = useState<InstalledMod[]>([])
  const [installing, setInstalling] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const searchId = useRef(0)
  const id = profile?.id
  const fabric = profile?.loader === 'fabric'

  const reload = useCallback(async () => {
    if (id) setInstalled(await api.listMods(id).catch(() => []))
  }, [id])
  useEffect(() => void reload(), [reload])

  useEffect(() => {
    if (!id || !fabric) return
    const current = ++searchId.current
    setError(null)
    setResult(null)
    // Kurz warten, damit nicht jeder Tastendruck eine Anfrage auslöst.
    const timer = setTimeout(() => {
      api.searchMods(query.trim(), id, 0).then(
        (r) => current === searchId.current && setResult(r),
        (e: Error) => current === searchId.current && setError(e.message)
      )
    }, 300)
    return () => clearTimeout(timer)
  }, [query, id, fabric, profile?.mcVersion])

  if (!profile || !id) return <Page title="Browse"><Empty>Lege zuerst ein Profil an.</Empty></Page>

  const more = async (): Promise<void> => {
    const current = searchId.current
    setLoadingMore(true)
    await attempt('Weitere Mods nicht geladen', async () => {
      const next = await api.searchMods(query.trim(), id, result!.hits.length)
      if (current === searchId.current) setResult((r) => r && { total: next.total, hits: [...r.hits, ...next.hits.filter((h) => !r.hits.some((x) => x.id === h.id))] })
    })
    setLoadingMore(false)
  }
  const install = async (mod: ModHit): Promise<void> => {
    setInstalling(mod.id)
    await attempt(`${mod.title} nicht installiert`, async () => {
      const [, ...deps] = await api.installMod(mod.id, id)
      pushNotice({
        id: crypto.randomUUID(), kind: 'success', time: Date.now(), title: `${mod.title} ist installiert`,
        body: deps.length ? `Für ${profile.name}, zusammen mit ${deps.join(', ')}.` : `Für ${profile.name}.`
      })
    })
    setInstalling(null)
    void reload()
  }

  return (
    <Page
      title="Browse"
      actions={
        <>
          <Segmented value={tab} onChange={setTab} options={[{ value: 'discover', label: 'Mods entdecken' }, { value: 'installed', label: `Installiert (${installed.length})` }]} />
          <select className="field w-52" aria-label="Profil" value={id} onChange={(e) => selectProfile(e.target.value)}>
            {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </>
      }
    >
      {!fabric ? (
        <div className="glass flex-1 rounded-3xl">
          <Empty><div>{profile.name} läuft ohne Modloader. Mods brauchen Fabric.<br /><Button className="mt-4" onClick={() => openDialog({ type: 'profile', profile })}>Profil bearbeiten</Button></div></Empty>
        </div>
      ) : tab === 'discover' ? (
        <>
          <div className="relative mb-4">
            <Search size={18} className="absolute top-3.5 left-4 text-muted" />
            <input className="field rounded-2xl py-3 pl-12" aria-label="Mods suchen" placeholder={`Mods für ${profile.mcVersion} auf Modrinth suchen`} value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <div className="glass min-h-0 flex-1 overflow-y-auto rounded-3xl p-2">
            {error ? <Empty>Suche nicht möglich: {error}</Empty> : !result ? <Empty>Mods werden geladen …</Empty> : !result.hits.length ? <Empty>Nichts gefunden für {profile.mcVersion} mit Fabric.</Empty> : (
              <ul>
                {result.hits.map((m) => {
                  const has = installed.some((i) => i.projectId === m.id)
                  return (
                    <li key={m.id} className="flex items-center gap-4 rounded-2xl p-3 hover:bg-white/5">
                      <ModIcon url={m.iconUrl} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-bold">{m.title} <span className="text-sm font-normal text-muted">von {m.author}</span></p>
                        <p className="mt-0.5 line-clamp-2 text-sm text-muted">{m.description}</p>
                      </div>
                      <span className="w-24 text-right text-sm text-muted tabular-nums">{formatCount(m.downloads)} Downloads</span>
                      {has ? (
                        <span className="flex w-34 items-center justify-center gap-2 text-sm font-semibold text-ok"><Check size={16} /> Installiert</span>
                      ) : (
                        <Button className="w-34" disabled={!!installing} onClick={() => install(m)}><Download size={16} /> {installing === m.id ? 'Lädt …' : 'Installieren'}</Button>
                      )}
                    </li>
                  )
                })}
                {result.hits.length < result.total && <li className="p-3 text-center"><Button disabled={loadingMore} onClick={more}>Mehr anzeigen</Button></li>}
              </ul>
            )}
          </div>
        </>
      ) : (
        <div className="glass min-h-0 flex-1 overflow-y-auto rounded-3xl p-2">
          {!installed.length ? <Empty>In {profile.name} sind noch keine Mods.</Empty> : (
            <ul>
              {installed.map((m) => (
                <li key={m.file} className="flex items-center gap-4 rounded-2xl py-2.5 pr-3 pl-4 hover:bg-white/5">
                  <div className="min-w-0 flex-1">
                    <p className={`truncate font-bold ${m.enabled ? '' : 'text-muted line-through'}`}>{m.title}</p>
                    <p className="truncate text-xs text-muted">{m.file} · {formatBytes(m.size)}</p>
                  </div>
                  <Button onClick={() => attempt('Mod nicht geändert', () => api.toggleMod(id, m.file)).then(reload)}>{m.enabled ? 'Deaktivieren' : 'Aktivieren'}</Button>
                  <IconButton label={`${m.title} in den Papierkorb`} className="hover:text-danger!" onClick={() => attempt('Mod nicht entfernt', () => api.removeMod(id, m.file)).then(reload)}><Trash2 size={17} /></IconButton>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Page>
  )
}
