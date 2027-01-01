import { useEffect, useState } from 'react'
import { Music2, Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import type { MediaCommand } from '../../../shared/types.ts'
import { t } from '../../../shared/i18n.ts'
import { api, attempt, useStore } from '../store.ts'

const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/** Was gerade auf dem PC läuft, mit Steuerung. Ohne Musik ist nichts zu sehen. */
export function NowPlaying({ className = '' }: { className?: string }) {
  const media = useStore((s) => s.media)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    setNow(Date.now())
    if (!media?.playing) return
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [media])
  if (!media) return null

  const position = Math.max(0, Math.min(media.duration || Infinity, media.position + (media.playing ? (now - media.at) / 1000 : 0)))
  const control = (command: MediaCommand) => (): void => void attempt(t('Player reagiert nicht'), () => api.controlMedia(command))
  const button = 'grid size-8 place-items-center rounded-full text-ink/85 transition hover:bg-white/12 hover:text-ink active:scale-90'
  return (
    <section aria-label={t('Läuft gerade')} className={`glass animate-rise overflow-hidden rounded-2xl ${className}`}>
      <div className="relative flex items-center gap-3 p-3">
        {media.cover && <img src={media.cover} alt="" className="absolute inset-0 -z-10 size-full scale-125 object-cover opacity-35 blur-2xl" />}
        {media.cover
          ? <img key={media.cover} src={media.cover} alt="" className="animate-fade size-14 shrink-0 rounded-lg object-cover shadow-lg" />
          : <span className="grid size-14 shrink-0 place-items-center rounded-lg bg-white/10"><Music2 size={22} className="text-muted" /></span>}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold">{media.title}</p>
          <p className="truncate text-xs text-ink/75">{[media.artist, media.app].filter(Boolean).join(' · ')}</p>
          <div className="mt-1 -ml-2 flex items-center">
            <button type="button" aria-label={t('Vorheriger Titel')} onClick={control('previous')} className={button}><SkipBack size={15} fill="currentColor" /></button>
            <button type="button" aria-label={media.playing ? t('Pause') : t('Abspielen')} onClick={control('toggle')} className={button}>
              {media.playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
            </button>
            <button type="button" aria-label={t('Nächster Titel')} onClick={control('next')} className={button}><SkipForward size={15} fill="currentColor" /></button>
            {media.duration > 0 && <span className="ml-auto text-[11px] text-ink/70 tabular-nums">{clock(position)} / {clock(media.duration)}</span>}
          </div>
        </div>
      </div>
      {media.duration > 0 && (
        <div className="h-0.75 bg-white/12"><div className="h-full bg-accent-bright transition-[width] duration-500 ease-linear" style={{ width: `${(position / media.duration) * 100}%` }} /></div>
      )}
    </section>
  )
}
