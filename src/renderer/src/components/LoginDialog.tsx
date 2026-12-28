import { openDialog } from '../store.ts'
import { LoginPanel } from './LoginPanel.tsx'
import { Modal } from './ui.tsx'
import { t } from '../../../shared/i18n.ts'

export function LoginDialog() {
  const close = (): void => openDialog(null)
  return (
    <Modal title={t('Weiteren Account hinzufügen')} onClose={close}>
      <div className="mx-auto max-w-sm pt-2 text-center">
        <p className="mb-6 text-sm leading-relaxed text-muted">{t('Wähle auf der Microsoft-Seite das Konto, das du zusätzlich nutzen möchtest.')}</p>
        <LoginPanel onDone={close} />
      </div>
    </Modal>
  )
}
