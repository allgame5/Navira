import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, Save, Search, Trash2 } from 'lucide-react'
import type { LogLevel } from '../../../shared/types.ts'
import { api, attempt, useStore } from '../store.ts'
import { Button, Empty, IconButton, Segmented } from './ui.tsx'import { locale, t } from '../../../shared/i18n.ts'


const VISIBLE = 1000
const COLORS: Record<LogLevel, string> = { DEBUG: 'text-muted', INFO: 'text-ink/90', WARN: 'text-warn', ERROR: 'text-danger', FATAL: 'text-danger font-bold' }
type Filter = 'all' | 'warn' | 'error'

export function Console() {
  const logs = useStore((s) => s.logs)
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [follow, setFollow] = useState(true)
  const box = useRef<HTMLDivElement>(null)

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return logs
      .filter((l) => (filter === 'all' || l.level === 'ERROR' || l.level === 'FATAL' || (filter === 'warn' && l.level === 'WARN')) && (!q || l.text.toLowerCase().includes(q)))
      .slice(-VISIBLE)
  }, [logs, filter, query])

  useLayoutEffect(() => {
    if (follow && box.current) box.current.scrollTop = box.current.scrollHeight
  }, [shown, follow])
  useEffect(() => setFollow(true), [filter, query])

  return (
    <div className="glass flex min-h-0 flex-1 flex-col rounded-2xl p-4">
      <div className="mb-3 flex items-center gap-3">
        <Segmented value={filter} onChange={setFilter} options={[{ value: 'all', label: t('Alle') }, { value: 'warn', label: t('Ab Warnung') }, { value: 'error', label: t('Nur Fehler') }]} />
        <div className="relative flex-1">
          <Search size={16} className="absolute top-3 left-3.5 text-muted" />
          <input className="field pl-10" aria-label={t('Log durchsuchen')} placeholder={t('Log durchsuchen')} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <IconButton label={t('Log speichern')} onClick={() => attempt(t('Log nicht gespeichert'), () => api.exportLogs())}><Save size={17} /></IconButton>
        <IconButton label={t('Konsole leeren')} onClick={() => attempt(t('Konsole nicht geleert'), async () => { await api.clearLogs(); useStore.setState({ logs: [] }) })}><Trash2 size={17} /></IconButton>
      </div>
      <div className="relative min-h-0 flex-1">
        <div
          ref={box}
          tabIndex={0}
          role="log"
          aria-label={t('Konsole')}
          onScroll={(e) => { const t = e.currentTarget; setFollow(t.scrollHeight - t.scrollTop - t.clientHeight < 40) }}
          className="h-full overflow-y-auto rounded-2xl bg-black/45 p-4 font-mono text-xs leading-relaxed select-text"
        >
          {shown.length ? shown.map((l) => (
            <div key={l.id} className="flex gap-3">
              <span className="shrink-0 text-muted tabular-nums">{new Date(l.time).toLocaleTimeString(locale())}</span>
              <span className="w-28 shrink-0 truncate text-muted" title={l.source}>{l.source}</span>
              <span className={`w-11 shrink-0 ${COLORS[l.level]}`}>{l.level}</span>
              <span className={`min-w-0 break-words whitespace-pre-wrap ${COLORS[l.level]}`}>{l.text}</span>
            </div>
          )) : <Empty>{logs.length ? t('Keine Zeile passt zum Filter.') : t('Die Ausgabe von Launcher und Minecraft erscheint hier live.')}</Empty>}
        </div>
        {!follow && <Button className="absolute right-5 bottom-4 bg-panel! shadow-xl" onClick={() => setFollow(true)}><ArrowDown size={15} />{t('Zum Ende')}</Button>}
      </div>
    </div>
  )
}
