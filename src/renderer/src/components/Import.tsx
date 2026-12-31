import { useEffect, useState } from 'react'
import { Check, FolderOpen, Import as ImportIcon } from 'lucide-react'
import { t } from '../../../shared/i18n.ts'
import { LOADER_NAMES, type ImportCandidate } from '../../../shared/types.ts'
import { api, attempt, openDialog, selectProfile, useStore } from '../store.ts'
import { ProgressCard } from './ProgressCard.tsx'
import { Button, Empty, Modal } from './ui.tsx'

const detail = (c: ImportCandidate): string => [
  c.launcher, `${c.mcVersion} ${LOADER_NAMES[c.loader]}`,
  c.mods ? t('{0} Mods', c.mods) : '', c.worlds === 1 ? t('1 Welt') : c.worlds ? t('{0} Welten', c.worlds) : ''
].filter(Boolean).join(' · ')

/** Findet Instanzen anderer Launcher und kopiert die angehakten herüber. */
export function ImportList({ onDone }: { onDone?: () => void }) {
  const progress = useStore((s) => s.progress)
  const busy = useStore((s) => Object.values(s.games).some((g) => g.status === 'preparing'))
  const [list, setList] = useState<ImportCandidate[] | null>(null)
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [copying, setCopying] = useState(false)

  useEffect(() => {
    void attempt(t('Suche nicht möglich'), async () => setList(await api.listImports())).then((ok) => { if (!ok) setList([]) })
  }, [])

  const open = list?.filter((c) => !c.imported) ?? []
  const all = open.length > 0 && open.every((c) => picked.has(c.id))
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
    const ok = await attempt(t('Nicht übernommen'), async () => {
      const [first] = await api.importProfiles([...picked])
      if (first) await selectProfile(first.id)
    })
    if (ok) {
      setPicked(new Set())
      onDone?.()
      setList(await api.listImports().catch(() => list))
    }
    setCopying(false)
  }

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl bg-black/25">
        {!list ? <Empty>{t('Suche nach anderen Launchern …')}</Empty> : !list.length ? (
          <Empty>{t('Kein anderer Launcher gefunden. Wähle den Ordner selbst, wenn er woanders liegt.')}</Empty>
        ) : (
          <>
            {open.length > 1 && (
              <label className="flex cursor-pointer items-center gap-3.5 border-b border-white/8 px-4 py-2.5 text-sm font-semibold">
                <input type="checkbox" className="size-4 accent-accent" checked={all} disabled={copying} onChange={() => setPicked(all ? new Set() : new Set(open.map((c) => c.id)))} />
                {t('Alle auswählen')}
              </label>
            )}
            <ul className="max-h-[clamp(8rem,calc(100vh-32rem),19rem)] overflow-y-auto p-1.5">
              {list.map((c) => (
                <li key={c.id}>
                  <label className={`flex items-center gap-3.5 rounded-lg px-2.5 py-2 ${c.imported ? '' : 'cursor-pointer hover:bg-white/5'}`}>
                    <input type="checkbox" className={`size-4 shrink-0 accent-accent ${c.imported ? 'invisible' : ''}`} checked={picked.has(c.id)} disabled={copying || c.imported} onChange={() => toggle(c.id)} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{c.name}</span>
                      <span className="block truncate text-xs text-muted">{detail(c)}</span>
                    </span>
                    {c.imported && <span className="flex items-center gap-1.5 text-xs font-semibold text-ok"><Check size={14} /> {t('Schon übernommen')}</span>}
                  </label>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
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
