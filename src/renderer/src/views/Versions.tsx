import { useMemo, useState } from 'react'
import { Check, Download, Plus, RefreshCw, Search } from 'lucide-react'
import { LOADER_NAMES } from '../../../shared/types.ts'
import { Button, Empty, IconButton, Page, Segmented } from '../components/ui.tsx'
import { ProgressCard } from '../components/ProgressCard.tsx'
import { formatDate } from '../format.ts'
import { api, attempt, loadVersions, openDialog, saveSettings, useStore } from '../store.ts'
import { t } from '../../../shared/i18n.ts'


type Filter = 'release' | 'snapshot' | 'old' | 'installed'
const PAGE = 60
const TYPES = { release: 'Release', snapshot: 'Snapshot', old_beta: 'Beta', old_alpha: 'Alpha' }

export function Versions() {
  const versions = useStore((s) => s.versions)
  const error = useStore((s) => s.versionsError)
  const progress = useStore((s) => s.progress)
  const showSnapshots = useStore((s) => s.settings?.showSnapshots)
  const [filter, setFilter] = useState<Filter>(showSnapshots ? 'snapshot' : 'release')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)

  const shown = useMemo(
    () =>
      versions.filter(
        (v) =>
          v.id.toLowerCase().includes(query.trim().toLowerCase()) &&
          (filter === 'installed' ? v.installed : filter === 'old' ? v.type.startsWith('old') : v.type === filter)
      ),
    [versions, filter, query]
  )
  const pick = (f: Filter): void => {
    setFilter(f)
    setLimit(PAGE)
    if (f === 'release' || f === 'snapshot') void saveSettings({ showSnapshots: f === 'snapshot' })
  }

  return (
    <Page
      title={t('Versions')}
      actions={
        <>
          <Segmented value={filter} onChange={pick} options={[
            { value: 'release', label: t('Releases') }, { value: 'snapshot', label: t('Snapshots') }, { value: 'old', label: t('Beta und Alpha') }, { value: 'installed', label: t('Installiert') }
          ]} />
          <div className="relative">
            <Search size={16} className="absolute top-3 left-3.5 text-muted" />
            <input className="field w-48 pl-10" aria-label={t('Version suchen')} placeholder={t('Version suchen')} value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <IconButton label={t('Liste aktualisieren')} onClick={() => loadVersions(true)}><RefreshCw size={17} /></IconButton>
        </>
      }
    >
      {progress && <ProgressCard progress={progress} className="mb-4" />}
      <div className="glass min-h-0 flex-1 overflow-y-auto rounded-2xl p-2">
        {error && !versions.length ? (
          <Empty><div>{t('Versionsliste nicht geladen: {0}', error)}<br /><Button className="mt-4" onClick={() => loadVersions(true)}>{t('Erneut versuchen')}</Button></div></Empty>
        ) : !versions.length ? (
          <Empty>{t('Versionen werden geladen …')}</Empty>
        ) : !shown.length ? (
          <Empty>{query ? t('Keine Version passt zu „{0}“.', query) : t('Noch keine Version installiert. Beim ersten Start einer Instanz passiert das automatisch.')}</Empty>
        ) : (
          <ul>
            {shown.slice(0, limit).map((v) => (
              <li key={v.id} className="flex items-center gap-4 rounded-2xl py-2 pr-2 pl-4 hover:bg-white/5">
                <span className="w-[clamp(6rem,14vw,11rem)] truncate font-bold select-text">{v.id}</span>
                <span className="w-20 text-sm text-muted">{TYPES[v.type]}</span>
                <span className="w-28 text-sm text-muted tabular-nums">{formatDate(v.releaseTime)}</span>
                <span className="min-w-0 flex-1 truncate text-sm text-muted">{v.loaders.filter((l) => l !== 'vanilla').map((l) => LOADER_NAMES[l]).join(', ')}</span>
                {v.installed ? (
                  <span className="flex w-36 items-center justify-center gap-2 text-sm font-semibold text-ok"><Check size={16} /> {t('Installiert')}</span>
                ) : (
                  <Button className="w-36" disabled={!!progress} onClick={() => attempt(t('{0} nicht installiert', v.id), () => api.installVersion(v.id))}><Download size={16} />{t('Installieren')}</Button>
                )}
                <Button onClick={() => openDialog({ type: 'profile', profile: null, mcVersion: v.id })}><Plus size={16} />{t('Instanz')}</Button>
              </li>
            ))}
            {shown.length > limit && <li className="p-3 text-center"><Button onClick={() => setLimit(limit + PAGE)}>{t('Mehr anzeigen')}</Button></li>}
          </ul>
        )}
      </div>
    </Page>
  )
}
