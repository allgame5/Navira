import { useEffect, useState } from 'react'
import { CircleAlert, LoaderCircle } from 'lucide-react'
import { api, saveSettings, useStore } from '../store.ts'
import { Button, Field } from './ui.tsx'import { t } from '../../../shared/i18n.ts'


const REGISTER_URL = 'https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade'

const MicrosoftIcon = () => (
  <svg viewBox="0 0 21 21" className="size-[18px]" aria-hidden="true">
    <path fill="#f25022" d="M0 0h10v10H0z" />
    <path fill="#7fba00" d="M11 0h10v10H11z" />
    <path fill="#00a4ef" d="M0 11h10v10H0z" />
    <path fill="#ffb900" d="M11 11h10v10H11z" />
  </svg>
)

/** Anmeldung mit Warte- und Fehlerzustand. Genutzt vom Login-Screen und vom Dialog für weitere Accounts. */
export function LoginPanel({ initialError = null, onDone }: { initialError?: string | null; onDone?: () => void }) {
  const phase = useStore((s) => s.loginPhase)
  const builtIn = useStore((s) => s.system?.builtInClientId ?? false)
  const saved = useStore((s) => s.settings?.msClientId ?? '')
  const [clientId, setClientId] = useState(saved)
  const [setup, setSetup] = useState(!builtIn && !saved)
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState(initialError)
  useEffect(() => setError(initialError), [initialError])
  // Wird die Ansicht verlassen, soll kein Login im Hintergrund weiterlaufen.
  useEffect(() => () => void api.cancelLogin(), [])

  const login = async (): Promise<void> => {
    setError(null)
    setWaiting(true)
    setSetup(false)
    useStore.setState({ loginPhase: 'browser' })
    try {
      if (clientId.trim() !== saved) await saveSettings({ msClientId: clientId })
      await api.login()
      onDone?.()
    } catch (e) {
      const { message } = e as Error
      if (!/abgebrochen|cancelled/i.test(message)) setError(message)
      if (/client[- ]ID/i.test(message)) setSetup(true)
    }
    setWaiting(false)
  }

  return (
    <div>
      {error && (
        <div role="alert" className="animate-pop mb-5 flex gap-3 rounded-2xl border border-danger/25 bg-danger/10 p-4 text-left text-sm leading-relaxed">
          <CircleAlert size={18} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
          <span className="min-w-0 break-words select-text">{error}</span>
        </div>
      )}
      {waiting ? (
        <div className="animate-pop">
          <div role="status" className="flex h-13 items-center justify-center gap-3 rounded-2xl bg-white/8 text-sm font-semibold">
            <LoaderCircle size={18} className="animate-spin text-accent-bright" />
            {phase === 'finishing' ? t('Minecraft-Profil wird geladen…') : t('Warte auf Anmeldung im Browser…')}
          </div>
          <Button className="mt-3 w-full bg-transparent! text-muted hover:text-ink" onClick={() => api.cancelLogin()}>{t('Abbrechen')}</Button>
        </div>
      ) : (
        <button
          type="button"
          disabled={!builtIn && !clientId.trim()}
          onClick={login}
          className="flex h-13 w-full items-center justify-center gap-3 rounded-2xl bg-white text-[15px] font-bold text-[#1b2030] shadow-xl shadow-black/25 transition hover:bg-[#e6ecf8] active:scale-[0.99] disabled:pointer-events-none disabled:opacity-50"
        >
          <MicrosoftIcon />{t('Mit Microsoft anmelden')}
        </button>
      )}
      {!builtIn && !waiting && (
        <div className="mt-4 text-left">
          <button type="button" aria-expanded={setup} onClick={() => setSetup(!setup)} className="mx-auto block rounded-lg px-2 py-1 text-xs font-semibold text-muted hover:text-ink">
            {t('Client-ID einrichten')}
          </button>
          {setup && (
            <div className="animate-pop mt-3 rounded-2xl bg-black/25 p-4">
              <Field label={t('Microsoft-Client-ID')} hint={t('Einmalig nötig: eine kostenlose App-Registrierung bei Microsoft und die Freigabe für die Minecraft-API. Die Schritte stehen im README.')}>
                <input className="field font-mono text-xs!" value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="00000000-0000-0000-0000-000000000000" spellCheck={false} />
              </Field>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button className="px-2! text-xs!" onClick={() => api.openExternal(REGISTER_URL)}>{t('App registrieren')}</Button>
                <Button className="px-2! text-xs!" onClick={() => api.openExternal('https://aka.ms/mce-reviewappid')}>{t('Freigabe beantragen')}</Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
