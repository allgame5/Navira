import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Music2, Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import type { MediaCommand } from '../../../shared/types.ts'
import { t } from '../../../shared/i18n.ts'
import { api, attempt, useStore } from '../store.ts'

const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/** Zu langer Text wandert langsam hin und her, statt abgeschnitten zu werden. */
function Wandering({ children, className }: { children: string; className: string }) {
  const box = useRef<HTMLParagraphElement>(null)
  const [over, setOver] = useState(0)
  useLayoutEffect(() => {
    const element = box.current!
    const measure = (): void => setOver(Math.max(0, element.scrollWidth - element.clientWidth))
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    measure()
    return () => observer.disconnect()
  }, [children])
  return (
    <p ref={box} title={children} className={`overflow-hidden whitespace-nowrap ${over > 2 ? 'wander-box' : ''} ${className}`}>
      <span key={children} className={over > 2 ? 'wander' : ''} style={{ '--over': `${-over - 14}px`, animationDuration: `${6 + over / 14}s` } as CSSProperties}>{children}</span>
    </p>
  )
}

/** Was gerade auf dem PC läuft, mit Steuerung. Ohne Musik ist nichts zu sehen. */
export function NowPlaying({ className = '' }: { className?: string }) {
  const media = useStore((s) => s.media)
  const [now, setNow] = useState(Date.now)
  /** Stelle, an die gerade gezogen wird */
  const [target, setTarget] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    if (!media?.playing) return
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [media])
  if (!media) return null

  const { duration, playing, cover } = media
  const reached = Math.max(0, Math.min(duration || Infinity, media.position + (playing ? (now - media.at) / 1000 : 0)))
  const position = target ?? reached
  const control = (command: MediaCommand, to?: number): void => void attempt(t('Player reagiert nicht'), () => api.controlMedia(command, to))
  const release = (): void => {
    if (target === null) return
    control('seek', target)
    setTarget(null)
  }
  const skip = (label: string, command: MediaCommand, icon: ReactNode) => (
    <button type="button" aria-label={label} title={label} onClick={() => control(command)} className="grid size-8 place-items-center rounded-full text-ink/80 transition hover:bg-white/12 hover:text-ink active:scale-90">{icon}</button>
  )
  return (
    <section aria-label={t('Läuft gerade')} className={`glass animate-rise relative isolate overflow-hidden rounded-2xl p-3.5 ${className}`}>
      {cover
        ? <img key={`b${cover}`} src={cover} alt="" className="animate-fade absolute inset-0 -z-10 size-full scale-150 object-cover opacity-40 blur-2xl" />
        : <span className="absolute -top-16 -left-16 -z-10 size-48 rounded-full bg-accent opacity-30 blur-3xl" />}
      <div className="flex items-center gap-3">
        <span className={`relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl shadow-lg transition duration-500 ${playing ? '' : 'scale-95 brightness-75'}`}>
          {cover
            ? <img key={cover} src={cover} alt="" className="animate-fade size-full object-cover" />
            : <span className="grid size-full place-items-center bg-linear-135 from-accent-bright to-accent text-white"><Music2 size={24} /></span>}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-accent-bright">
            <span aria-hidden className={`equalizer ${playing ? '' : 'paused'}`}><i /><i /><i /></span>
            <span className="truncate">{media.app || t('Läuft gerade')}</span>
          </p>
          <Wandering className="mt-0.5 text-sm leading-snug font-bold">{media.title}</Wandering>
          {media.artist && <p className="truncate text-xs text-ink/75">{media.artist}</p>}
        </div>
      </div>
      {duration > 0 && (
        <input
          type="range" min={0} max={duration} step={1} value={Math.round(position)} disabled={!media.seek} aria-label={t('Stelle im Lied')} aria-valuetext={`${clock(position)} / ${clock(duration)}`}
          onChange={(e) => setTarget(Number(e.target.value))} onPointerUp={release} onKeyUp={release} onBlur={release}
          className="seek mt-3" style={{ '--done': `${(position / duration) * 100}%` } as CSSProperties}
        />
      )}
      <div className="mt-1 grid grid-cols-[1fr_auto_1fr] items-center text-[11px] text-ink/70 tabular-nums">
        <span>{duration > 0 && clock(position)}</span>
        <span className="flex items-center gap-2">
          {skip(t('Vorheriger Titel'), 'previous', <SkipBack size={16} fill="currentColor" />)}
          <button type="button" aria-label={playing ? t('Pause') : t('Abspielen')} onClick={() => control('toggle')} className="grid size-9 place-items-center rounded-full bg-ink text-[#0b0e16] shadow-md transition hover:scale-106 active:scale-92">
            {playing ? <Pause size={17} fill="currentColor" strokeWidth={0} /> : <Play size={17} fill="currentColor" strokeWidth={0} className="ml-0.5" />}
          </button>
          {skip(t('Nächster Titel'), 'next', <SkipForward size={16} fill="currentColor" />)}
        </span>
        <span className="text-right">{duration > 0 && clock(duration)}</span>
      </div>
    </section>
  )
}
