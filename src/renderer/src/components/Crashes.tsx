import { useEffect, useState } from 'react'
import type { CrashReport } from '../../../shared/types.ts'
import { formatDateTime } from '../format.ts'
import { api, attempt, useStore } from '../store.ts'
import { Empty } from './ui.tsx'
import { t } from '../../../shared/i18n.ts'

export function Crashes() {
  const profiles = useStore((s) => s.profiles)
  const [list, setList] = useState<CrashReport[] | null>(null)
  const [open, setOpen] = useState<{ path: string; text: string } | null>(null)
  useEffect(() => {
    void attempt(t('Absturzberichte nicht geladen'), async () => setList(await api.listCrashes()))
  }, [profiles])

  if (!list) return null
  if (!list.length) return <div className="glass flex-1 rounded-2xl"><Empty>{t('Keine Abstürze. Falls Minecraft abstürzt, findest du den Bericht hier.')}</Empty></div>
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[320px_1fr] gap-4">
      <ul className="glass overflow-y-auto rounded-2xl p-2">
        {list.map((c) => (
          <li key={c.path}>
            <button
              type="button"
              aria-pressed={open?.path === c.path}
              onClick={() => attempt(t('Bericht nicht geöffnet'), async () => setOpen({ path: c.path, text: await api.readCrash(c.path) }))}
              className={`w-full rounded-2xl p-3.5 text-left transition ${open?.path === c.path ? 'bg-white/12' : 'hover:bg-white/6'}`}
            >
              <span className="block truncate text-sm font-bold">{c.title}</span>
              <span className="mt-0.5 block text-xs text-muted">{c.profileName} · {formatDateTime(c.time)}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="glass min-h-0 rounded-2xl p-4">
        {open ? <pre tabIndex={0} className="h-full overflow-auto rounded-2xl bg-black/45 p-4 font-mono text-xs leading-relaxed select-text">{open.text}</pre> : <Empty>{t('Wähle links einen Bericht aus.')}</Empty>}
      </div>
    </div>
  )
}
