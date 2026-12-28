import { CircleAlert, CircleCheck, Info, MessageCircle, X } from 'lucide-react'
import type { Notice } from '../../../shared/types.ts'
import { dismissToast, showSocials, useStore } from '../store.ts'
import { IconButton } from './ui.tsx'
import { t } from '../../../shared/i18n.ts'

export function NoticeIcon({ kind }: { kind: Notice['kind'] }) {
  if (kind === 'error') return <CircleAlert size={18} className="mt-0.5 shrink-0 text-danger" aria-label={t('Fehler')} />
  if (kind === 'success') return <CircleCheck size={18} className="mt-0.5 shrink-0 text-ok" aria-label={t('Erfolg')} />
  if (kind === 'message') return <MessageCircle size={18} className="mt-0.5 shrink-0 text-accent-bright" aria-label={t('Nachricht')} />
  return <Info size={18} className="mt-0.5 shrink-0 text-accent-bright" aria-label={t('Hinweis')} />
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts)
  return (
    <div role="status" className="fixed right-5 bottom-5 z-50 flex w-88 flex-col gap-3">
      {toasts.map((toast) => (
        <div key={toast.id} className="animate-rise flex gap-3 glass rounded-2xl bg-panel/85! p-4">
          <NoticeIcon kind={toast.kind} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">{toast.title}</p>
            <p className="mt-0.5 line-clamp-5 text-sm leading-relaxed break-words text-muted select-text">{toast.body}</p>
            {toast.friendId && <button type="button" className="mt-1.5 text-sm font-semibold text-accent-bright hover:underline" onClick={() => { dismissToast(toast.id); showSocials(toast.friendId) }}>{t('Antworten')}</button>}
          </div>
          <IconButton label={t('Ausblenden')} className="-mt-1.5 -mr-1.5 size-8" onClick={() => dismissToast(toast.id)}><X size={15} /></IconButton>
        </div>
      ))}
    </div>
  )
}
