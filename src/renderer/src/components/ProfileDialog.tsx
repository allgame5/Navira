import { useEffect, useState } from 'react'
import { FolderOpen, ImagePlus, Trash2, Wrench } from 'lucide-react'
import type { FabricLoader, Profile, ProfileInput } from '../../../shared/types.ts'
import { formatRam } from '../format.ts'
import { imageUrl, PRESETS } from '../images.ts'
import { api, attempt, openDialog, selectProfile, useStore } from '../store.ts'
import { Button, Field, IconButton, Modal, Segmented, Toggle } from './ui.tsx'

const randomPreset = (): string => {
  const names = Object.keys(PRESETS)
  return `preset:${names[Math.floor(Math.random() * names.length)]}`
}

export function ProfileDialog({ profile, mcVersion }: { profile: Profile | null; mcVersion?: string }) {
  const versions = useStore((s) => s.versions)
  const settings = useStore((s) => s.settings)!
  const system = useStore((s) => s.system)!
  const [snapshots, setSnapshots] = useState(settings.showSnapshots)
  const [loaders, setLoaders] = useState<FabricLoader[]>([])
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
        fabricVersion: null,
        ramMb: null,
        image: randomPreset(),
        gameDir: null,
        jvmArgs: ''
      }
  )
  const change = (patch: Partial<ProfileInput>): void => setForm((f) => ({ ...f, ...patch }))
  const close = (): void => openDialog(null)

  const version = versions.find((v) => v.id === form.mcVersion)
  const fabricMissing = form.loader === 'fabric' && version?.fabric === false
  const listed = versions.filter((v) => v.type === 'release' || snapshots || v.id === form.mcVersion)
  const autoName = `${form.mcVersion}${form.loader === 'fabric' ? ' Fabric' : ''}`

  useEffect(() => {
    if (form.loader !== 'fabric' || !form.mcVersion) return
    let current = true
    setLoaders([])
    api.listFabricLoaders(form.mcVersion).then((l) => current && setLoaders(l), () => {})
    return () => { current = false }
  }, [form.loader, form.mcVersion])

  const save = async (): Promise<void> => {
    setBusy(true)
    const input = { ...form, name: form.name.trim() || autoName }
    const ok = await attempt('Profil nicht gespeichert', async () => {
      const saved = profile ? await api.updateProfile(profile.id, input) : await api.createProfile(input)
      if (!profile) await selectProfile(saved.id)
    })
    setBusy(false)
    if (ok) close()
  }
  const remove = async (): Promise<void> => {
    if (await attempt('Profil nicht gelöscht', () => api.deleteProfile(profile!.id, trashFiles))) close()
  }

  return (
    <Modal
      title={profile ? 'Profil bearbeiten' : 'Neues Profil'}
      onClose={close}
      footer={
        confirmDelete ? (
          <>
            <div className="mr-auto">
              {profile?.gameDir ? (
                <p className="text-sm">Dein eigener Spielordner bleibt erhalten.</p>
              ) : (
                <label className="flex items-center gap-2.5 text-sm">
                  <input type="checkbox" className="size-4 accent-accent" checked={trashFiles} onChange={(e) => setTrashFiles(e.target.checked)} />
                  Auch Welten und Mods in den Papierkorb
                </label>
              )}
            </div>
            <Button onClick={() => setConfirmDelete(false)}>Behalten</Button>
            <Button variant="danger" onClick={remove}>Profil löschen</Button>
          </>
        ) : (
          <>
            {profile && (
              <>
                <IconButton label="Profil löschen" className="hover:text-danger!" onClick={() => setConfirmDelete(true)}><Trash2 size={17} /></IconButton>
                <IconButton label="Ordner öffnen" onClick={() => attempt('Ordner nicht geöffnet', () => api.openProfileFolder(profile.id))}><FolderOpen size={17} /></IconButton>
                <IconButton label="Dateien prüfen und reparieren" onClick={() => { close(); void attempt('Reparatur fehlgeschlagen', () => api.repair(profile.id)) }}><Wrench size={17} /></IconButton>
              </>
            )}
            <Button className="ml-auto" onClick={close}>Abbrechen</Button>
            <Button variant="primary" disabled={busy || !form.mcVersion || fabricMissing} onClick={save}>{profile ? 'Speichern' : 'Profil erstellen'}</Button>
          </>
        )
      }
    >
      <div className="grid grid-cols-2 gap-x-5 gap-y-5">
        <Field label="Name">
          <input className="field" value={form.name} maxLength={60} placeholder={autoName} onChange={(e) => change({ name: e.target.value })} />
        </Field>
        <Field label="Untertitel">
          <input className="field" value={form.subtitle} maxLength={140} placeholder="Erscheint unter dem Titel" onChange={(e) => change({ subtitle: e.target.value })} />
        </Field>

        <Field label="Minecraft-Version">
          <select className="field" value={form.mcVersion} onChange={(e) => change({ mcVersion: e.target.value, fabricVersion: null })}>
            {!version && <option value={form.mcVersion}>{form.mcVersion || 'Versionen nicht geladen'}</option>}
            {listed.map((v) => <option key={v.id} value={v.id}>{v.id}{v.installed ? ' (installiert)' : ''}</option>)}
          </select>
        </Field>
        <div>
          <span className="mb-1.5 block text-sm font-semibold">Loader</span>
          <Segmented value={form.loader} onChange={(loader) => change({ loader })} options={[{ value: 'vanilla', label: 'Vanilla' }, { value: 'fabric', label: 'Fabric' }]} />
          {fabricMissing && <p className="mt-1.5 text-xs text-warn">Fabric gibt es für {form.mcVersion} nicht.</p>}
        </div>
        <Toggle label="Snapshots anzeigen" checked={snapshots} onChange={setSnapshots} />
        {form.loader === 'fabric' && !fabricMissing && (
          <Field label="Fabric-Version">
            <select className="field" value={form.fabricVersion ?? ''} onChange={(e) => change({ fabricVersion: e.target.value || null })}>
              <option value="">Immer die neueste stabile</option>
              {form.fabricVersion && !loaders.some((l) => l.version === form.fabricVersion) && <option>{form.fabricVersion}</option>}
              {loaders.map((l) => <option key={l.version} value={l.version}>{l.version}{l.stable ? ' (stabil)' : ''}</option>)}
            </select>
          </Field>
        )}

        <div className="col-span-2">
          <span className="mb-1.5 block text-sm font-semibold">Bild</span>
          <div className="grid grid-cols-7 gap-2.5">
            {[...Object.keys(PRESETS).map((p) => `preset:${p}`), ...(form.image.startsWith('file:') ? [form.image] : [])].slice(-7).map((image) => (
              <button
                key={image}
                type="button"
                aria-label={image.startsWith('file:') ? 'Eigenes Bild' : `Bild ${image.slice(7)}`}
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
                onClick={() => attempt('Bild nicht übernommen', async () => { const image = await api.pickImage(); if (image) change({ image }) })}
                className="grid aspect-[4/3] place-items-center rounded-xl border border-dashed border-white/25 text-muted transition hover:border-white/50 hover:text-ink"
                aria-label="Eigenes Bild wählen"
                title="Eigenes Bild wählen"
              >
                <ImagePlus size={18} />
              </button>
            )}
          </div>
        </div>

        <div className="col-span-2 space-y-3">
          <Toggle
            label="Eigenes RAM-Limit"
            hint={form.ramMb === null ? `Sonst gilt der Standard aus den Einstellungen: ${formatRam(settings.ramMb)}` : undefined}
            checked={form.ramMb !== null}
            onChange={(on) => change({ ramMb: on ? settings.ramMb : null })}
          />
          {form.ramMb !== null && <RamSlider value={form.ramMb} total={system.totalRamMb} onChange={(ramMb) => change({ ramMb })} />}
        </div>

        <div className="col-span-2">
          <span className="mb-1.5 block text-sm font-semibold">Spielordner</span>
          <div className="flex items-center gap-3">
            <span className="field flex-1 truncate text-muted" title={form.gameDir ?? undefined}>{form.gameDir ?? 'Automatisch (eigener Ordner für dieses Profil)'}</span>
            {form.gameDir && <Button onClick={() => change({ gameDir: null })}>Automatisch</Button>}
            <Button onClick={() => attempt('Ordner nicht übernommen', async () => { const gameDir = await api.pickFolder(); if (gameDir) change({ gameDir }) })}>Ändern</Button>
          </div>
        </div>
        <div className="col-span-2">
          <Field label="Zusätzliche JVM-Argumente">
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
        aria-label="RAM-Limit"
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
