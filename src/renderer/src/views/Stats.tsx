import { useEffect, useMemo, useState } from 'react'
import type { PlaySession } from '../../../shared/types.ts'
import { Console } from '../components/Console.tsx'
import { Crashes } from '../components/Crashes.tsx'
import { Empty, Page, Segmented } from '../components/ui.tsx'
import { formatDateTime, formatDuration } from '../format.ts'
import { api, attempt, useStore } from '../store.ts'import { locale, t } from '../../../shared/i18n.ts'


type Tab = 'overview' | 'console' | 'crashes'
const DAYS = 14

export function Stats() {
  const [tab, setTab] = useState<Tab>('overview')
  return (
    <Page
      title={t('Stats')}
      actions={<Segmented value={tab} onChange={setTab} options={[{ value: 'overview', label: t('Übersicht') }, { value: 'console', label: t('Konsole') }, { value: 'crashes', label: t('Abstürze') }]} />}
    >
      {tab === 'overview' ? <Overview /> : tab === 'console' ? <Console /> : <Crashes />}
    </Page>
  )
}

/** Verteilt die Spielzeit auf Kalendertage; Sitzungen über Mitternacht werden geteilt. */
function perDay(sessions: PlaySession[]): { start: Date; minutes: number }[] {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Array.from({ length: DAYS }, (_, i) => {
    const start = new Date(today)
    start.setDate(today.getDate() - (DAYS - 1 - i))
    const end = new Date(start)
    end.setDate(start.getDate() + 1)
    const ms = sessions.reduce((sum, s) => sum + Math.max(0, Math.min(+end, s.start + s.durationSec * 1000) - Math.max(+start, s.start)), 0)
    return { start, minutes: ms / 60_000 }
  })
}

const niceMax = (v: number): number => [10, 30, 60, 120, 240, 480, 720, 1440].find((n) => n >= v) ?? 1440

function PlayChart({ sessions }: { sessions: PlaySession[] }) {
  const days = useMemo(() => perDay(sessions), [sessions])
  const [hover, setHover] = useState<number | null>(null)
  const max = niceMax(Math.max(...days.map((d) => d.minutes)))
  return (
    <figure className="glass rounded-3xl p-6">
      <figcaption className="mb-5 font-bold">{t('Spielzeit pro Tag, letzte {0} Tage', DAYS)}</figcaption>
      <div className="flex gap-3">
        <div className="flex h-44 w-14 flex-col justify-between text-right text-xs text-muted tabular-nums">
          {[1, 0.5, 0].map((f) => <span key={f} className="leading-none">{max * f >= 60 ? t('{0} Std.', (max * f) / 60) : t('{0} Min.', max * f)}</span>)}
        </div>
        <div className="relative h-44 flex-1">
          {[0, 50, 100].map((t) => <span key={t} className="absolute inset-x-0 h-px bg-white/10" style={{ top: `${t}%` }} />)}
          <div className="absolute inset-0 flex">
            {days.map((d, i) => {
              const label = d.start.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })
              return (
                <div
                  key={i}
                  tabIndex={0}
                  role="img"
                  aria-label={`${label}: ${formatDuration(d.minutes * 60)}`}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  className="relative flex flex-1 items-end justify-center rounded-lg"
                >
                  <span className={`w-5 rounded-t bg-[#3b82f6] transition ${hover === i ? 'brightness-125' : ''}`} style={{ height: d.minutes ? `max(3px, ${(d.minutes / max) * 100}%)` : 0 }} />
                  <span className="absolute top-full mt-2 text-xs text-muted tabular-nums">{d.start.getDate()}.</span>
                  {hover === i && (
                    <span className={`pointer-events-none absolute top-2 z-10 rounded-xl border border-white/10 bg-panel px-3 py-2 text-xs whitespace-nowrap shadow-xl ${i > DAYS / 2 ? 'right-0' : 'left-0'}`}>
                      <b className="block text-sm">{formatDuration(d.minutes * 60)}</b>
                      <span className="text-muted">{label}</span>
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
      <div className="h-6" />
    </figure>
  )
}

function Overview() {
  const profiles = useStore((s) => s.profiles)
  const [sessions, setSessions] = useState<PlaySession[] | null>(null)
  useEffect(() => {
    void attempt(t('Statistik nicht geladen'), async () => setSessions(await api.listSessions()))
  }, [profiles])

  if (!sessions) return null
  if (!sessions.length) {
    return <div className="glass flex-1 rounded-3xl"><Empty>{t('Nach deiner ersten Runde siehst du hier Spielzeit und letzte Sitzungen.')}</Empty></div>
  }
  const total = sessions.reduce((sum, s) => sum + s.durationSec, 0)
  const facts = [
    [t('Gesamte Spielzeit'), formatDuration(total)],
    [t('Starts'), String(sessions.length)],
    [t('Längste Sitzung'), formatDuration(Math.max(...sessions.map((s) => s.durationSec)))]
  ]
  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
      <dl className="glass grid grid-cols-3 rounded-3xl p-6">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-1 text-2xl font-extrabold tracking-tight">{value}</dd>
          </div>
        ))}
      </dl>
      <PlayChart sessions={sessions} />
      <div className="glass rounded-3xl p-6">
        <h2 className="mb-3 font-bold">{t('Letzte Sitzungen')}</h2>
        <table className="w-full text-left text-sm">
          <thead className="text-muted">
            <tr><th className="py-2 font-medium">{t('Instanz')}</th><th className="font-medium">{t('Version')}</th><th className="font-medium">{t('Gestartet')}</th><th className="font-medium">{t('Dauer')}</th><th className="font-medium">{t('Ende')}</th></tr>
          </thead>
          <tbody>
            {sessions.slice(-20).reverse().map((s) => (
              <tr key={s.start} className="border-t border-white/8">
                <td className="py-2.5 font-semibold">{s.profileName}</td>
                <td>{s.version}</td>
                <td className="tabular-nums">{formatDateTime(s.start)}</td>
                <td className="tabular-nums">{formatDuration(s.durationSec)}</td>
                <td className={s.crashed ? 'text-danger' : 'text-muted'}>{s.crashed ? t('Abgestürzt') : t('Normal')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
