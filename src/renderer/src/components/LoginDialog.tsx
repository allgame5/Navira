import { openDialog, useSignedIn } from '../store.ts'
import { LoginPanel } from './LoginPanel.tsx'
import { Modal } from './ui.tsx'
import { t } from '../../../shared/i18n.ts'

export function LoginDialog() {
  const signedIn = useSignedIn()
  const close = (): void => openDialog(null)
  return (
    <Modal title={signedIn ? t('Weiteren Account hinzufügen') : t('Anmelden')} onClose={close}>
      <div className="mx-auto max-w-sm pt-2 text-center">
        <p className="mb-6 text-sm leading-relaxed text-muted">{signedIn ? t('Wähle auf der Microsoft-Seite das Konto, das du zusätzlich nutzen möchtest.') : t('Zum Spielen brauchst du ein Microsoft-Konto mit Minecraft.')}</p>
        <LoginPanel onDone={close} />
      </div>
    </Modal>
  )
}
