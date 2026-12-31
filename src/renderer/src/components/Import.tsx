import { useEffect, useState } from 'react'
import { Check, FolderOpen, Import as ImportIcon, LoaderCircle } from 'lucide-react'
import { t } from '../../../shared/i18n.ts'
import { LOADER_NAMES, type ImportCandidate, type Profile } from '../../../shared/types.ts'
import { api, attempt, openDialog, selectProfile, useStore } from '../store.ts'
import { ProgressCard } from './ProgressCard.tsx'
import { Button, Empty, Modal } from './ui.tsx'

const detail = (c: ImportCandidate): string => [
  c.mcVersion ? `${c.mcVersion} ${LOADER_NAMES[c.loader]}` : t('Version unbekannt'),
  c.mods ? t('{0} Mods', c.mods) : '', c.worlds === 1 ? t('1 Welt') : c.worlds ? t('{0} Welten', c.worlds) : ''
].filter(Boolean).join(' · ')

/** Findet Instanzen anderer Launcher und kopiert die angehakten herüber. */
export function ImportList({ onDone }: { onDone?: () => void }) {
  const progress = useStore((s) => s.progress)
  const busy = useStore((s) => Object.values(s.games).some((g) => g.status === 'preparing'))
  const [list, setList] = useState<ImportCandidate[] | null>(null)
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  /** Nur für Instanzen, deren Version unbekannt ist */
  const [versions, setVersions] = useState<Record<string, string>>({})
  const [takeOptions, setTakeOptions] = useState(false)
  const releases = useStore((s) => s.versions).filter((v) => v.type === 'release')
  const [searching, setSearching] = useState(false)
  const [copying, setCopying] = useState(false)

  const add = (more: ImportCandidate[]): void => setList((old) => [...(old ?? []), ...more.filter((m) => !old?.some((c) => c.id === m.id))])

  useEffect(() => {
    let current = true
    void (async () => {
      await attempt(t('Suche nicht möglich'), async () => { const first = await api.listImports(); if (current) setList(first) })
      if (!current) return
      setList((old) => old ?? [])
      setSearching(true)
      // Bekannte Launcher stehen sofort da, der Rest des PCs kommt nach.
      await attempt(t('Suche nicht möglich'), async () => { const more = await api.discoverImports(); if (current) add(more) })
      if (current) setSearching(false)
    })()
    return () => { current = false }
  }, [])

  const open = list?.filter((c) => !c.imported) ?? []
  // Clients ohne eigene Instanzen zeigen alle auf denselben Ordner. Sie wählt man einzeln.
  const sure = open.filter((c) => c.mcVersion && !c.guessed)
  const all = sure.length > 0 && sure.every((c) => picked.has(c.id))
  const versionOf = (c: ImportCandidate): string => versions[c.id] || c.mcVersion || (releases[0]?.id ?? '')
  const launchers = [...new Set(list?.map((c) => c.launcher))]
  const toggle = (id: string): void => setPicked((old) => {
    const next = new Set(old)
    if (!next.delete(id)) next.add(id)
    return next
  })

  const folder = (): Promise<boolean> => attempt(t('Ordner nicht übernommen'), async () => {
    const more = await api.pickImportFolder()
    if (!more) return
    setList((old) => [...more, ...(old ?? []).filter((c) => !more.some((m) => m.id === c.id))])
    // Wer gezielt eine Instanz wählt, will genau diese.
    if (more.length === 1 && !more[0]!.imported) setPicked((old) => new Set([...old, more[0]!.id]))
  })

  const copy = async (): Promise<void> => {
    setCopying(true)
    let done: Profile[] = []
    const ok = await attempt(t('Nicht übernommen'), async () => {
      done = await api.importProfiles(list!.filter((c) => picked.has(c.id)).map((c) => ({ id: c.id, mcVersion: versionOf(c) })), takeOptions)
      if (done[0]) await selectProfile(done[0].id)
    })
    if (ok) {
      setPicked(new Set())
      onDone?.()
      setList((old) => old!.map((c) => (done.some((p) => p.importedFrom === c.id) ? { ...c, imported: true } : c)))
    }
    setCopying(false)
  }

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl bg-black/25">
        {!list || (searching && !list.length) ? <Empty>{t('Suche nach anderen Launchern …')}</Empty> : !list.length ? (
          <Empty>{t('Kein anderer Launcher gefunden. Wähle den Ordner selbst, wenn er woanders liegt.')}</Empty>
        ) : (
          <>
            {sure.length > 1 && (
              <label className="flex cursor-pointer items-center gap-3.5 border-b border-white/8 px-4 py-2.5 text-sm font-semibold">
                <input type="checkbox" className="size-4 accent-accent" checked={all} disabled={copying} onChange={() => setPicked(all ? new Set() : new Set(sure.map((c) => c.id)))} />
                {t('Alle auswählen')}
              </label>
            )}
            <div className="max-h-[clamp(8rem,calc(100vh-31rem),19rem)] overflow-y-auto p-1.5">
              {launchers.map((launcher) => (
                <section key={launcher}>
                  <h3 className="px-2.5 pt-2 pb-1 text-xs font-semibold text-muted">{launcher || t('Gewählter Ordner')}</h3>
                  <ul>
                    {list.filter((c) => c.launcher === launcher).map((c) => (
                      <li key={c.id} className={`flex items-center gap-3 rounded-lg pr-2.5 ${c.imported ? '' : 'hover:bg-white/5'}`}>
                        <label className={`flex min-w-0 flex-1 items-center gap-3.5 py-2 pl-2.5 ${c.imported ? '' : 'cursor-pointer'}`}>
                          <input type="checkbox" className={`size-4 shrink-0 accent-accent ${c.imported ? 'invisible' : ''}`} checked={picked.has(c.id)} disabled={copying || c.imported} onChange={() => toggle(c.id)} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold">{c.name}</span>
                            <span className="block truncate text-xs text-muted">{detail(c)}</span>
                          </span>
                        </label>
                        {c.imported ? <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-ok"><Check size={14} /> {t('Schon übernommen')}</span> : (c.guessed || !c.mcVersion) && (
                          <select className="field h-9 w-32! shrink-0" aria-label={t('Minecraft-Version für {0}', c.name)} disabled={copying} value={versionOf(c)} onChange={(e) => setVersions((old) => ({ ...old, [c.id]: e.target.value }))}>
                            {[...(c.mcVersion && !releases.some((v) => v.id === c.mcVersion) ? [c.mcVersion] : []), ...releases.map((v) => v.id)].map((v) => <option key={v}>{v}</option>)}
                          </select>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </>
        )}
      </div>
      {searching && list && list.length > 0 && (
        <p role="status" className="flex items-center gap-3.5 px-4 text-sm text-muted"><LoaderCircle size={16} className="shrink-0 animate-spin" /> {t('Der Rest des PCs wird noch durchsucht …')}</p>
      )}
      {open.length > 0 && (
        <label className="flex cursor-pointer items-center gap-3.5 px-4 text-sm">
          <input type="checkbox" className="size-4 shrink-0 accent-accent" checked={takeOptions} disabled={copying} onChange={(e) => setTakeOptions(e.target.checked)} />
          {t('Tasten und Einstellungen daraus in allen Instanzen benutzen')}
        </label>
      )}
      {copying && progress ? <ProgressCard progress={progress} /> : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button disabled={copying} onClick={folder}><FolderOpen size={16} /> {t('Anderen Ordner wählen')}</Button>
          <Button variant="primary" disabled={!picked.size || busy || copying} onClick={copy}><ImportIcon size={16} /> {picked.size > 1 ? t('{0} übernehmen', picked.size) : t('Übernehmen')}</Button>
        </div>
      )}
      <p className="text-xs leading-relaxed text-muted">{t('Welten, Mods und Einstellungen werden kopiert. Im anderen Launcher ändert sich nichts. Schließe Minecraft vorher.')}</p>
    </div>
  )
}

export function ImportDialog() {
  const close = (): void => openDialog(null)
  return <Modal title={t('Aus anderen Launchern übernehmen')} onClose={close}><ImportList onDone={close} /></Modal>
}
