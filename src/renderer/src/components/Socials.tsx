import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, Check, ImagePlus, MessageCircle, SendHorizontal, ShieldAlert, UserMinus, UserPlus, X } from 'lucide-react'
import { locale, t } from '../../../shared/i18n.ts'
import type { SocialsFriend, SocialsMessage, SocialsState } from '../../../shared/types.ts'
import { api, attempt, hideSocials, showSocials, useStore } from '../store.ts'
import { useSwipePanel } from '../swipe.ts'
import { Avatar, Button, Empty, IconButton } from './ui.tsx'

const MAX_EDGE = 1600
const TYPING_EVERY_MS = 2500

function Head({ id, name, size = 38 }: { id: string; name: string; size?: number }) {
  const [skinUrl, setSkinUrl] = useState<string | null>(null)
  useEffect(() => {
    let current = true
    api.socialsSkin(id).then((url) => current && setSkinUrl(url), () => {})
    return () => { current = false }
  }, [id])
  return <Avatar account={{ name, skinUrl }} size={size} />
}

function presence(f: SocialsFriend): string {
  if (f.typing) return t('schreibt …')
  if (!f.online) return f.lastSeen ? t('zuletzt online {0}', new Date(f.lastSeen).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })) : t('offline')
  if (f.activity === 'multiplayer') return f.server ? t('spielt auf {0}', f.server) : t('spielt online')
  if (f.activity === 'singleplayer') return t('spielt allein')
  return f.activity === 'menu' ? t('im Hauptmenü') : t('online')
}

/** Verkleinert ein Bild auf ein sendbares JPEG. */
async function shrink(file: Blob): Promise<{ bytes: Uint8Array; preview: string }> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85))
  if (!blob) throw new Error(t('Das Bild lässt sich nicht lesen.'))
  return { bytes: new Uint8Array(await blob.arrayBuffer()), preview: canvas.toDataURL('image/jpeg', 0.6) }
}

function Picture({ image }: { image: { id: string; key: string } }) {
  const [src, setSrc] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let current = true
    api.socialsImage(image.id, image.key).then((url) => current && setSrc(url), (e: Error) => current && setError(e.message))
    return () => { current = false }
  }, [image.id, image.key])
  if (error) return <p className="px-3 py-2 text-sm text-muted">{error}</p>
  return src ? <img src={src} alt={t('Gesendetes Bild')} className="max-h-72 w-full rounded-[1.1rem] object-contain" /> : <div className="grid h-40 w-56 place-items-center text-sm text-muted">{t('Wird geladen …')}</div>
}

const dayOf = (at: number): string => new Date(at).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })
const timeOf = (at: number): string => new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })

function Bubble({ message: m }: { message: SocialsMessage }) {
  return (
    <li className={`flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[78%] rounded-[1.35rem] p-1 ${m.mine ? 'gloss bg-accent text-white' : 'rim bg-white/10'}`}>
        {m.image && <Picture image={m.image} />}
        <p className="px-3 py-1.5 text-sm leading-relaxed break-words whitespace-pre-wrap select-text">
          {m.text}
          <span className={`ml-2 text-[11px] tabular-nums ${m.mine ? 'text-white/75' : 'text-muted'}`}>{timeOf(m.at)}</span>
        </p>
      </div>
    </li>
  )
}

function Messages({ friend }: { friend: SocialsFriend }) {
  const chat = useStore((s) => s.socials?.chats[friend.id])
  const ref = useRef<HTMLDivElement>(null)
  const before = useRef({ first: 0, last: 0, height: 0 })
  const messages = chat?.messages ?? []
  const first = messages[0]?.id ?? 0
  const last = messages.at(-1)?.id ?? 0

  useLayoutEffect(() => {
    const box = ref.current!
    const old = before.current
    // Neue Nachricht: nach unten. Ältere nachgeladen: Stelle halten.
    if (last !== old.last) box.scrollTop = box.scrollHeight
    else if (first !== old.first) box.scrollTop += box.scrollHeight - old.height
    before.current = { first, last, height: box.scrollHeight }
  }, [first, last])

  return (
    <div ref={ref} className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
      {!chat?.loaded ? <Empty>{t('Wird geladen …')}</Empty> : !messages.length ? <Empty>{t('Noch keine Nachrichten. Schreib {0} etwas.', friend.name)}</Empty> : (
        <>
          {chat.more && <div className="mb-3 text-center"><Button className="py-1.5!" onClick={() => api.socialsHistory(friend.id)}>{t('Ältere Nachrichten')}</Button></div>}
          <ul role="log" aria-label={t('Verlauf mit {0}', friend.name)} className="flex flex-col gap-1.5">
            {messages.flatMap((m, i) => {
              const day = dayOf(m.at)
              const separator = i === 0 || dayOf(messages[i - 1]!.at) !== day
              return [
                ...(separator ? [<li key={`d${m.id}`} className="py-2 text-center text-xs font-semibold text-muted">{day}</li>] : []),
                <Bubble key={m.id} message={m} />
              ]
            })}
          </ul>
        </>
      )}
    </div>
  )
}

function Composer({ friend }: { friend: SocialsFriend }) {
  const [text, setText] = useState('')
  const [image, setImage] = useState<{ bytes: Uint8Array; preview: string } | null>(null)
  const [sending, setSending] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const typed = useRef(0)
  useEffect(() => input.current?.focus({ preventScroll: true }), [])

  const pick = (blob: Blob | null | undefined): void => {
    if (blob) void attempt(t('Bild nicht geladen'), async () => setImage(await shrink(blob)))
  }
  const submit = async (e?: FormEvent): Promise<void> => {
    e?.preventDefault()
    if (sending || (!text.trim() && !image)) return
    setSending(true)
    const sent = await attempt(t('Nachricht nicht gesendet'), () => api.socialsSend(friend.id, text, image?.bytes))
    setSending(false)
    if (!sent) return
    setText('')
    setImage(null)
    input.current?.focus()
  }
  return (
    <form onSubmit={submit} className="px-3 pt-1 pb-3">
      {image && (
        <div className="relative mb-2 w-fit">
          <img src={image.preview} alt={t('Ausgewähltes Bild')} className="h-24 rounded-2xl" />
          <IconButton label={t('Bild entfernen')} className="absolute! -top-2 -right-2 size-7! bg-panel" onClick={() => setImage(null)}><X size={14} /></IconButton>
        </div>
      )}
      <div className="flex items-end gap-1.5 rounded-[1.6rem] border border-white/10 bg-black/30 p-1.5">
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
        <IconButton label={t('Bild anhängen')} onClick={() => file.current?.click()}><ImagePlus size={18} /></IconButton>
        <textarea
          ref={input}
          rows={1}
          maxLength={1000}
          value={text}
          aria-label={t('Nachricht an {0}', friend.name)}
          placeholder={t('Nachricht an {0}', friend.name)}
          className="field-sizing-content max-h-32 min-h-9 flex-1 resize-none bg-transparent px-1 py-2 text-sm leading-5 outline-none placeholder:text-muted/70"
          onPaste={(e) => pick([...e.clipboardData.files].find((f) => f.type.startsWith('image/')))}
          onChange={(e) => {
            setText(e.target.value)
            if (Date.now() - typed.current > TYPING_EVERY_MS) { typed.current = Date.now(); void api.socialsTyping(friend.id) }
          }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit() } }}
        />
        <button type="submit" aria-label={t('Senden')} title={t('Senden')} disabled={sending || (!text.trim() && !image)} className="gloss grid size-9 shrink-0 place-items-center rounded-full bg-accent text-white transition hover:bg-[#3d7dfa] disabled:opacity-40"><SendHorizontal size={16} /></button>
      </div>
    </form>
  )
}

function KeyWarning({ friend }: { friend: SocialsFriend }) {
  const [code, setCode] = useState('')
  useEffect(() => void api.socialsCode(friend.id).then(setCode, () => {}), [friend.id])
  return (
    <div className="m-3 rounded-3xl bg-warn/10 p-4 text-sm leading-relaxed">
      <p className="flex gap-2 font-bold text-warn"><ShieldAlert size={18} className="shrink-0" /> {t('Der Schlüssel von {0} hat sich geändert', friend.name)}</p>
      <p className="mt-1 text-ink/85">{t('Das passiert zum Beispiel nach einem PC-Wechsel. Frag am besten kurz nach und vergleicht diesen Code:')}</p>
      <p className="my-2 font-bold tracking-wide tabular-nums select-text">{code}</p>
      <Button onClick={() => attempt(t('Schlüssel nicht bestätigt'), () => api.socialsTrust(friend.id))}><Check size={16} /> {t('Neuen Schlüssel bestätigen')}</Button>
    </div>
  )
}

function Chat({ friend, open }: { friend: SocialsFriend; open: boolean }) {
  const loaded = useStore((s) => s.socials?.chats[friend.id]?.loaded ?? false)
  const [confirm, setConfirm] = useState(false)
  useEffect(() => { if (!loaded) void api.socialsHistory(friend.id) }, [friend.id, loaded])
  // Gelesen ist eine Nachricht erst, wenn der Verlauf wirklich zu sehen ist.
  useEffect(() => {
    const read = (): void => { if (open && friend.unread && document.hasFocus()) void api.socialsRead(friend.id) }
    read()
    addEventListener('focus', read)
    return () => removeEventListener('focus', read)
  }, [open, friend.id, friend.unread])
  return (
    <section aria-label={friend.name} className="flex min-w-0 flex-1 flex-col">
      <header className="flex items-center gap-3 px-4 pt-4 pb-3">
        <IconButton label={t('Zur Freundesliste')} className="sm:hidden!" onClick={() => useStore.setState({ socialsFriend: null })}><ArrowLeft size={18} /></IconButton>
        <Head id={friend.id} name={friend.name} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-bold">{friend.name}</h3>
          <p className={`truncate text-xs ${friend.online ? 'text-ok' : 'text-muted'}`}>{presence(friend)}</p>
        </div>
        {confirm ? (
          <>
            <Button variant="danger" className="py-2!" onClick={() => attempt(t('Freund nicht entfernt'), () => api.socialsRemove(friend.id)).then(() => useStore.setState({ socialsFriend: null }))}>{t('Wirklich entfernen')}</Button>
            <IconButton label={t('Abbrechen')} onClick={() => setConfirm(false)}><X size={17} /></IconButton>
          </>
        ) : <IconButton label={t('{0} als Freund entfernen', friend.name)} onClick={() => setConfirm(true)}><UserMinus size={17} /></IconButton>}
        <IconButton label={t('Schließen')} onClick={hideSocials}><X size={18} /></IconButton>
      </header>
      {friend.keyChanged && <KeyWarning friend={friend} />}
      <Messages friend={friend} />
      {!friend.keyChanged && <Composer friend={friend} />}
    </section>
  )
}

function FriendList({ socials, selected }: { socials: SocialsState; selected: string | null }) {
  const [name, setName] = useState('')
  const add = (e: FormEvent): void => {
    e.preventDefault()
    if (name.trim()) void attempt(t('Anfrage nicht gesendet'), () => api.socialsAdd(name)).then((ok) => ok && setName(''))
  }
  return (
    <aside aria-label={t('Freunde')} className={`w-full shrink-0 flex-col sm:flex sm:w-68 sm:border-r sm:border-white/8 ${selected ? 'hidden' : 'flex'}`}>
      <div className="flex items-center justify-between pt-4 pr-3 pb-3 pl-5">
        <h2 className="text-xl font-extrabold tracking-[-0.03em]">NaviraSocials</h2>
        <IconButton label={t('Schließen')} className={selected ? 'hidden!' : ''} onClick={hideSocials}><X size={18} /></IconButton>
      </div>
      <form onSubmit={add} className="flex gap-1.5 px-3 pb-2">
        <input className="field" value={name} maxLength={16} aria-label={t('Minecraft-Name')} placeholder={t('Freund hinzufügen')} onChange={(e) => setName(e.target.value)} />
        <IconButton type="submit" label={t('Anfrage senden')} disabled={!name.trim()}><UserPlus size={17} /></IconButton>
      </form>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {socials.incoming.length > 0 && <h3 className="px-3 pt-2 pb-1 text-xs font-semibold text-muted">{t('Anfragen')}</h3>}
        {socials.incoming.map((r) => (
          <div key={r.id} className="flex items-center gap-2 rounded-2xl p-2 pl-3">
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">{r.name}</span>
            <IconButton label={t('Anfrage von {0} annehmen', r.name)} className="text-ok!" onClick={() => api.socialsAccept(r.id)}><Check size={17} /></IconButton>
            <IconButton label={t('Anfrage von {0} ablehnen', r.name)} onClick={() => api.socialsRemove(r.id)}><X size={17} /></IconButton>
          </div>
        ))}
        <ul className="flex flex-col gap-0.5">
          {socials.friends.map((f) => (
            <li key={f.id}>
              <button type="button" aria-pressed={f.id === selected} onClick={() => showSocials(f.id)} className={`flex w-full items-center gap-3 rounded-[1.35rem] p-2 text-left transition-colors ${f.id === selected ? 'pill' : 'hover:bg-white/7'}`}>
                <span className="relative">
                  <Head id={f.id} name={f.name} />
                  {f.online && <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-panel bg-ok" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{f.name}</span>
                  <span className={`block truncate text-xs ${f.typing ? 'text-accent-bright' : 'text-muted'}`}>{presence(f)}</span>
                </span>
                {f.unread > 0 && <span aria-label={t('{0} ungelesen', f.unread)} className="grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[11px] font-bold text-white">{f.unread}</span>}
              </button>
            </li>
          ))}
        </ul>
        {!socials.friends.length && <p className="p-3 text-sm leading-relaxed text-muted">{t('Noch keine Freunde. Gib oben den Minecraft-Namen von jemandem ein, der NaviraSocials benutzt.')}</p>}
        {socials.outgoing.map((r) => (
          <div key={r.id} className="flex items-center gap-2 rounded-2xl p-2 pl-3 text-sm text-muted">
            <span className="min-w-0 flex-1 truncate">{t('{0}, angefragt', r.name)}</span>
            <IconButton label={t('Anfrage an {0} zurückziehen', r.name)} onClick={() => api.socialsRemove(r.id)}><X size={16} /></IconButton>
          </div>
        ))}
      </div>
    </aside>
  )
}

function Offline({ socials }: { socials: SocialsState }) {
  if (socials.status === 'setup') {
    return (
      <Empty>
        <div className="max-w-sm">
          <MessageCircle size={30} className="mx-auto mb-4 text-accent-bright" />
          <h2 className="text-xl font-extrabold text-ink">NaviraSocials</h2>
          <p className="mt-2">{t('Schreib deinen Freunden direkt aus dem Launcher. Auf diesem PC wird dafür ein geheimer Schlüssel angelegt, den auch die Mod benutzt.')}</p>
          <p className="mt-2">{t('Nutzt du NaviraSocials schon auf einem anderen PC, kopiere zuerst dessen Ordner .navirasocials hierher. Sonst ersetzt der neue Schlüssel den alten, und bisherige Nachrichten sind hier nicht lesbar.')}</p>
          <Button variant="primary" className="mt-5" onClick={() => attempt(t('NaviraSocials nicht aktiviert'), () => api.socialsEnable())}>{t('NaviraSocials aktivieren')}</Button>
        </div>
      </Empty>
    )
  }
  if (socials.status === 'outdated') return <Empty>{t('NaviraSocials wurde aktualisiert. Installiere die neueste Version des Launchers.')}</Empty>
  if (socials.status === 'connecting') return <Empty>{t('Verbinde mit NaviraSocials …')}</Empty>
  return (
    <Empty>
      <div>
        <p>{t('NaviraSocials ist gerade nicht erreichbar.')}</p>
        {socials.message && <p className="mt-1">{socials.message}</p>}
        <Button className="mt-4" onClick={() => api.socialsReconnect()}>{t('Erneut verbinden')}</Button>
      </div>
    </Empty>
  )
}

/** Nachrichten von NaviraSocials. Öffnet sich mit einem Wisch nach rechts, schließt sich mit einem nach links. */
export function SocialsPanel() {
  const ref = useRef<HTMLDivElement>(null)
  const enabled = useStore((s) => s.settings?.socials ?? false)
  const open = useStore((s) => s.socialsOpen) && enabled
  const socials = useStore((s) => s.socials)
  const selected = useStore((s) => s.socialsFriend)
  const change = useCallback((next: boolean) => (next ? showSocials() : hideSocials()), [])
  useSwipePanel(ref, enabled, open, change)
  useEffect(() => {
    if (!open) return
    ref.current?.focus({ preventScroll: true })
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) hideSocials() }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [open])
  if (!enabled || !socials) return null

  const friend = socials.friends.find((f) => f.id === selected)
  return (
    <>
      <div aria-hidden="true" onClick={hideSocials} className={`fixed inset-0 z-20 bg-black/45 transition-opacity duration-300 ${open ? '' : 'pointer-events-none opacity-0'}`} />
      <div
        ref={ref}
        role="dialog"
        aria-label="NaviraSocials"
        tabIndex={-1}
        inert={!open}
        className={`glass fixed top-20 bottom-4 left-4 z-20 flex w-[min(47rem,calc(100vw-2rem))] overflow-hidden rounded-[2rem] bg-panel/95! outline-none transition-[translate] duration-400 ease-[cubic-bezier(0.2,0.8,0.2,1)] ${open ? '' : '-translate-x-[calc(100%+2rem)]'}`}
      >
        {/* Bekannte Freunde und Verläufe bleiben sichtbar, wenn die Verbindung kurz abreißt. */}
        {socials.status === 'ready' || (socials.friends.length > 0 && socials.status !== 'outdated') ? (
          <>
            <FriendList socials={socials} selected={friend?.id ?? null} />
            {friend ? <Chat key={friend.id} friend={friend} open={open} /> : <div className="hidden flex-1 sm:block"><Empty>{t('Wähle links jemanden aus.')}</Empty></div>}
          </>
        ) : (
          <div className="relative flex-1">
            <Offline socials={socials} />
            <IconButton label={t('Schließen')} className="absolute! top-4 right-3" onClick={hideSocials}><X size={18} /></IconButton>
          </div>
        )}
      </div>
    </>
  )
}
