import { APP_NAME } from '../../../shared/brand.ts'
import { Logo } from '../components/Logo.tsx'
import { LoginPanel } from '../components/LoginPanel.tsx'
import { UpdateBanner } from '../components/UpdateBanner.tsx'
import { WindowControls } from '../components/WindowControls.tsx'
import { Avatar } from '../components/ui.tsx'
import { api, attempt, useStore } from '../store.ts'
import { t } from '../../../shared/i18n.ts'

/** Erscheint ohne gültiges Microsoft-Konto. Überspringen geht, Minecraft startet dann aber nicht. */
export function Login() {
  const accounts = useStore((s) => s.accounts)
  const expired = accounts.find((a) => a.active && a.loginError)
  const others = accounts.filter((a) => !a.loginError)
  return (
    <div className="flex h-full flex-col">
      <header className="drag flex h-16 shrink-0 items-center justify-end px-4">
        <div className="no-drag flex items-center gap-1"><WindowControls /></div>
      </header>
      <UpdateBanner />
      <main className="grid min-h-0 flex-1 place-items-center overflow-y-auto px-6 pb-10">
        <section className="glass animate-rise w-full max-w-[420px] rounded-[32px] px-9 py-8 text-center">
          <Logo className="mx-auto size-18" />
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-balance">{expired ? t('Hallo {0}', expired.name) : t('Willkommen beim {0}', APP_NAME)}</h1>
          <p className="mx-auto mt-2 mb-7 max-w-72 text-sm leading-relaxed text-balance text-muted">{t('Melde dich mit deinem Microsoft-Konto an, um fortzufahren.')}</p>
          {others.length > 0 && (
            <div className="mb-4 space-y-2">
              {others.map((a) => (
                <button
                  key={a.uuid}
                  type="button"
                  onClick={() => attempt(t('Account nicht gewechselt'), () => api.selectAccount(a.uuid))}
                  className="flex h-13 w-full items-center gap-3 rounded-2xl bg-white/8 px-4 text-sm font-semibold transition hover:bg-white/14"
                >
                  <Avatar account={a} size={28} /> <span className="truncate">{t('Weiter als {0}', a.name)}</span>
                </button>
              ))}
            </div>
          )}
          <LoginPanel initialError={expired?.loginError} />
          <button type="button" onClick={() => useStore.setState({ guest: true })} className="mt-4 rounded-lg px-3 py-2 text-sm font-semibold text-muted transition hover:bg-white/8 hover:text-ink">
            {t('Ohne Anmeldung fortfahren')}
          </button>
          <p className="mt-1 text-xs text-muted">{t('Zum Spielen brauchst du ein Microsoft-Konto mit Minecraft.')}</p>
        </section>
      </main>
    </div>
  )
}
