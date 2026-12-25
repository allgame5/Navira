import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'
import type { Notice } from '../../../shared/types.ts'
import { dismissToast, useStore } from '../store.ts'
import { IconButton } from './ui.tsx'

export function NoticeIcon({ kind }: { kind: Notice['kind'] }) {
  if (kind === 'error') return <CircleAlert size={18} className="mt-0.5 shrink-0 text-danger" aria-label="Fehler" />
  if (kind === 'success') return <CircleCheck size={18} className="mt-0.5 shrink-0 text-ok" aria-label="Erfolg" />
  return <Info size={18} className="mt-0.5 shrink-0 text-accent-bright" aria-label="Hinweis" />
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts)
  return (
    <div role="status" className="fixed right-5 bottom-5 z-50 flex w-88 flex-col gap-3">
      {toasts.map((t) => (
        <div key={t.id} className="animate-rise flex gap-3 rounded-2xl border border-white/10 bg-panel/95 p-4 shadow-2xl backdrop-blur-xl">
          <NoticeIcon kind={t.kind} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">{t.title}</p>
            <p className="mt-0.5 text-sm leading-relaxed break-words text-muted select-text">{t.body}</p>
          </div>
          <IconButton label="Ausblenden" className="-mt-1.5 -mr-1.5 size-8" onClick={() => dismissToast(t.id)}><X size={15} /></IconButton>
        </div>
      ))}
    </div>
  )
}
