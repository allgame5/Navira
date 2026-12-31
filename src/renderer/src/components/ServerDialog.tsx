import { useEffect, useId, useState, type FormEvent } from 'react'
import { Play, Server } from 'lucide-react'
import { t } from '../../../shared/i18n.ts'
import { parseServer, serverFor } from '../../../shared/server.ts'
import type { Profile, ServerEntry } from '../../../shared/types.ts'
import { api, attempt, launchProfile, openDialog, saveSettings, useStore } from '../store.ts'
import { Button, Field, Modal, Toggle } from './ui.tsx'

function useServers(profileId: string | null): ServerEntry[] {
  const [servers, setServers] = useState<ServerEntry[]>([])
  useEffect(() => {
    let current = true
    api.listServers(profileId).then((list) => current && setServers(list), () => {})
    return () => { current = false }
  }, [profileId])
  return servers
}

/** Adressfeld mit Vorschlägen aus der Serverliste. Meldet beim Verlassen, aber nur eine gültige oder leere Adresse. */
export function ServerField({ label, hint, value, profileId, onCommit }: { label: string; hint?: string; value: string; profileId: string | null; onCommit: (address: string) => void }) {
  const [text, setText] = useState(value)
  const servers = useServers(profileId)
  const id = useId()
  useEffect(() => setText(value), [value])
  const wrong = !!text.trim() && !parseServer(text)
  const commit = (): void => {
    const next = parseServer(text)?.address ?? ''
    if (!wrong && next !== value) onCommit(next)
  }
  return (
    <Field label={label} hint={wrong ? <span className="text-warn">{t('Das ist keine gültige Serveradresse.')}</span> : hint}>
      <input className="field" list={id} spellCheck={false} aria-invalid={wrong} value={text} placeholder="play.beispiel.de" onChange={(e) => setText(e.target.value)} onBlur={commit} />
      <datalist id={id}>{servers.map((s) => <option key={s.address} value={s.address}>{s.name}</option>)}</datalist>
    </Field>
  )
}

/** Startet die Instanz und tritt gleich dem gewählten Server bei. */
export function ServerDialog({ profile: p }: { profile: Profile }) {
  const settings = useStore((s) => s.settings)!
  const busy = useStore((s) => Object.values(s.games).some((g) => g.status === 'preparing'))
  const servers = useServers(p.id)
  const usual = serverFor(p, settings)
  const [text, setText] = useState(settings.lastServer)
  const [always, setAlways] = useState(false)
  const typed = parseServer(text)

  const start = async (address: string): Promise<void> => {
    openDialog(null)
    if (always && !await attempt(t('Instanz nicht gespeichert'), () => api.updateProfile(p.id, { ...p, server: address }))) return
    await launchProfile(p, address)
  }
  const submit = (e: FormEvent): void => {
    e.preventDefault()
    if (!typed || busy) return
    void saveSettings({ lastServer: typed.address })
    void start(typed.address)
  }

  return (
    <Modal
      title={t('Server beitreten mit {0}', p.name)}
      onClose={() => openDialog(null)}
      footer={
        <>
          <div className="min-w-0 flex-1"><Toggle label={t('Für diese Instanz merken')} hint={t('Launch führt dann immer direkt dorthin.')} checked={always} onChange={setAlways} /></div>
          {usual && <Button className="ml-3" disabled={busy} onClick={() => void start('')}>{t('Ins Hauptmenü')}</Button>}
        </>
      }
    >
      <form onSubmit={submit} className="flex items-end gap-2.5">
        <div className="min-w-0 flex-1">
          <Field label={t('Serveradresse')}>
            <input className="field" autoFocus spellCheck={false} value={text} placeholder="play.beispiel.de" onChange={(e) => setText(e.target.value)} />
          </Field>
        </div>
        <Button type="submit" variant="primary" disabled={!typed || busy}><Play size={15} fill="currentColor" /> {t('Beitreten')}</Button>
      </form>
      {text.trim() && !typed && <p className="mt-1.5 text-xs text-warn">{t('Das ist keine gültige Serveradresse.')}</p>}
      <h3 className="mt-6 mb-2 text-sm font-semibold">{t('Deine Server')}</h3>
      {servers.length ? (
        <ul className="space-y-1.5">
          {servers.map((s) => (
            <li key={s.address} className="flex items-center gap-3 rounded-xl bg-white/5 p-2 pl-3.5">
              <Server size={17} className="shrink-0 text-muted" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{s.name}</span>
                {s.name !== s.address && <span className="block truncate text-xs text-muted">{s.address}</span>}
              </span>
              <Button aria-label={t('{0} beitreten', s.name)} disabled={busy} onClick={() => void start(s.address)}>{t('Beitreten')}</Button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm leading-relaxed text-muted">{t('Noch keine. Server, die du in Minecraft hinzufügst, stehen danach auch hier.')}</p>}
    </Modal>
  )
}
