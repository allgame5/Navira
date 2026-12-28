import { useState } from 'react'
import { ArrowDownToLine, ChevronDown, X } from 'lucide-react'
import { formatBytes } from '../format.ts'
import { api, attempt, useStore } from '../store.ts'
import { Button, IconButton } from './ui.tsx'
import { t } from '../../../shared/i18n.ts'

/** Dezente Leiste unter der Navigation: Version, Changelog, Download mit Fortschritt. */
export function UpdateBanner() {
  const update = useStore((s) => s.update)
  const dismissed = useStore((s) => s.dismissedUpdate)
  const [open, setOpen] = useState(false)
  if (!update?.version || dismissed === update.version) return null

  const { status, version, notes, percent, bytesPerSec, message } = update
  const loading = status === 'downloading'
  const text = loading
    ? t('Version {0} wird geladen', version)
    : status === 'ready' ? t('Version {0} ist bereit', version) : status === 'error' ? t('Version {0} wurde nicht geladen', version) : t('Version {0} ist verfügbar', version)
  const detail = loading
    ? `${Math.floor(percent)} %${bytesPerSec > 0 ? ` · ${formatBytes(bytesPerSec)}/s` : ''}`
    : status === 'ready' ? t('Wird spätestens beim Beenden installiert.') : (message ?? notes.split('\n')[0])

  return (
    <aside aria-label="Launcher-Update" className="glass animate-rise relative z-20 mx-8 mb-2 shrink-0 overflow-hidden rounded-2xl">
      <div className="flex items-center gap-4 py-2.5 pr-3 pl-4">
        <ArrowDownToLine size={18} className="shrink-0 text-accent-bright" />
        <p className="min-w-0 flex-1 truncate text-sm">
          <b>{text}</b> <span className={`ml-1.5 tabular-nums ${status === 'error' ? 'text-danger' : 'text-muted'}`}>{detail}</span>
        </p>
        {notes && (
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-semibold text-muted hover:text-ink">
            {t('Was ist neu')} <ChevronDown size={15} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        )}
        {loading ? (
          <Button className="py-2!" onClick={() => api.cancelUpdate()}>{t('Abbrechen')}</Button>
        ) : (
          <>
            <Button variant="primary" className="py-2!" onClick={() => attempt(t('Update nicht installiert'), () => api.installUpdate())}>
              {status === 'ready' ? t('Neu starten & installieren') : status === 'error' ? t('Erneut versuchen') : t('Herunterladen & Installieren')}
            </Button>
            <IconButton label={t('Später')} onClick={() => useStore.setState({ dismissedUpdate: version })}><X size={16} /></IconButton>
          </>
        )}
      </div>
      {open && notes && <div className="max-h-44 overflow-y-auto border-t border-white/8 px-5 py-3.5 text-sm leading-relaxed whitespace-pre-line text-ink/85 select-text">{notes}</div>}
      {loading && (
        <div role="progressbar" aria-label={t('Update-Download')} aria-valuenow={Math.floor(percent)} aria-valuemin={0} aria-valuemax={100} className="absolute inset-x-0 bottom-0 h-[3px] bg-white/10">
          <div className="h-full bg-accent-bright transition-[width] duration-200" style={{ width: `${percent}%` }} />
        </div>
      )}
    </aside>
  )
}
