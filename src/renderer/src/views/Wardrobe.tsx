import { useEffect, useMemo, useState, type ComponentType, type DragEvent, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Check, Copy, FolderOpen, Plus, RefreshCw, Shirt, Trash2, UserSearch } from 'lucide-react'
import type { Cape, Look } from '../../../shared/types.ts'
import { t } from '../../../shared/i18n.ts'
import { SkinStage } from '../components/SkinStage.tsx'
import { Button, Empty, IconButton, Page, Segmented } from '../components/ui.tsx'
import { loadImage, snapshot } from '../skin/renderer.ts'
import { EMOTES, type Emote } from '../skin/poses.ts'
import { play } from '../sounds.ts'
import { api, attempt, openDialog, useSignedIn, useStore } from '../store.ts'

type Tab = 'looks' | 'templates' | 'capes' | 'emotes'

const TEMPLATES = Object.entries(import.meta.glob<string>('../assets/skins/*.png', { eager: true, query: '?inline', import: 'default' }))
  .map(([path, image]) => ({ key: path.replace(/^.*\/|\.png$/g, ''), image }))
const templateName = (key: string): string => ({ winter: 'Winter', autumn: t('Herbst'), bamboo: t('Bambus'), coral: t('Koralle'), city: t('Stadt'), night: t('Nacht') })[key] ?? key

const emoteName = (emote: Emote): string => ({
  idle: t('Stehen'), wave: t('Winken'), walk: t('Gehen'), run: t('Rennen'), dance: t('Tanzen'), cheer: t('Jubeln'), clap: t('Klatschen'),
  bow: t('Verbeugen'), jump: t('Springen'), spin: t('Drehen'), sit: t('Sitzen'), zombie: 'Zombie'
})[emote]
/** Zeitpunkt der Bewegung, der auf der Karte zu sehen ist */
const EMOTE_SHOT: Record<Emote, number> = { idle: 0.4, wave: 1, walk: 0.25, run: 0.14, dance: 0.2, cheer: 0.24, clap: 0.1, bow: 1, jump: 0.55, spin: 0.4, sit: 1, zombie: 0.4 }

/** Skin-Dateien lesen sich in der Oberfläche nur über die Zeichenfläche, denn Dateizugriffe sind gesperrt. */
async function toBytes(src: string): Promise<Uint8Array> {
  const image = await loadImage(src)
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  canvas.getContext('2d')!.drawImage(image, 0, 0)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  return new Uint8Array(await blob!.arrayBuffer())
}

/** Karte mit Standbild, darunter Name und Aktion */
function FigureCard({ skin, slim, cape, emote = 'idle', yaw, title, subtitle, action, actionIcon: Icon, selected, marked, onSelect, onAction }: {
  skin: string; slim: boolean; cape: string | null; emote?: Emote; yaw?: number; title: string; subtitle?: string
  action?: string; actionIcon?: ComponentType<{ size?: number }>; selected?: boolean; marked?: boolean; onSelect: () => void; onAction?: () => void
}) {
  const [shot, setShot] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    snapshot(skin, slim, cape, emote, EMOTE_SHOT[emote], yaw).then((s) => alive && setShot(s), () => {})
    return () => { alive = false }
  }, [skin, slim, cape, emote, yaw])
  return (
    <article className={`glass group flex flex-col overflow-hidden rounded-2xl transition duration-200 hover:-translate-y-0.5 ${selected ? 'border-accent-bright! shadow-[0_10px_30px_-14px_var(--color-accent)]' : 'hover:border-white/25'}`}>
      <button type="button" aria-pressed={selected} onClick={onSelect} onDoubleClick={onAction} className="relative flex-1 p-3 pb-2 text-left">
        <span className="relative block h-36 overflow-hidden rounded-xl bg-linear-to-b from-white/9 to-white/3">
          {shot && <img src={shot} alt="" className="animate-fade absolute inset-0 size-full object-contain transition-transform duration-300 group-hover:scale-108" />}
          {marked && <span className="absolute top-2 left-2 grid size-6 place-items-center rounded-full bg-accent text-white"><Check size={14} /></span>}
        </span>
        <span className="mt-2.5 block truncate text-sm font-bold">{title}</span>
        {subtitle && <span className="block truncate text-xs text-muted">{subtitle}</span>}
      </button>
      {action && Icon && (
        <button type="button" onClick={onAction} className="flex h-10 items-center justify-center gap-2 border-t border-white/8 text-sm font-semibold text-ink/85 transition hover:bg-white/8 hover:text-ink">
          <Icon size={15} /> {action}
        </button>
      )}
    </article>
  )
}

const Grid = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3">{children}</div>

export function Wardrobe() {
  const wardrobe = useStore((s) => s.wardrobe)
  const account = useStore((s) => s.accounts.find((a) => a.active))
  const discord = useStore((s) => s.settings?.discordUser)
  const signedIn = useSignedIn()
  const [tab, setTab] = useState<Tab>('looks')
  const [chosen, setChosen] = useState<string | null>(null)
  const [template, setTemplate] = useState<string | null>(null)
  const [emote, setEmote] = useState<{ name: Emote; at: number }>({ name: 'wave', at: 0 })
  const [busy, setBusy] = useState(false)
  const [flash, setFlash] = useState(0)
  const [player, setPlayer] = useState('')
  const [over, setOver] = useState(false)

  const refresh = async (loud: boolean): Promise<void> => {
    if (!signedIn) return
    setBusy(true)
    const work = async (): Promise<unknown> => useStore.setState({ wardrobe: await api.refreshWardrobe() })
    await (loud ? attempt(t('Skin nicht geladen'), work) : work().catch(() => {}))
    setBusy(false)
  }
  useEffect(() => void refresh(false), [account?.uuid])

  const looks = wardrobe.looks
  const look = looks.find((l) => l.id === chosen) ?? looks.find((l) => l.id === wardrobe.worn) ?? looks[0]
  const capes = wardrobe.capes
  const capeImage = (id: string | null): string | null => capes.find((c) => c.id === id)?.image ?? null
  const preview = TEMPLATES.find((x) => x.key === template)
  const skin = preview?.image ?? look?.image ?? TEMPLATES[0]!.image
  const slim = preview ? false : (look?.slim ?? false)
  const cape = preview ? null : capeImage(look?.cape ?? null)
  const worn = !preview && look !== undefined && look.id === wardrobe.worn
  const act = (emoteName: Emote): void => setEmote({ name: emoteName, at: Date.now() })

  const select = (id: string): void => {
    setTemplate(null)
    setChosen(id)
    act('spin')
  }
  const step = (by: number): void => {
    if (!looks.length) return
    select(looks[(Math.max(0, looks.findIndex((l) => l.id === look?.id)) + by + looks.length) % looks.length]!.id)
  }
  /** Nimmt den neuen Stand und wählt das Outfit, das vorher noch nicht da war. */
  const take = (work: () => Promise<typeof wardrobe | null>): Promise<boolean> =>
    attempt(t('Skin nicht hinzugefügt'), async () => {
      const known = new Set(useStore.getState().wardrobe.looks.map((l) => l.id))
      const next = await work()
      if (!next) return
      useStore.setState({ wardrobe: next })
      const added = next.looks.find((l) => !known.has(l.id))
      setTemplate(null)
      setTab('looks')
      if (added) setChosen(added.id)
      act('jump')
    })
  const change = (work: () => Promise<typeof wardrobe>): Promise<boolean> =>
    attempt(t('Outfit nicht geändert'), async () => useStore.setState({ wardrobe: await work() }))

  const wear = async (target: Look): Promise<void> => {
    if (!signedIn) return openDialog({ type: 'login' })
    setBusy(true)
    setTemplate(null)
    setChosen(target.id)
    const ok = await attempt(t('Skin nicht gewechselt'), async () => useStore.setState({ wardrobe: await api.wearLook(target.id) }))
    setBusy(false)
    if (!ok) return
    play('apply')
    act('cheer')
    setFlash((n) => n + 1)
  }
  const wearCape = (c: Cape | null): void => {
    if (!look) return
    setTemplate(null)
    act('spin')
    void change(() => api.updateLook(look.id, { cape: c?.id ?? null }))
  }
  const addTemplate = (key: string): Promise<boolean> =>
    take(async () => api.addLook(templateName(key), await toBytes(TEMPLATES.find((x) => x.key === key)!.image)))

  const drop = (e: DragEvent): void => {
    e.preventDefault()
    setOver(false)
    const files = [...e.dataTransfer.files].filter((f) => f.type === 'image/png')
    for (const file of files.slice(0, 10)) void take(async () => api.addLook(file.name.replace(/\.png$/i, ''), new Uint8Array(await file.arrayBuffer())))
  }

  const tabs = useMemo(() => [
    { value: 'looks' as const, label: 'Outfits' }, { value: 'templates' as const, label: t('Vorlagen') },
    { value: 'capes' as const, label: 'Capes' }, { value: 'emotes' as const, label: t('Animationen') }
  ], [])

  return (
    <Page
      title={t('Garderobe')}
      actions={
        <>
          <Segmented value={tab} options={tabs} onChange={setTab} />
          <IconButton label={t('Skin und Capes neu laden')} disabled={busy || !signedIn} onClick={() => refresh(true)}><RefreshCw size={17} className={busy ? 'animate-spin' : ''} /></IconButton>
        </>
      }
    >
      <div
        className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_clamp(17rem,30vw,23rem)] gap-5"
        onDragOver={(e) => { e.preventDefault(); setOver(true) }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false) }}
        onDrop={drop}
      >
        <div key={tab} className="scroll-page animate-rise mr-0! mb-0!">
          {tab === 'looks' && (
            <>
              <div className="glass mb-3 flex flex-wrap items-center gap-2 rounded-2xl p-2.5">
                <Button onClick={() => take(() => api.pickLook())}><FolderOpen size={16} /> {t('Skin-Datei')}</Button>
                <form className="flex min-w-56 flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); if (player.trim()) void take(() => api.addLookOf(player)).then((ok) => ok && setPlayer('')) }}>
                  <input className="field" value={player} maxLength={16} spellCheck={false} placeholder={t('Skin eines Spielers holen')} aria-label={t('Spielername')} onChange={(e) => setPlayer(e.target.value)} />
                  <Button type="submit" aria-label={t('Spieler suchen')} disabled={!player.trim()}><UserSearch size={16} /></Button>
                </form>
              </div>
              {looks.length ? (
                <Grid>
                  {looks.map((l) => (
                    <FigureCard
                      key={l.id} skin={l.image} slim={l.slim} cape={capeImage(l.cape)} title={l.name}
                      subtitle={[l.slim ? t('Schmale Arme') : t('Breite Arme'), capes.find((c) => c.id === l.cape)?.name].filter(Boolean).join(' · ')}
                      selected={!preview && l.id === look?.id} marked={l.id === wardrobe.worn} onSelect={() => select(l.id)}
                      action={l.id === wardrobe.worn ? t('Angezogen') : t('Anziehen')} actionIcon={l.id === wardrobe.worn ? Check : Shirt} onAction={() => wear(l)}
                    />
                  ))}
                </Grid>
              ) : <Empty>{t('Noch keine Outfits. Zieh eine Skin-Datei hierher oder nimm eine Vorlage.')}</Empty>}
            </>
          )}
          {tab === 'templates' && (
            <Grid>
              {TEMPLATES.map((x) => (
                <FigureCard key={x.key} skin={x.image} slim={false} cape={null} title={templateName(x.key)} subtitle="Navira" selected={template === x.key}
                  onSelect={() => { setTemplate(x.key); act('spin') }} action={t('Hinzufügen')} actionIcon={Plus} onAction={() => addTemplate(x.key)} />
              ))}
            </Grid>
          )}
          {tab === 'capes' && (look && capes.length ? (
            <Grid>
              <FigureCard skin={look.image} slim={look.slim} cape={null} yaw={3.6} title={t('Ohne Cape')} selected={!look.cape} onSelect={() => wearCape(null)} />
              {capes.map((c) => <FigureCard key={c.id} skin={look.image} slim={look.slim} cape={c.image} yaw={3.6} title={c.name} selected={look.cape === c.id} onSelect={() => wearCape(c)} />)}
            </Grid>
          ) : <Empty>{signedIn ? t('Dein Konto hat noch keine Capes. Sobald du bei Minecraft eines bekommst, steht es hier.') : t('Melde dich an, dann siehst du deine Capes.')}</Empty>)}
          {tab === 'emotes' && (
            <Grid>
              {EMOTES.map((e) => <FigureCard key={e} skin={skin} slim={slim} cape={cape} emote={e} title={emoteName(e)} selected={emote.name === e} onSelect={() => act(e)} />)}
            </Grid>
          )}
        </div>

        <aside className="glass relative flex min-h-0 flex-col overflow-hidden rounded-2xl">
          <div className="flex items-center gap-1.5 p-3">
            <IconButton label={t('Vorheriges Outfit')} className="pill" disabled={looks.length < 2} onClick={() => step(-1)}><ArrowLeft size={16} /></IconButton>
            {preview ? <p className="flex-1 truncate text-center text-sm font-bold">{templateName(preview.key)}</p> : (
              <input
                key={look?.id ?? ''} defaultValue={look?.name ?? ''} disabled={!look} maxLength={40} aria-label={t('Name des Outfits')} spellCheck={false}
                className="h-9 min-w-0 flex-1 rounded-lg bg-transparent text-center text-sm font-bold text-ellipsis transition hover:bg-white/8 focus:bg-white/8"
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                onBlur={(e) => { const value = e.target.value.trim(); if (look && value && value !== look.name) void change(() => api.updateLook(look.id, { name: value })) }}
              />
            )}
            <IconButton label={t('Nächstes Outfit')} className="pill" disabled={looks.length < 2} onClick={() => step(1)}><ArrowRight size={16} /></IconButton>
          </div>
          <div className="relative min-h-0 flex-1">
            <div className="absolute inset-x-[18%] bottom-[7%] h-[7%] rounded-[50%] bg-black/45 blur-md" />
            <SkinStage skin={skin} slim={slim} cape={cape} emote={emote} zoom={0.94} label={t('Vorschau, zum Drehen ziehen')} className="absolute inset-0 size-full" />
            {flash > 0 && <span key={flash} aria-hidden="true" className="wear-ring pointer-events-none absolute top-1/2 left-1/2 size-40 rounded-full border-2 border-accent-bright" />}
          </div>
          <div className="space-y-2.5 p-3">
            {look && !preview && (
              <div className="flex items-center justify-between gap-1">
                <Segmented value={look.slim ? 'slim' : 'wide'} options={[{ value: 'wide', label: t('Breit') }, { value: 'slim', label: t('Schmal') }]} onChange={(v) => change(() => api.updateLook(look.id, { slim: v === 'slim' }))} />
                <span className="flex">
                  <IconButton label={t('Outfit kopieren')} onClick={() => take(() => api.duplicateLook(look.id))}><Copy size={16} /></IconButton>
                  <IconButton label={t('Outfit löschen')} onClick={() => change(() => api.deleteLook(look.id))}><Trash2 size={16} /></IconButton>
                </span>
              </div>
            )}
            {preview ? (
              <Button variant="primary" className="h-11 w-full" onClick={() => addTemplate(preview.key)}><Plus size={16} /> {t('Zur Garderobe hinzufügen')}</Button>
            ) : (
              <Button variant="primary" className="h-11 w-full" disabled={!look || busy} onClick={() => look && wear(look)}>
                {busy ? <RefreshCw size={16} className="animate-spin" /> : worn ? <Check size={16} /> : <Shirt size={16} />} {!signedIn ? t('Anmelden und anziehen') : worn ? t('Noch einmal anziehen') : t('Anziehen')}
              </Button>
            )}
            {flash > 0 && !preview && <p role="status" key={flash} className="animate-rise text-center text-xs leading-relaxed text-ok">{t('Auf Servern siehst du ihn nach dem nächsten Beitreten.')}</p>}
            <p className="truncate text-center text-xs text-muted">{[account?.name, discord && `Discord: ${discord.name}`].filter(Boolean).join(' · ') || t('Gast')}</p>
          </div>
        </aside>
        {over && (
          <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-base/75 backdrop-blur-sm">
            <p className="animate-pop rounded-2xl border-2 border-dashed border-accent-bright px-10 py-8 text-lg font-bold">{t('Skin hier loslassen')}</p>
          </div>
        )}
      </div>
    </Page>
  )
}
