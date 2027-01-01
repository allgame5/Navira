import { ClipboardList, Pause, RefreshCw, Search, Trash2, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { t } from '../../../../shared/i18n.ts'
import type { ContentInfo, ContentUpdate, InstalledContent, InstanceContent, Profile } from '../../../../shared/types.ts'
import { formatBytes } from '../../format.ts'
import { api, attempt, pushNotice } from '../../store.ts'
import { Button, Empty, IconButton, Modal } from '../ui.tsx'
import { CATEGORY_LABELS, plain } from './labels.ts'
import { ProjectIcon, Tags } from './parts.tsx'
import { UpdatesDialog } from './UpdatesDialog.tsx'

interface Props {
  type: InstanceContent
  profile: Profile
  world: string | undefined
  installed: InstalledContent[]
  /** Dateiname ohne .disabled → Angaben; null, solange sie geladen werden */
  infos: Map<string, ContentInfo> | null
  busy: boolean
  reload: () => Promise<void>
  onOpen: (projectId: string) => void
  onInstallMissing: (missing: ContentInfo['missing']) => void
}

const SHOW = { all: 'Alle', on: 'Aktiv', off: 'Abgeschaltet', updates: 'Mit Update', problems: 'Mit fehlenden Mods', unknown: 'Nicht von Modrinth' }
type Show = keyof typeof SHOW
const ORDER = { name: 'Name', size: 'Größe', category: 'Kategorie' }
type Order = keyof typeof ORDER

interface Row extends InstalledContent {
  info: ContentInfo | undefined
  update: ContentUpdate | undefined
}

export function Installed({ type, profile, world, installed, infos, busy, reload, onOpen, onInstallMissing }: Props) {
  const [query, setQuery] = useState('')
  const [show, setShow] = useState<Show>('all')
  const [order, setOrder] = useState<Order>('name')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [updates, setUpdates] = useState<ContentUpdate[] | null>(null)
  const [checking, setChecking] = useState(false)
  const [checkError, setCheckError] = useState<string | null>(null)
  const [choosing, setChoosing] = useState(false)
  const [confirm, setConfirm] = useState<{ rows: Row[]; action: 'off' | 'remove'; users: string[] } | null>(null)
  const [working, setWorking] = useState(false)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => void (alive.current = false) }, [])

  const check = useCallback(async () => {
    setChecking(true)
    setCheckError(null)
    try {
      const found = await api.checkContentUpdates(type, profile.id, world)
      if (alive.current) setUpdates(found)
    } catch (e) {
      if (alive.current) setCheckError((e as Error).message)
    }
    if (alive.current) setChecking(false)
  }, [type, profile.id, world])
  useEffect(() => void check(), [check])

  const rows = useMemo((): Row[] => {
    const byFile = new Map(updates?.map((u) => [plain(u.file), u]))
    return installed.map((m) => {
      const info = infos?.get(plain(m.file))
      const update = byFile.get(plain(m.file))
      // Seit der Prüfung kann die Datei ab- oder angeschaltet worden sein.
      return { ...m, title: info?.title ?? m.title, info, update: update && { ...update, file: m.file } }
    })
  }, [installed, infos, updates])

  const needle = query.trim().toLowerCase()
  const shown = rows
    .filter((r) => {
      const words = [r.title, r.file, r.info?.description, ...(r.info?.categories ?? []).map((c) => (CATEGORY_LABELS[c] ? t(CATEGORY_LABELS[c]) : ''))]
      if (needle && !words.join(' ').toLowerCase().includes(needle)) return false
      if (show === 'on') return r.enabled
      if (show === 'off') return !r.enabled
      if (show === 'updates') return !!r.update
      if (show === 'problems') return !!r.info?.missing.length
      if (show === 'unknown') return !!r.info && !r.info.projectId && !r.info.managed
      return true
    })
    .sort((a, b) => {
      const category = (r: Row): string => t(CATEGORY_LABELS[r.info?.categories.find((c) => CATEGORY_LABELS[c]) ?? ''] ?? '') || '\uffff'
      return (order === 'size' ? b.size - a.size : order === 'category' ? category(a).localeCompare(category(b)) : 0) || a.title.localeCompare(b.title)
    })

  const available = rows.flatMap((r) => r.update ?? [])
  const held = new Set(rows.filter((r) => r.hold).map((r) => r.file))
  const waiting = available.filter((u) => !held.has(u.file))
  const chosen = rows.filter((r) => selected.has(plain(r.file)))
  const allShown = shown.length > 0 && shown.every((r) => selected.has(plain(r.file)))

  const run = async (list: Row[], title: string, action: (r: Row) => Promise<void>): Promise<void> => {
    setWorking(true)
    for (const r of list) if (!(await attempt(title, () => action(r)))) break
    await reload()
    if (alive.current) setWorking(false)
  }
  const turn = (list: Row[], on: boolean): Promise<void> =>
    run(list.filter((r) => r.enabled !== on), t('Nicht geändert'), (r) => api.toggleContent(type, profile.id, r.file, world))
  const remove = async (list: Row[]): Promise<void> => {
    await run(list, t('Nicht entfernt'), (r) => api.removeContent(type, profile.id, r.file, world))
    setSelected(new Set())
  }

  /** Andere eingeschaltete Mods, die eine davon brauchen */
  const usersOf = (list: Row[]): string[] => {
    const ids = new Set(list.flatMap((r) => r.info?.projectId ?? []))
    return rows.filter((r) => r.enabled && !list.includes(r) && r.info?.needs.some((id) => ids.has(id))).map((r) => r.title)
  }
  const ask = (list: Row[], action: 'off' | 'remove'): void => {
    const users = usersOf(action === 'off' ? list.filter((r) => r.enabled) : list)
    if (users.length || (action === 'remove' && list.length > 1)) setConfirm({ rows: list, action, users })
    else void (action === 'off' ? turn(list, false) : remove(list))
  }

  const update = async (picks: ContentUpdate[]): Promise<void> => {
    await attempt(t('Updates nicht installiert'), () => api.updateContent(type, profile.id, picks.map((u) => ({ file: u.file, versionId: u.next.id })), world))
    await reload()
    if (alive.current) await check()
  }
  const hold = (u: ContentUpdate, on: boolean): Promise<unknown> =>
    attempt(t('Nicht geändert'), () => api.holdContent(type, profile.id, u.file, on, world)).then(reload)

  const copy = (): Promise<unknown> =>
    attempt(t('Nicht kopiert'), async () => {
      const lines = [...rows].sort((a, b) => a.title.localeCompare(b.title)).map((r) => `${r.title}${r.info?.version ? ` ${r.info.version}` : ''}${r.enabled ? '' : ` (${t('Abgeschaltet')})`}`)
      await navigator.clipboard.writeText(lines.join('\n'))
      pushNotice({ id: crypto.randomUUID(), kind: 'success', time: Date.now(), title: t('Liste kopiert'), body: t('{0} Einträge aus {1}', lines.length, profile.name) })
    })

  const locked = busy || working
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="relative min-w-52 flex-1">
          <Search size={16} className="absolute top-3 left-4 text-muted" />
          <input className="field pl-10.5" aria-label={t('Installierte durchsuchen')} placeholder={t('Name, Beschreibung oder Kategorie')} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <select className="field w-44!" aria-label={t('Anzeigen')} value={show} onChange={(e) => setShow(e.target.value as Show)}>
          {(Object.keys(SHOW) as Show[]).filter((k) => k !== 'problems' || type === 'mod').map((k) => <option key={k} value={k}>{t(SHOW[k])}</option>)}
        </select>
        <select className="field w-34!" aria-label={t('Sortieren nach')} value={order} onChange={(e) => setOrder(e.target.value as Order)}>
          {(Object.keys(ORDER) as Order[]).map((k) => <option key={k} value={k}>{t(ORDER[k])}</option>)}
        </select>
        <IconButton label={t('Liste kopieren')} className="rim size-10! bg-white/8" disabled={!rows.length} onClick={copy}><ClipboardList size={17} /></IconButton>
        <IconButton label={t('Nach Updates suchen')} className="rim size-10! bg-white/8" disabled={checking || locked} onClick={check}><RefreshCw size={17} className={checking ? 'animate-spin' : ''} /></IconButton>
        {available.length > 0 && <Button variant="primary" disabled={locked} onClick={() => setChoosing(true)}>{waiting.length ? t('Updates ansehen ({0})', waiting.length) : t('Updates ansehen')}</Button>}
      </div>

      <div className="mb-2 flex min-h-10 items-center gap-3 px-3 text-sm">
        <label className="flex cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            className="size-4.5 accent-accent"
            aria-label={t('Alle auswählen')}
            checked={allShown}
            onChange={() => setSelected(allShown ? new Set() : new Set(shown.map((r) => plain(r.file))))}
          />
          <span role="status" className="text-muted">
            {chosen.length ? t('{0} ausgewählt', chosen.length)
              : checkError ? t('Updates nicht geprüft: {0}', checkError)
              : `${t('{0} von {1} · {2}', shown.length, rows.length, formatBytes(rows.reduce((n, r) => n + r.size, 0)))}${checking ? ` · ${t('Suche nach Updates …')}` : updates && !available.length ? ` · ${t('Alles aktuell')}` : ''}`}
          </span>
        </label>
        {chosen.length > 0 && (
          <div className="ml-auto flex gap-2">
            {chosen.some((r) => r.update) && <Button disabled={locked} onClick={() => update(chosen.flatMap((r) => r.update ?? []))}>{t('Aktualisieren')}</Button>}
            <Button disabled={locked || chosen.every((r) => r.enabled)} onClick={() => turn(chosen, true)}>{t('Aktivieren')}</Button>
            <Button disabled={locked || chosen.every((r) => !r.enabled)} onClick={() => ask(chosen, 'off')}>{t('Deaktivieren')}</Button>
            <Button variant="danger" disabled={locked} onClick={() => ask(chosen, 'remove')}><Trash2 size={15} /> {t('Entfernen')}</Button>
          </div>
        )}
      </div>

      <div className="glass min-h-0 flex-1 overflow-y-auto rounded-2xl p-2">
        {!rows.length ? <Empty>{t('In {0} ist hier noch nichts installiert.', profile.name)}</Empty> : !shown.length ? <Empty>{t('Nichts Passendes installiert.')}</Empty> : (
          <ul>
            {shown.map((r) => {
              const key = plain(r.file)
              const projectId = r.info?.projectId
              return (
                <li key={key} className={`relative flex items-center gap-3.5 rounded-xl py-2.5 pr-3 pl-1 transition-colors hover:bg-white/5 ${selected.has(key) ? 'bg-white/6' : ''}`}>
                  <input
                    type="checkbox"
                    className="relative z-1 ml-2 size-4.5 shrink-0 accent-accent"
                    aria-label={t('{0} auswählen', r.title)}
                    checked={selected.has(key)}
                    onChange={() => setSelected((s) => { const next = new Set(s); if (!next.delete(key)) next.add(key); return next })}
                  />
                  <ProjectIcon url={r.info?.iconUrl ?? null} className={`size-12 ${r.enabled ? '' : 'opacity-45 grayscale'}`} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2">
                      {projectId
                        ? <button type="button" onClick={() => onOpen(projectId)} className={`truncate text-left font-bold after:absolute after:inset-0 after:rounded-xl ${r.enabled ? '' : 'text-muted'}`}>{r.title}</button>
                        : <span className={`truncate font-bold ${r.enabled ? '' : 'text-muted'}`}>{r.title}</span>}
                      {!r.enabled && <span className="rounded-md bg-white/8 px-1.5 py-0.5 text-xs whitespace-nowrap text-muted">{t('Abgeschaltet')}</span>}
                      {r.info?.managed && <span className="rounded-md bg-accent/25 px-1.5 py-0.5 text-xs whitespace-nowrap">{t('Von Navira')}</span>}
                      {r.hold && <span className="flex items-center gap-1 rounded-md bg-warn/15 px-1.5 py-0.5 text-xs whitespace-nowrap text-warn"><Pause size={10} /> {t('Ohne Updates')}</span>}
                    </p>
                    <p className="truncate text-sm text-muted" title={r.info?.description}>{r.info?.description || r.file}</p>
                    <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-muted">
                      {r.info && <Tags categories={r.info.categories} max={2} />}
                      <span className="truncate" title={r.file}>{r.info?.version ? `${r.info.version} · ` : ''}{formatBytes(r.size)}</span>
                    </p>
                    {r.enabled && !!r.info?.missing.length && (
                      <p className="relative z-1 mt-1.5 flex items-center gap-2 text-xs text-warn">
                        <TriangleAlert size={13} className="shrink-0" /> {t('Braucht noch: {0}', r.info.missing.map((m) => m.title).join(', '))}
                        <button type="button" disabled={locked} onClick={() => onInstallMissing(r.info!.missing)} className="rounded-md px-1.5 py-0.5 font-semibold underline hover:bg-white/8">{t('Installieren')}</button>
                      </p>
                    )}
                  </div>
                  <div className="relative z-1 flex shrink-0 items-center gap-2">
                    {r.update && (
                      <button type="button" disabled={locked} onClick={() => setChoosing(true)} title={t('Update auf {0}', r.update.next.number)} className="rounded-lg bg-ok/15 px-2.5 py-1.5 text-xs font-semibold text-ok transition hover:bg-ok/25">{t('Update')}</button>
                    )}
                    <Button className="w-30" disabled={locked} onClick={() => (r.enabled ? ask([r], 'off') : turn([r], true))}>{r.enabled ? t('Deaktivieren') : t('Aktivieren')}</Button>
                    <IconButton label={t('{0} in den Papierkorb', r.title)} className="hover:text-danger!" disabled={locked} onClick={() => ask([r], 'remove')}><Trash2 size={17} /></IconButton>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {choosing && <UpdatesDialog updates={available} held={held} onHold={(u, on) => void hold(u, on)} onUpdate={(picks) => void update(picks)} onClose={() => setChoosing(false)} />}
      {confirm && (
        <Modal
          title={confirm.action === 'remove' ? (confirm.rows.length > 1 ? t('{0} Einträge entfernen?', confirm.rows.length) : t('{0} entfernen?', confirm.rows[0]!.title)) : t('Wirklich abschalten?')}
          onClose={() => setConfirm(null)}
          footer={
            <>
              <Button className="ml-auto" onClick={() => setConfirm(null)}>{t('Abbrechen')}</Button>
              <Button variant="danger" onClick={() => { void (confirm.action === 'remove' ? remove(confirm.rows) : turn(confirm.rows, false)); setConfirm(null) }}>{confirm.action === 'remove' ? t('In den Papierkorb') : t('Trotzdem abschalten')}</Button>
            </>
          }
        >
          {confirm.users.length > 0 && <p className="text-sm leading-relaxed">{t('Diese Mods brauchen das und starten sonst vielleicht nicht: {0}', confirm.users.join(', '))}</p>}
          {confirm.rows.length > 1 && <p className="mt-2 text-sm leading-relaxed text-muted">{confirm.rows.map((r) => r.title).join(', ')}</p>}
        </Modal>
      )}
    </div>
  )
}
