import { useCallback, useEffect, useRef, useState } from 'react'
import { t } from '../../../shared/i18n.ts'
import { CONTENT_TYPES, type ContentInfo, type ContentType, type InstalledContent } from '../../../shared/types.ts'
import { Discover } from '../components/content/Discover.tsx'
import { Installed } from '../components/content/Installed.tsx'
import { plain, TYPE_LABELS } from '../components/content/labels.ts'
import { ProjectDialog } from '../components/content/ProjectDialog.tsx'
import { ProgressCard } from '../components/ProgressCard.tsx'
import { Button, Empty, Page, Segmented } from '../components/ui.tsx'
import { api, attempt, openDialog, pushNotice, selectProfile, useActiveProfile, useStore } from '../store.ts'

export function Browse() {
  const profiles = useStore((s) => s.profiles)
  const progress = useStore((s) => s.progress)
  const profile = useActiveProfile()
  const [type, setType] = useState<ContentType>('mod')
  const [tab, setTab] = useState<'discover' | 'installed'>('discover')
  const [installed, setInstalled] = useState<InstalledContent[]>([])
  const [infos, setInfos] = useState<Map<string, ContentInfo> | null>(null)
  const [worlds, setWorlds] = useState<string[]>([])
  const [world, setWorld] = useState('')
  const [installing, setInstalling] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)

  const pack = type === 'modpack'
  // Modpacks werden eine eigene Instanz und brauchen deshalb keine ausgewählte.
  const id = pack ? null : (profile?.id ?? null)
  const noLoader = type === 'mod' && profile?.loader === 'vanilla'
  const noWorld = type === 'datapack' && !worlds.includes(world)
  const place = type === 'datapack' && world ? world : undefined

  useEffect(() => {
    if (type !== 'datapack' || !id) return
    let current = true
    void api.listWorlds(id).catch((): string[] => []).then((list) => {
      if (!current) return
      setWorlds(list)
      setWorld((w) => (list.includes(w) ? w : (list[0] ?? '')))
    })
    return () => { current = false }
  }, [type, id])

  // Zählt mit, damit eine späte Antwort nicht die Liste einer anderen Auswahl überschreibt.
  const listId = useRef(0)
  const reload = useCallback(async () => {
    const current = ++listId.current
    const list = id && type !== 'modpack' ? await api.listContent(type, id, place).catch(() => []) : []
    if (current !== listId.current) return
    setInstalled(list)
    if (!id || type === 'modpack' || !list.length) return
    // Ohne Internet bleiben Name und Dateiname aus der Liste.
    const details = await api.inspectContent(type, id, place).catch(() => null)
    if (details && current === listId.current) setInfos(new Map(details.map((m) => [plain(m.file), m])))
  }, [id, type, place])
  useEffect(() => {
    setInstalled([])
    setInfos(null)
    setOpen(null)
    void reload()
  }, [reload])

  const install = async (projectId: string, title: string, versionId?: string): Promise<boolean> => {
    setInstalling(projectId)
    const ok = await attempt(t('{0} nicht installiert', title), async () => {
      if (type === 'modpack') return void (await selectProfile((await api.installModpack(projectId, versionId)).id))
      const [, ...deps] = await api.installContent(type, projectId, id!, place, versionId)
      pushNotice({
        id: crypto.randomUUID(), kind: 'success', time: Date.now(), title: t('{0} ist installiert', title),
        body: deps.length ? t('Für {0}, zusammen mit {1}.', profile!.name, deps.join(', ')) : t('Für {0}.', profile!.name)
      })
    })
    setInstalling(null)
    void reload()
    return ok
  }
  const installMissing = async (missing: ContentInfo['missing']): Promise<void> => {
    for (const m of missing) if (!(await install(m.projectId, m.title))) return
  }

  const present = new Set(pack ? profiles.flatMap((p) => p.pack?.projectId ?? []) : [
    ...installed.flatMap((i) => i.projectId ?? []), ...[...(infos?.values() ?? [])].flatMap((i) => i.projectId ?? [])
  ])
  const opened = open ? [...(infos?.values() ?? [])].find((i) => i.projectId === open) : undefined
  const blocked = installing || (pack && progress) ? t('Warte, bis der laufende Download fertig ist.') : noWorld ? t('Wähle zuerst eine Welt für das Datapack.') : null

  const hint =
    type === 'shader' ? t('Shader brauchen im Spiel einen Shader-Mod, zum Beispiel Iris.')
    : pack ? t('Ein Modpack wird als eigene Instanz angelegt, mit passender Version und passendem Loader.')
    : type === 'datapack' && !worlds.length && profile ? t('{0} hat noch keine Welt. Lege zuerst im Spiel eine an.', profile.name)
    : null

  return (
    <Page
      title="Browse"
      actions={!pack && (
        <>
          <Segmented value={tab} onChange={setTab} options={[{ value: 'discover', label: t('Entdecken') }, { value: 'installed', label: t('Installiert ({0})', installed.length) }]} />
          {profile && (
            <select className="field w-52!" aria-label={t('Instanz')} value={profile.id} onChange={(e) => selectProfile(e.target.value)}>
              {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          )}
        </>
      )}
    >
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Segmented value={type} onChange={setType} options={CONTENT_TYPES.map((value) => ({ value, label: t(TYPE_LABELS[value]) }))} />
        {type === 'datapack' && worlds.length > 0 && (
          <select className="field w-48!" aria-label={t('Welt')} value={world} onChange={(e) => setWorld(e.target.value)}>
            {worlds.map((w) => <option key={w}>{w}</option>)}
          </select>
        )}
        {hint && <p className="min-w-60 flex-1 text-sm text-muted">{hint}</p>}
      </div>
      {progress && <ProgressCard progress={progress} className="animate-rise mb-3" />}

      {!pack && !profile ? <div className="glass min-h-0 flex-1 rounded-2xl"><Empty>{t('Lege zuerst eine Instanz an.')}</Empty></div> : noLoader && profile ? (
        <div className="glass min-h-0 flex-1 rounded-2xl">
          <Empty>
            <div>
              {t('{0} läuft ohne Loader. Mods brauchen Fabric, Forge, NeoForge oder Quilt.', profile.name)}<br />
              <Button className="mt-4" onClick={() => openDialog({ type: 'profile', profile })}>{t('Instanz bearbeiten')}</Button>
            </div>
          </Empty>
        </div>
      ) : type === 'modpack' || tab === 'discover' ? (
        // Mit der Art wechseln auch die Kategorien, deshalb beginnen die Filter dann neu.
        <Discover
          key={type} type={type} profile={pack ? null : profile!} present={present} installing={installing}
          disabled={noWorld || (pack && !!progress)} onInstall={(hit) => void install(hit.id, hit.title)} onOpen={setOpen}
        />
      ) : (
        <Installed
          key={`${type}:${id}:${place}`} type={type} profile={profile!} world={place} installed={installed} infos={infos}
          busy={!!progress || !!installing} reload={reload} onOpen={setOpen} onInstallMissing={(m) => void installMissing(m)}
        />
      )}

      {open && (
        <ProjectDialog
          key={open} type={type} projectId={open} profile={pack ? null : profile!} world={place}
          installed={pack ? null : opened ? (opened.versionId ?? '') : present.has(open) ? '' : null} managed={opened?.managed ?? false}
          blocked={blocked} onInstall={(title, versionId) => void install(open, title, versionId)} onClose={() => setOpen(null)}
        />
      )}
    </Page>
  )
}
