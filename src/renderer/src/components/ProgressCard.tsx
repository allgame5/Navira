import { X } from 'lucide-react'
import type { Progress } from '../../../shared/types.ts'
import { formatBytes } from '../format.ts'
import { api } from '../store.ts'
import { IconButton } from './ui.tsx'
import { t } from '../../../shared/i18n.ts'


export function ProgressCard({ progress, className = '' }: { progress: Progress; className?: string }) {
  const known = progress.totalBytes > 0
  return (
    <div className={`glass rounded-2xl py-3.5 pr-2.5 pl-5 ${className}`}>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate font-semibold">{progress.stage}</span>
            {known && <span className="font-bold tabular-nums">{Math.floor(progress.percent)} %</span>}
          </div>
          <div role="progressbar" aria-label={progress.stage} aria-valuenow={known ? Math.floor(progress.percent) : undefined} aria-valuemin={0} aria-valuemax={100} className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/12">
            <div className={`h-full rounded-full bg-accent-bright transition-[width] duration-200 ${known ? '' : 'w-1/4 animate-pulse'}`} style={known ? { width: `${progress.percent}%` } : undefined} />
          </div>
          {known && (
            <p className="mt-1.5 text-xs text-muted tabular-nums">
              {t('{0} von {1}', formatBytes(progress.doneBytes), formatBytes(progress.totalBytes))}
              {progress.bytesPerSec > 0 && ` · ${formatBytes(progress.bytesPerSec)}/s`}
            </p>
          )}
        </div>
        <IconButton label={t('Abbrechen')} onClick={() => api.cancelJob()}><X size={17} /></IconButton>
      </div>
    </div>
  )
}
