import { useState } from 'react'
import { Check, Copy, MonitorSmartphone, X } from 'lucide-react'
import { t } from '../../../shared/i18n.ts'
import type { SyncInfo } from '../../../shared/types.ts'
import { api, attempt, useStore } from '../store.ts'
import { Button, Field, IconButton, Toggle } from './ui.tsx'

const CODE_LENGTH = 25

/** Striche setzt das Feld selbst, egal wie der Code eingefügt wird. */
const tidy = (text: string): string =>
  text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH).replace(/(.{5})(?=.)/g, '$1-')

function statusText({ status, on }: SyncInfo): string {
  if (status === 'off') return t('Melde dich an, um deine Einstellungen auf mehreren PCs gleich zu halten.')
  if (status === 'unavailable') return t('In dieser Version ist noch kein Sync-Server eingetragen. Auf diesem PC gilt trotzdem alles in jeder Instanz.')
  if (status === 'connecting') return t('Verbindung wird aufgebaut …')
  if (status === 'failed') return on ? t('Der Server ist gerade nicht erreichbar. Änderungen kommen an, sobald er wieder da ist.') : t('Der Sync-Server ist gerade nicht erreichbar.')
  if (status === 'ready') return t('Aktuell. Einstellungen, Design und Nachrichten sind auf allen deinen PCs gleich.')
  return t('Einstellungen, Design und Nachrichten auf jedem deiner PCs. Verschlüsselt, der Server kann nichts lesen.')
}

function CodePanel({ code, onClose }: { code: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="animate-pop space-y-3 rounded-xl bg-black/25 p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm leading-relaxed">{t('Melde dich auf dem anderen PC mit demselben Account an und gib dort unter Einstellungen → Sync diesen Code ein.')}</p>
        <IconButton label={t('Schließen')} className="-mt-1.5 -mr-1.5 size-8!" onClick={onClose}><X size={16} /></IconButton>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <code className="rounded-lg bg-black/30 px-3 py-2.5 font-mono text-[13px] whitespace-nowrap select-text">{code}</code>
        <Button onClick={() => attempt(t('Nicht kopiert'), () => navigator.clipboard.writeText(code)).then(setCopied)}>
          {copied ? <Check size={16} /> : <Copy size={16} />}{copied ? t('Kopiert') : t('Kopieren')}
        </Button>
      </div>
      <p className="text-xs leading-relaxed text-warn">{t('Bewahre den Code auf und gib ihn niemandem. Ohne ihn und ohne einen verbundenen PC sind die Daten auf dem Server verloren.')}</p>
    </div>
  )
}

/** Knopf, der vor dem Löschen noch einmal fragt */
function Confirm({ label, question, disabled, onConfirm }: { label: string; question: string; disabled: boolean; onConfirm: () => Promise<void> }) {
  const [asking, setAsking] = useState(false)
  if (!asking) return <Button disabled={disabled} onClick={() => setAsking(true)}>{label}</Button>
  return (
    <span className="flex items-center gap-1">
      <Button variant="danger" disabled={disabled} onClick={() => onConfirm().then(() => setAsking(false))}>{question}</Button>
      <IconButton label={t('Abbrechen')} onClick={() => setAsking(false)}><X size={17} /></IconButton>
    </span>
  )
}

/** Ein Schalter genügt. Nur auf einem weiteren PC kommt einmal der Code dazu. */
export function SyncSettings() {
  const sync = useStore((s) => s.sync)
  const [code, setCode] = useState<string | null>(null)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  if (!sync) return null
  const { status, remote, on, paused } = sync
  const needsCode = status === 'wrongCode' || (status === 'setup' && remote && !paused)

  const run = async (title: string, action: () => Promise<unknown>): Promise<void> => {
    setBusy(true)
    await attempt(title, action)
    setBusy(false)
  }
  const join = (text: string): Promise<void> => run(t('Nicht verbunden'), async () => { await api.syncJoin(text); setInput('') })
  const type = (text: string): void => {
    const next = tidy(text)
    setInput(next)
    // Sobald der Code vollständig ist, geht es ohne weiteren Klick los.
    if (next !== input && next.replaceAll('-', '').length === CODE_LENGTH) void join(next)
  }
  const toggle = (next: boolean): Promise<void> => next
    ? run(t('Sync nicht eingeschaltet'), async () => setCode(await api.syncOn()))
    : run(t('Nicht ausgeschaltet'), async () => { await api.syncOff(); setCode(null) })

  return (
    <div className="space-y-4">
      {needsCode ? (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void join(input) }}>
          <Field label={t('Mit deinen anderen PCs verbinden')} hint={t('Den Code zeigt dein anderer PC unter Einstellungen → Sync → Weiteren PC verbinden.')}>
            <input className="field font-mono" spellCheck={false} autoComplete="off" disabled={busy} value={input} placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX" onChange={(e) => type(e.target.value)} />
          </Field>
          {status === 'wrongCode' && <p role="status" className="text-xs leading-relaxed text-warn">{t('Der Stand auf dem Server gehört zu einem anderen Sync-Code. Gib den aktuellen Code ein.')}</p>}
          <Confirm
            label={t('Code verloren? Neu anfangen')} question={t('Daten auf dem Server ersetzen')} disabled={busy}
            onConfirm={() => run(t('Nicht neu angefangen'), async () => setCode(await api.syncReset()))}
          />
        </form>
      ) : (
        <div role="status">
          <Toggle
            label={t('Auf allen meinen PCs gleich')} hint={statusText(sync)} checked={on}
            disabled={busy || !(status === 'setup' || on)} onChange={(next) => void toggle(next)}
          />
        </div>
      )}
      {on && !needsCode && (code ? <CodePanel code={code} onClose={() => setCode(null)} /> : (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => run(t('Sync-Code nicht verfügbar'), async () => setCode(await api.syncCode()))}><MonitorSmartphone size={16} /> {t('Weiteren PC verbinden')}</Button>
          <Confirm label={t('Vom Server löschen')} question={t('Wirklich vom Server löschen')} disabled={busy || status !== 'ready'} onConfirm={() => run(t('Nicht gelöscht'), () => api.syncErase())} />
        </div>
      ))}
    </div>
  )
}
