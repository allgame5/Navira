import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { t } from '../../../../shared/i18n.ts'
import type { ContentUpdate } from '../../../../shared/types.ts'
import { formatBytes, formatDate } from '../../format.ts'
import { Button, Modal } from '../ui.tsx'
import { ProjectIcon, RichText, VersionBadge } from './parts.tsx'

interface Props {
  updates: ContentUpdate[]
  /** Dateien, die der Nutzer nicht aktualisieren möchte */
  held: Set<string>
  onHold: (update: ContentUpdate, hold: boolean) => void
  onUpdate: (picks: ContentUpdate[]) => void
  onClose: () => void
}

/** Zeigt zu jedem Update, was sich ändert, und lässt auswählen, was geladen wird. */
export function UpdatesDialog({ updates, held, onHold, onUpdate, onClose }: Props) {
  const [chosen, setChosen] = useState(() => new Set(updates.filter((u) => !held.has(u.file)).map((u) => u.file)))
  const picks = updates.filter((u) => chosen.has(u.file))
  const choose = (file: string, on: boolean): void => setChosen((c) => {
    const next = new Set(c)
    if (on) next.add(file)
    else next.delete(file)
    return next
  })
  const all = picks.length === updates.length

  return (
    <Modal
      wide
      title={t('Updates auswählen')}
      onClose={onClose}
      footer={
        <>
          <Button onClick={() => setChosen(new Set(all ? [] : updates.map((u) => u.file)))}>{all ? t('Keine auswählen') : t('Alle auswählen')}</Button>
          <span className="ml-auto text-sm text-muted">{t('{0} von {1} · {2}', picks.length, updates.length, formatBytes(picks.reduce((n, u) => n + u.next.size, 0)))}</span>
          <Button variant="primary" disabled={!picks.length} onClick={() => { onUpdate(picks); onClose() }}>{t('Auswahl aktualisieren')}</Button>
        </>
      }
    >
      <p className="mb-4 text-sm text-muted">{t('Ersetzte Dateien kommen in den Papierkorb. Abgeschaltete Mods bleiben abgeschaltet.')}</p>
      <ul className="space-y-2">
        {updates.map((u) => {
          const hold = held.has(u.file)
          return (
            <li key={u.file} className="rounded-xl border border-white/8 bg-white/3 p-3">
              <div className="flex items-center gap-3">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                  <input type="checkbox" className="size-4.5 shrink-0 accent-accent" checked={chosen.has(u.file)} onChange={(e) => choose(u.file, e.target.checked)} />
                  <ProjectIcon url={u.iconUrl} className="size-10" />
                  <span className="min-w-0">
                    <span className="block truncate font-bold">{u.title}</span>
                    <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted">{u.current} <ArrowRight size={12} /> <span className="font-semibold text-ink">{u.next.number}</span> <VersionBadge type={u.next.type} /> · {formatBytes(u.next.size)}</span>
                  </span>
                </label>
                <button
                  type="button"
                  aria-pressed={hold}
                  onClick={() => { onHold(u, !hold); choose(u.file, hold) }}
                  className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition hover:bg-white/8 ${hold ? 'text-warn' : 'text-muted hover:text-ink'}`}
                >
                  {hold ? t('Wieder aktualisieren') : t('Nicht mehr aktualisieren')}
                </button>
              </div>
              <details className="mt-2 pl-7.5">
                <summary className="cursor-pointer text-sm font-semibold text-accent-bright">{u.changes.length > 1 ? t('Was ist neu? ({0} Versionen)', u.changes.length) : t('Was ist neu?')}</summary>
                <div className="mt-2 max-h-80 space-y-4 overflow-y-auto pr-2">
                  {u.changes.map((c) => (
                    <section key={c.id}>
                      <h3 className="mb-1 text-xs font-semibold text-muted">{c.number} · {formatDate(c.published)}</h3>
                      {c.changelog.trim() ? <RichText text={c.changelog} /> : <p className="text-sm text-muted">{t('Dazu hat der Autor nichts geschrieben.')}</p>}
                    </section>
                  ))}
                </div>
              </details>
            </li>
          )
        })}
      </ul>
    </Modal>
  )
}
