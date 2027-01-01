import { Check, Download, ExternalLink, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { t } from '../../../../shared/i18n.ts'
import type { ContentType, InstallPlan, Profile, ProjectDetails } from '../../../../shared/types.ts'
import { formatBytes, formatCount, formatDate } from '../../format.ts'
import { api } from '../../store.ts'
import { Button, Empty, Modal, Segmented } from '../ui.tsx'
import { VERSION_LABELS } from './labels.ts'
import { ProjectIcon, RichText, Tags, VersionBadge } from './parts.tsx'

interface Props {
  type: ContentType
  projectId: string
  /** null = Modpack, das eine eigene Instanz wird */
  profile: Profile | null
  world?: string
  /** Installierte Version, leer = installiert, aber unbekannt, null = nicht installiert */
  installed: string | null
  /** Gehört zu einer Navira-Instanz, die Version gibt der Katalog vor */
  managed: boolean
  /** Warum sich gerade nichts installieren lässt */
  blocked: string | null
  onInstall: (title: string, versionId?: string) => void
  onClose: () => void
}

/** Übersicht vor dem Installieren: was es ist, welche Version kommt und was mitgeladen wird. */
export function ProjectDialog({ type, projectId, profile, world, installed, managed, blocked, onInstall, onClose }: Props) {
  const [details, setDetails] = useState<ProjectDetails | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<'about' | 'images' | 'versions'>('about')
  const [chosen, setChosen] = useState<string | null>(null)
  const [plan, setPlan] = useState<InstallPlan | null>(null)
  const [planError, setPlanError] = useState<string | null>(null)
  const profileId = profile?.id ?? null

  useEffect(() => {
    let current = true
    api.getProject(type, projectId, profileId).then((d) => current && setDetails(d), (e: Error) => current && setError(e.message))
    return () => { current = false }
  }, [type, projectId, profileId])

  const versions = details?.versions ?? []
  const recommended = versions.find((v) => v.type === 'release') ?? versions[0]
  const version = versions.find((v) => v.id === chosen) ?? versions.find((v) => v.id === installed) ?? recommended
  const versionId = version?.id
  const same = installed !== null && versionId === installed

  useEffect(() => {
    setPlan(null)
    setPlanError(null)
    if (type === 'modpack' || !profileId || !versionId || same || blocked) return
    let current = true
    api.planInstall(type, projectId, profileId, versionId, world).then((p) => current && setPlan(p), (e: Error) => current && setPlanError(e.message))
    return () => { current = false }
  }, [type, projectId, profileId, versionId, world, same, blocked])

  const extras = plan?.items.slice(1) ?? []
  const size = plan ? plan.items.reduce((sum, x) => sum + x.size, 0) : (version?.size ?? 0)

  return (
    <Modal
      wide
      title={details?.title ?? t('Wird geladen …')}
      onClose={onClose}
      footer={details && (
        <div className="flex w-full items-center gap-4">
          <div className="min-w-0 flex-1 text-sm" aria-live="polite">
            {managed ? <p className="text-muted">{t('Gehört zu dieser Navira-Instanz und wird mit ihr aktualisiert.')}</p>
              : blocked ? <p className="text-muted">{blocked}</p>
              : !version ? <p className="text-muted">{profile ? t('Für {0} gibt es davon keine passende Datei.', profile.mcVersion) : t('Keine Version gefunden.')}</p>
              : planError ? <p className="text-danger">{planError}</p>
              : same ? <p className="text-muted">{t('Diese Version ist installiert.')}</p>
              : (
                <>
                  <p className="truncate font-semibold">{version.number} · {formatBytes(size)}</p>
                  {extras.length > 0 && <p className="line-clamp-2 text-muted">{t('Wird mitinstalliert: {0}', extras.map((x) => x.title).join(', '))}</p>}
                  {!!plan?.conflicts.length && <p className="flex items-center gap-1.5 text-warn"><TriangleAlert size={14} className="shrink-0" /> {t('Verträgt sich nicht mit: {0}', plan.conflicts.join(', '))}</p>}
                </>
              )}
          </div>
          {same ? <span className="flex items-center gap-2 text-sm font-semibold text-ok"><Check size={16} /> {t('Installiert')}</span> : !managed && (
            <Button variant="primary" disabled={!!blocked || !version || !!planError || (type !== 'modpack' && !plan)} onClick={() => { onInstall(details.title, versionId); onClose() }}>
              <Download size={16} /> {installed !== null ? t('Version wechseln') : t('Installieren')}
            </Button>
          )}
        </div>
      )}
    >
      {error ? <Empty>{t('Übersicht nicht geladen: {0}', error)}</Empty> : !details ? <Empty>{t('Wird geladen …')}</Empty> : (
        <>
          <div className="flex gap-4">
            <ProjectIcon url={details.iconUrl} className="size-20" />
            <div className="min-w-0 flex-1">
              <p className="leading-relaxed">{details.description}</p>
              <div className="mt-2 flex flex-wrap gap-1.5"><Tags categories={details.categories} max={6} /></div>
            </div>
          </div>
          <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2">
            {[
              [t('Von'), details.author || '–'], [t('Downloads'), formatCount(details.downloads)], [t('Follower'), formatCount(details.follows)],
              [t('Aktualisiert'), formatDate(details.updated)], [t('Lizenz'), details.license || '–']
            ].map(([label, value]) => (
              <div key={label} className="max-w-56"><dt className="text-xs text-muted">{label}</dt><dd className="truncate text-sm font-semibold" title={value}>{value}</dd></div>
            ))}
          </dl>
          <div className="mt-5 mb-4 flex flex-wrap items-center justify-between gap-3">
            <Segmented
              value={tab}
              onChange={setTab}
              options={[
                { value: 'about', label: t('Beschreibung') },
                { value: 'images', label: t('Bilder ({0})', details.gallery.length), disabled: !details.gallery.length },
                { value: 'versions', label: t('Versionen ({0})', versions.length), disabled: !versions.length }
              ]}
            />
            <div className="flex gap-1">
              {([['Modrinth', details.url], [t('Quellcode'), details.sourceUrl], [t('Fehler melden'), details.issuesUrl]] as const).map(([label, url]) => url?.startsWith('https://') && (
                <button key={label} type="button" onClick={() => api.openExternal(url)} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-muted transition hover:bg-white/8 hover:text-ink">{label} <ExternalLink size={13} /></button>
              ))}
            </div>
          </div>
          {tab === 'about' && <RichText text={details.body} />}
          {tab === 'images' && (
            <ul className="grid grid-cols-2 gap-3">
              {details.gallery.map((g) => (
                <li key={g.url}><img src={g.url} alt={g.title} loading="lazy" className="aspect-video w-full rounded-lg bg-black/30 object-cover" />{g.title && <p className="mt-1 text-xs text-muted">{g.title}</p>}</li>
              ))}
            </ul>
          )}
          {tab === 'versions' && (
            <ul className="space-y-1.5">
              {versions.map((v) => (
                <li key={v.id} className={`rounded-xl border p-3 ${v.id === versionId ? 'border-accent-bright/60 bg-white/6' : 'border-white/8'}`}>
                  <label className="flex cursor-pointer items-center gap-3">
                    <input type="radio" name="version" className="size-4 accent-accent" checked={v.id === versionId} disabled={managed} onChange={() => setChosen(v.id)} />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">{v.number}</span>
                    {v.id === installed && <span className="text-xs font-semibold text-ok">{t('Installiert')}</span>}
                    {v.id === recommended?.id && <span className="rounded-md bg-ok/15 px-1.5 py-0.5 text-xs font-semibold text-ok">{t('Empfohlen')}</span>}
                    {v.id !== recommended?.id && <VersionBadge type={v.type} />}
                    <span className="text-xs text-muted tabular-nums" title={t(VERSION_LABELS[v.type])}>{formatDate(v.published)} · {formatBytes(v.size)}</span>
                  </label>
                  {v.changelog.trim() && (
                    <details className="mt-1 pl-7"><summary className="cursor-pointer text-xs font-semibold text-muted hover:text-ink">{t('Was ist neu?')}</summary><div className="pt-2"><RichText text={v.changelog} /></div></details>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Modal>
  )
}
