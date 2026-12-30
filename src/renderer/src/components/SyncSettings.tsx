import { useState } from 'react'
import { Check, Copy, FolderOpen, X } from 'lucide-react'
import { t } from '../../../shared/i18n.ts'
import type { SyncStatus } from '../../../shared/types.ts'
import { api, attempt, useStore } from '../store.ts'
import { Button, Field, IconButton } from './ui.tsx'

function statusText(status: SyncStatus, remote: boolean): string {
  if (status === 'off') return t('Melde dich an, um deine Einstellungen auf mehreren PCs gleich zu halten.')
  if (status === 'connecting') return t('Verbindung wird aufgebaut …')
  if (status === 'failed') return t('Der Server ist gerade nicht erreichbar. Änderungen kommen an, sobald er wieder da ist.')
  if (status === 'unavailable') return t('In dieser Version ist noch kein Sync-Server eingetragen. Auf diesem PC gilt trotzdem alles in jeder Instanz.')
  if (status === 'ready') return t('Aktuell. Einstellungen, Design und Schlüssel sind auf allen deinen PCs gleich.')
  if (status === 'wrongCode') return t('Der Stand auf dem Server gehört zu einem anderen Sync-Code. Gib den aktuellen Code ein.')
  return remote
    ? t('Auf dem Server liegen schon deine Einstellungen. Gib den Sync-Code von deinem anderen PC ein. Du findest ihn dort an derselben Stelle.')
    : t('Einstellungen, Design und der Schlüssel deiner Nachrichten sind auf jedem deiner PCs gleich. Alles wird auf diesem PC verschlüsselt, der Server kann nichts lesen.')
}

function CodeBox({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <code className="field min-w-0 flex-1 font-mono text-sm break-all select-text">{code}</code>
        <Button onClick={() => attempt(t('Nicht kopiert'), () => navigator.clipboard.writeText(code)).then(setCopied)}>
          {copied ? <Check size={16} /> : <Copy size={16} />}{copied ? t('Kopiert') : t('Kopieren')}
        </Button>
      </div>
      <p className="text-xs leading-relaxed text-warn">
        {t('Schreib dir den Code auf und bewahre ihn sicher auf. Wer ihn hat und in deinen Minecraft-Account kommt, kann deine Nachrichten lesen. Ohne ihn und ohne einen verbundenen PC sind die Daten auf dem Server verloren.')}
      </p>
    </div>
  )
}

function EraseButton() {
  const [confirm, setConfirm] = useState(false)
  if (!confirm) return <Button onClick={() => setConfirm(true)}>{t('Vom Server löschen')}</Button>
  return (
    <span className="flex items-center gap-1">
      <Button variant="danger" onClick={() => attempt(t('Nicht gelöscht'), () => api.syncErase()).then(() => setConfirm(false))}>{t('Wirklich vom Server löschen')}</Button>
      <IconButton label={t('Abbrechen')} onClick={() => setConfirm(false)}><X size={17} /></IconButton>
    </span>
  )
}

export function SyncSettings() {
  const sync = useStore((s) => s.sync)
  const [code, setCode] = useState<string | null>(null)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  if (!sync) return null
  const { status, remote } = sync
  const needsCode = status === 'wrongCode' || (status === 'setup' && remote)

  const run = async (title: string, action: () => Promise<unknown>): Promise<void> => {
    setBusy(true)
    await attempt(title, action)
    setBusy(false)
  }

  return (
    <div className="space-y-4">
      <p role="status" className="text-sm leading-relaxed text-muted">{statusText(status, remote)}</p>
      {status === 'setup' && !remote && (
        <Button variant="primary" disabled={busy} onClick={() => run(t('Sync nicht eingerichtet'), async () => setCode(await api.syncCreate()))}>{t('Sync einrichten')}</Button>
      )}
      {needsCode && (
        <form
          className="space-y-3"
          onSubmit={(e) => { e.preventDefault(); void run(t('Nicht verbunden'), async () => { await api.syncJoin(input); setInput('') }) }}
        >
          <Field label={t('Sync-Code')}>
            <input className="field font-mono" spellCheck={false} autoComplete="off" value={input} placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX" onChange={(e) => setInput(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="primary" disabled={busy || !input.trim()}>{t('Verbinden')}</Button>
            <EraseButton />
          </div>
        </form>
      )}
      {status === 'ready' && code && <CodeBox code={code} />}
      {status === 'ready' && (
        <div className="flex flex-wrap gap-2">
          {!code && <Button onClick={() => run(t('Sync-Code nicht verfügbar'), async () => setCode(await api.syncCode()))}>{t('Sync-Code anzeigen')}</Button>}
          <Button disabled={busy} onClick={() => run(t('Nicht ausgeschaltet'), async () => { await api.syncLeave(); setCode(null) })}>{t('Auf diesem PC ausschalten')}</Button>
          <EraseButton />
        </div>
      )}
      <Button onClick={() => attempt(t('Ordner nicht geöffnet'), () => api.openSharedFolder())}><FolderOpen size={16} />{t('Gemeinsamen Ordner öffnen')}</Button>
    </div>
  )
}
