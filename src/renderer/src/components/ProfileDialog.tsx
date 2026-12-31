import { useEffect, useState } from 'react'
import { FolderOpen, ImagePlus, Trash2, Wrench } from 'lucide-react'
import { LOADER_NAMES, LOADERS, type LoaderVersion, type Profile, type ProfileInput } from '../../../shared/types.ts'
import { formatRam } from '../format.ts'
import { imageUrl, PRESETS } from '../images.ts'
import { api, attempt, latestNavira, openDialog, selectProfile, useStore } from '../store.ts'
import { ServerField } from './ServerDialog.tsx'
import { Button, Field, IconButton, Modal, Segmented, Toggle } from './ui.tsx'
import { t } from '../../../shared/i18n.ts'

const randomPreset = (): string => {
  const names = Object.keys(PRESETS)
  return `preset:${names[Math.floor(Math.random() * names.length)]}`
}

export function ProfileDialog({ profile, mcVersion }: { profile: Profile | null; mcVersion?: string }) {
  const versions = useStore((s) => s.versions)
  const settings = useStore((s) => s.settings)!
  const system = useStore((s) => s.system)!
  const [snapshots, setSnapshots] = useState(settings.showSnapshots)
  const [loaders, setLoaders] = useState<LoaderVersion[]>([])
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [trashFiles, setTrashFiles] = useState(false)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState<ProfileInput>(
    () =>
      profile ?? {
        name: '',
        subtitle: '',
        mcVersion: mcVersion ?? versions.find((v) => v.type === 'release')?.id ?? '',
        loader: 'vanilla',
        loaderVersion: null,
        ramMb: null,
        image: randomPreset(),
        gameDir: null,
        jvmArgs: '',
        group: null,
        shared: null,
        server: null
      }
  )
  const [join, setJoin] = useState(!!form.server)
  const groups = [...new Set(useStore((s) => s.profiles).flatMap((p) => p.group ?? []))].sort()
  const change = (patch: Partial<ProfileInput>): void => setForm((f) => ({ ...f, ...patch }))
  const close = (): void => openDialog(null)

  const version = versions.find((v) => v.id === form.mcVersion)
  const loaderMissing = !!version && !version.loaders.includes(form.loader)
  // Die neueste Navira-Instanz gehört fest zur Startseite.
  const permanent = useStore((s) => latestNavira(s.profiles)?.id === profile?.id && !!profile)
  const listed = versions.filter((v) => v.type === 'release' || snapshots || v.id === form.mcVersion)
  const autoName = `${form.mcVersion}${form.loader === 'vanilla' ? '' : ` ${LOADER_NAMES[form.loader]}`}`

  useEffect(() => {
    if (form.loader === 'vanilla' || !form.mcVersion) return
    let current = true
    setLoaders([])
    api.listLoaderVersions(form.loader, form.mcVersion).then((l) => current && setLoaders(l), () => {})
    return () => { current = false }
  }, [form.loader, form.mcVersion])

  const save = async (): Promise<void> => {
    setBusy(true)
    const input = { ...form, name: form.name.trim() || autoName }
    const ok = await attempt(t('Instanz nicht gespeichert'), async () => {
      const saved = profile ? await api.updateProfile(profile.id, input) : await api.createProfile(input)
      if (!profile) await selectProfile(saved.id)
    })
    setBusy(false)
    if (ok) close()
  }
  const remove = async (): Promise<void> => {
    if (await attempt(t('Instanz nicht gelöscht'), () => api.deleteProfile(profile!.id, trashFiles))) close()
  }

  return (
    <Modal
      title={profile ? t('Instanz bearbeiten') : t('Neue Instanz')}
      onClose={close}
      footer={
        confirmDelete ? (
          <>
            <div className="mr-auto">
              {profile?.gameDir ? (
                <p className="text-sm">{t('Dein eigener Spielordner bleibt erhalten.')}</p>
              ) : (
                <label className="flex items-center gap-2.5 text-sm">
                  <input type="checkbox" className="size-4 accent-accent" checked={trashFiles} onChange={(e) => setTrashFiles(e.target.checked)} />
                  {t('Auch Welten und Mods in den Papierkorb')}
                </label>
              )}
            </div>
            <Button onClick={() => setConfirmDelete(false)}>{t('Behalten')}</Button>
            <Button variant="danger" onClick={remove}>{t('Instanz löschen')}</Button>
          </>
        ) : (
          <>
            {profile && (
              <>
                {!permanent && <IconButton label={t('Instanz löschen')} className="hover:text-danger!" onClick={() => setConfirmDelete(true)}><Trash2 size={17} /></IconButton>}
                <IconButton label={t('Ordner öffnen')} onClick={() => attempt(t('Ordner nicht geöffnet'), () => api.openProfileFolder(profile.id))}><FolderOpen size={17} /></IconButton>
                <IconButton label={t('Dateien prüfen und reparieren')} onClick={() => { close(); void attempt(t('Reparatur fehlgeschlagen'), () => api.repair(profile.id)) }}><Wrench size={17} /></IconButton>
              </>
            )}
            <Button className="ml-auto" onClick={close}>{t('Abbrechen')}</Button>
            <Button variant="primary" disabled={busy || !form.mcVersion || loaderMissing} onClick={save}>{profile ? t('Speichern') : t('Instanz erstellen')}</Button>
          </>
        )
      }
    >
      <div className="grid grid-cols-2 gap-x-5 gap-y-5">
        <Field label={t('Name')}>
          <input className="field" value={form.name} maxLength={60} placeholder={autoName} onChange={(e) => change({ name: e.target.value })} />
        </Field>
        <Field label={t('Untertitel')}>
          <input className="field" value={form.subtitle} maxLength={140} placeholder={t('Erscheint unter dem Titel')} onChange={(e) => change({ subtitle: e.target.value })} />
        </Field>

        <Field label={t('Minecraft-Version')}>
          <select className="field" value={form.mcVersion} onChange={(e) => change({ mcVersion: e.target.value, loaderVersion: null })}>
            {!version && <option value={form.mcVersion}>{form.mcVersion || t('Versionen nicht geladen')}</option>}
            {listed.map((v) => <option key={v.id} value={v.id}>{v.id}{v.installed ? ` (${t('installiert')})` : ''}</option>)}
          </select>
        </Field>
        <div className="flex h-10 flex-col justify-center self-end">
          <Toggle label={t('Snapshots und alte Versionen')} checked={snapshots} onChange={setSnapshots} />
        </div>
        <div className="col-span-2">
          <span className="mb-1.5 block text-sm font-semibold">{t('Loader')}</span>
          <Segmented value={form.loader} onChange={(loader) => change({ loader, loaderVersion: null })} options={LOADERS.map((l) => ({ value: l, label: LOADER_NAMES[l], disabled: !!version && !version.loaders.includes(l) }))} />
          {loaderMissing && <p className="mt-1.5 text-xs text-warn">{t('{0} gibt es für Minecraft {1} nicht.', LOADER_NAMES[form.loader], form.mcVersion)}</p>}
        </div>
        {form.loader !== 'vanilla' && !loaderMissing && (
          <Field label={t('{0}-Version', LOADER_NAMES[form.loader])}>
            <select className="field" value={form.loaderVersion ?? ''} onChange={(e) => change({ loaderVersion: e.target.value || null })}>
              <option value="">{t('Immer die neueste stabile')}</option>
              {form.loaderVersion && !loaders.some((l) => l.version === form.loaderVersion) && <option>{form.loaderVersion}</option>}
              {loaders.map((l) => <option key={l.version} value={l.version}>{l.version}{l.stable ? ` (${t('empfohlen')})` : ''}</option>)}
            </select>
          </Field>
        )}

        <div className="col-span-2">
          <span className="mb-1.5 block text-sm font-semibold">{t('Bild')}</span>
          <div className="grid grid-cols-5 gap-2.5">
            {[...Object.keys(PRESETS).map((p) => `preset:${p}`), ...(form.image.startsWith('file:') ? [form.image] : [])].map((image) => (
              <button
                key={image}
                type="button"
                aria-label={image.startsWith('file:') ? t('Eigenes Bild') : t('Bild {0}', image.slice(7))}
                aria-pressed={form.image === image}
                onClick={() => change({ image })}
                className={`aspect-[4/3] overflow-hidden rounded-xl transition ${form.image === image ? 'ring-2 ring-accent-bright ring-offset-2 ring-offset-panel' : 'opacity-70 hover:opacity-100'}`}
              >
                <img src={imageUrl(image)} alt="" className="size-full object-cover" />
              </button>
            ))}
            {!form.image.startsWith('file:') && (
              <button
                type="button"
                onClick={() => attempt(t('Bild nicht übernommen'), async () => { const image = await api.pickImage(); if (image) change({ image }) })}
                className="grid aspect-[4/3] place-items-center rounded-xl border border-dashed border-white/25 text-muted transition hover:border-white/50 hover:text-ink"
                aria-label={t('Eigenes Bild wählen')}
                title={t('Eigenes Bild wählen')}
              >
                <ImagePlus size={18} />
              </button>
            )}
          </div>
        </div>

        <Field label={t('Gruppe')} hint={t('Instanzen einer Gruppe stehen zusammen. Leer lassen für keine.')}>
          <input className="field" list="profile-groups" value={form.group ?? ''} maxLength={30} placeholder={t('Zum Beispiel PvP')} onChange={(e) => change({ group: e.target.value || null })} />
          <datalist id="profile-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
        </Field>
        <div className="pt-7">
          <Toggle
            label={t('Gemeinsame Einstellungen')} hint={form.gameDir ? t('Geht nur ohne eigenen Spielordner.') : t('Tasten, Grafik und Serverliste wie in den anderen Instanzen.')}
            disabled={!!form.gameDir} checked={!form.gameDir && (form.shared ?? !profile?.pack)} onChange={(shared) => change({ shared })}
          />
        </div>

        <div className="col-span-2 space-y-3">
          <span className="mb-1.5 block text-sm font-semibold">{t('Launch führt')}</span>
          <Segmented
            value={form.server === null ? 'default' : join ? 'server' : 'menu'}
            onChange={(to) => { setJoin(to === 'server'); change({ server: to === 'default' ? null : to === 'menu' ? '' : settings.lastServer || settings.serverAddress }) }}
            options={[{ value: 'default', label: t('Wie in den Einstellungen') }, { value: 'menu', label: t('Ins Hauptmenü') }, { value: 'server', label: t('Auf einen Server') }]}
          />
          {join && <ServerField label={t('Serveradresse')} value={form.server ?? ''} profileId={profile?.id ?? null} onCommit={(server) => change({ server })} />}
        </div>

        <div className="col-span-2 space-y-3">
          <Toggle
            label={t('Eigenes RAM-Limit')}
            hint={form.ramMb === null ? t('Sonst gilt der Standard aus den Einstellungen: {0}', formatRam(settings.ramMb)) : undefined}
            checked={form.ramMb !== null}
            onChange={(on) => change({ ramMb: on ? settings.ramMb : null })}
          />
          {form.ramMb !== null && <RamSlider value={form.ramMb} total={system.totalRamMb} onChange={(ramMb) => change({ ramMb })} />}
        </div>

        <div className="col-span-2">
          <span className="mb-1.5 block text-sm font-semibold">{t('Spielordner')}</span>
          <div className="flex items-center gap-3">
            <span className="field flex-1 truncate leading-9.5 text-muted" title={form.gameDir ?? undefined}>{form.gameDir ?? t('Automatisch (eigener Ordner für diese Instanz)')}</span>
            {form.gameDir && <Button onClick={() => change({ gameDir: null })}>{t('Automatisch')}</Button>}
            <Button onClick={() => attempt(t('Ordner nicht übernommen'), async () => { const gameDir = await api.pickFolder(); if (gameDir) change({ gameDir }) })}>{t('Ändern')}</Button>
          </div>
        </div>
        <div className="col-span-2">
          <Field label={t('Zusätzliche JVM-Argumente')}>
            <input className="field font-mono" value={form.jvmArgs} placeholder="-XX:+UseZGC" spellCheck={false} onChange={(e) => change({ jvmArgs: e.target.value })} />
          </Field>
        </div>
      </div>
    </Modal>
  )
}

export function RamSlider({ value, total, onChange, onCommit }: { value: number; total: number; onChange: (mb: number) => void; onCommit?: () => void }) {
  return (
    <div className="flex items-center gap-4">
      <input
        type="range"
        aria-label={t('RAM-Limit')}
        aria-valuetext={formatRam(value)}
        className="h-1.5 flex-1 accent-accent"
        min={1024}
        max={Math.floor(total / 512) * 512}
        step={512}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onCommit}
        onKeyUp={onCommit}
        onBlur={onCommit}
      />
      <output className="w-28 text-right text-sm font-semibold tabular-nums">{formatRam(value)} <span className="font-normal text-muted">/ {Math.round(total / 1024)}</span></output>
    </div>
  )
}
