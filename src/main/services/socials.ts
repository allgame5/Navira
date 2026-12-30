import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { t } from '../../shared/i18n.ts'
import type { Notice, SocialsChat, SocialsFriend, SocialsMessage, SocialsState } from '../../shared/types.ts'
import { launcherLog } from '../core/log.ts'
import { IMAGE_AAD, loginHash, newImageKey, openSealed, seal, SocialsVault } from '../core/socials-crypto.ts'
import { activeSession, listAccounts } from './accounts.ts'
import { getSettings } from './settings.ts'

/** Adresse und Fingerabdruck des NaviraSocials-Servers, passend zu mod/gradle.properties (default_server). */
const SERVER = process.env.NAVIRA_SOCIALS_SERVER ?? 'https://api.socials.codeflash.eu'
const SERVER_PIN = process.env.NAVIRA_SOCIALS_SERVER ? '' : 'umJlA7tUHoecuWMtn1GI6m35qNS0SmNitCIpl7xV71s'
const PROTOCOL = 3
const RETRY_MS = [1000, 2000, 5000, 15_000, 30_000, 60_000]
const TYPING_MS = 4000
const REQUEST_MS = 20_000

interface Friend extends SocialsFriend { key: string }
type Raw = Record<string, unknown>

let events: { state(s: SocialsState): void; notice(n: Omit<Notice, 'id' | 'time'>): void }
let ws: WebSocket | null = null
let vault: SocialsVault | null = null
/** Account, für den die Verbindung gilt */
let account = ''
let me = ''
let token = ''
let maxImage = 3 << 20
let failures = 0
let retry: NodeJS.Timeout | null = null
let friends: Friend[] = []
const pending = new Map<string, NodeJS.Timeout>()
const skins = new Map<string, Promise<string | null>>()
const images = new Map<string, Promise<string>>()
let state: Omit<SocialsState, 'friends'> = { status: 'off', message: null, incoming: [], outgoing: [], chats: {} }

export const initSocials = (e: typeof events): void => void (events = e)

export const getSocials = (): SocialsState => ({ ...state, friends: friends.map(({ key: _, ...f }) => f) })

const publish = (patch: Partial<typeof state> = {}): void => {
  state = { ...state, ...patch }
  events.state(getSocials())
}

const dashed = (uuid: string): string => uuid.replaceAll('-', '').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')

/** Derselbe Ordner wie bei der Mod, damit Spiel und Launcher denselben Schlüssel benutzen. */
export function keyFolder(uuid: string): string {
  const now = join(homedir(), '.navirasocials')
  const before = join(homedir(), '.navirasozials')
  return join(!existsSync(now) && existsSync(before) ? before : now, dashed(uuid))
}

export const activeUuid = (): string => listAccounts().find((a) => a.active && !a.loginError)?.uuid ?? ''

/** Verbindet, trennt oder wechselt den Account, je nach Einstellung und Anmeldung. */
export function syncSocials(): void {
  const uuid = getSettings().socials ? activeUuid() : ''
  if (uuid === account && (uuid === '' || state.status !== 'off')) return
  disconnect()
  account = uuid
  if (!uuid) return publish({ status: 'off' })
  if (!SocialsVault.exists(keyFolder(uuid))) return publish({ status: 'setup' })
  void connect()
}

export async function enableSocials(): Promise<void> {
  const uuid = activeUuid()
  if (!uuid) throw new Error(t('Bitte melde dich zuerst mit deinem Microsoft-Konto an.'))
  if (!SocialsVault.exists(keyFolder(uuid))) SocialsVault.create(keyFolder(uuid))
  reconnect()
}

export function reconnect(): void {
  disconnect()
  account = ''
  syncSocials()
}

function disconnect(): void {
  if (retry) clearTimeout(retry)
  retry = null
  failures = 0
  const old = ws
  ws = null
  old?.close()
  vault = null
  me = token = ''
  friends = []
  pending.forEach((timer) => clearTimeout(timer))
  pending.clear()
  skins.clear()
  images.clear()
  state = { status: 'off', message: null, incoming: [], outgoing: [], chats: {} }
}

async function connect(): Promise<void> {
  const uuid = account
  retry = null
  try {
    vault ??= new SocialsVault(keyFolder(uuid))
  } catch (e) {
    launcherLog('ERROR', (e as Error).message)
    return publish({ status: 'failed', message: (e as Error).message })
  }
  publish({ status: 'connecting', message: null })
  const socket = new WebSocket(`${SERVER.replace(/^http/, 'ws')}/ws`)
  ws = socket
  socket.onmessage = (e) => {
    if (ws !== socket || typeof e.data !== 'string') return
    let message: Raw
    try {
      message = JSON.parse(e.data) as Raw
    } catch {
      return
    }
    handle(socket, message).catch((err: Error) => {
      launcherLog('WARN', `NaviraSocials: ${err.message}`)
      if (state.status === 'connecting') publish({ message: err.message })
      if (state.status === 'connecting') socket.close()
    })
  }
  socket.onerror = () => {}
  socket.onclose = (e) => {
    if (ws !== socket) return
    ws = null
    token = ''
    friends = friends.map((f) => ({ ...f, online: false, typing: false }))
    // Nach einem Verbindungsabbruch können Nachrichten fehlen, deshalb die Verläufe neu laden.
    const chats = Object.fromEntries(Object.entries(state.chats).map(([id, c]) => [id, { ...c, loaded: false }]))
    if (e.code === 4004) return publish({ status: 'outdated', chats })
    publish({ status: 'failed', chats, message: e.code === 4003 ? t('Minecraft hat die Anmeldung nicht bestätigt.') : state.message })
    retry = setTimeout(() => void connect(), RETRY_MS[Math.min(failures++, RETRY_MS.length - 1)]!)
  }
}

const send = (o: Raw): boolean => {
  if (ws?.readyState !== WebSocket.OPEN) return false
  ws.send(JSON.stringify(o))
  return true
}

/** Meldet sich an wie die Mod: Das Zugriffstoken geht nur an Mojang, der Server fragt dort nach. */
/** Bestätigt eine Server-ID bei Mojang, wie beim Betreten eines Minecraft-Servers. */
export async function joinMojang(serverId: string, offline = false): Promise<string> {
  const session = await activeSession()
  if (!offline) {
    const res = await fetch('https://sessionserver.mojang.com/session/minecraft/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken: session.accessToken, selectedProfile: session.uuid.replaceAll('-', ''), serverId }),
      signal: AbortSignal.timeout(REQUEST_MS)
    })
    if (!res.ok) throw new Error(t('Minecraft hat die Anmeldung nicht bestätigt.'))
  }
  return session.name
}

async function authenticate(socket: WebSocket, nonce: string, offline: boolean): Promise<void> {
  const name = await joinMojang(loginHash(nonce, SERVER_PIN), offline)
  if (ws === socket && vault) send({ t: 'auth', v: PROTOCOL, name, key: vault.publicKey })
}

const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : [])

function readLists(o: Raw): Partial<typeof state> {
  friends = list(o.friends).map((r): Friend => {
    const id = String(r.id)
    const key = String(r.key ?? '')
    vault!.observe(id, key)
    return {
      id, key, name: String(r.name), online: !!r.online, activity: String(r.activity ?? 'none'), server: String(r.server ?? ''),
      lastSeen: Number(r.lastSeen ?? 0), unread: Number(r.unread ?? 0), typing: friends.find((f) => f.id === id)?.typing ?? false,
      keyChanged: !!key && !vault!.isCurrent(id, key)
    }
  })
  sortFriends()
  const names = (v: unknown): { id: string; name: string }[] => list(v).map((r) => ({ id: String(r.id), name: String(r.name) }))
  return { incoming: names(o.incoming), outgoing: names(o.outgoing) }
}

const sortFriends = (): void => void friends.sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name))
const updateFriend = (id: string, patch: Partial<Friend>): void => void (friends = friends.map((f) => (f.id === id ? { ...f, ...patch } : f)))

const chatOf = (id: string): SocialsChat => state.chats[id] ?? { messages: [], loaded: false, more: false }
const setChat = (id: string, chat: SocialsChat): void => publish({ chats: { ...state.chats, [id]: chat } })

function decode(raw: Raw): SocialsMessage | null {
  const from = String(raw.from)
  const image = String(raw.image ?? '')
  const opened = vault!.openMessage(me, from, String(raw.to), image, String(raw.box))
  return opened && { id: Number(raw.id), text: opened.text, image: image ? { id: image, key: opened.imageKey } : null, at: Number(raw.at), mine: from === me }
}

/** Texte zu den Meldungen des Servers */
function explain(code: string, name: string): string {
  const texts: Record<string, string> = {
    unknown_user: t('{0} benutzt NaviraSocials noch nicht.', name),
    already_friends: t('{0} ist schon in deiner Freundesliste.', name),
    already_sent: t('{0} hat schon eine Anfrage von dir.', name),
    self: t('Das bist du selbst.'),
    bad_name: t('Das ist kein gültiger Minecraft-Name.'),
    blocked: t('Diese Person ist blockiert oder hat dich blockiert.'),
    not_friends: t('Ihr seid nicht mehr befreundet.'),
    slow_down: t('Das war zu schnell. Warte einen Moment.'),
    too_many_devices: t('Du bist schon auf zu vielen Geräten verbunden.'),
    request: t('{0} möchte dich als Freund hinzufügen.', name),
    accepted: t('{0} hat deine Anfrage angenommen.', name),
    sent: t('Anfrage an {0} ist gesendet.', name)
  }
  return texts[code] ?? t('Das hat nicht geklappt ({0}).', code)
}

async function handle(socket: WebSocket, o: Raw): Promise<void> {
  switch (o.t) {
    case 'hello':
      if (o.v !== PROTOCOL) return publish({ status: 'outdated' }), void socket.close()
      return authenticate(socket, String(o.nonce), !!o.offline && !!process.env.NAVIRA_SOCIALS_SERVER)
    case 'ready':
      me = String((o.me as Raw).id)
      token = String(o.token)
      maxImage = Number(o.maxImage) - 64
      failures = 0
      // „web“ heißt für Freunde: erreichbar, aber nicht im Spiel.
      send({ t: 'status', activity: 'web', server: '' })
      launcherLog('INFO', t('Mit NaviraSocials verbunden'))
      return publish({ status: 'ready', message: null, ...readLists(o) })
    case 'lists':
      return publish(readLists(o))
    case 'presence':
      updateFriend(String(o.id), { online: !!o.online, activity: String(o.activity), server: String(o.server ?? ''), lastSeen: Number(o.lastSeen) })
      sortFriends()
      return publish()
    case 'typing': {
      const from = String(o.from)
      clearTimeout(pending.get(from))
      pending.set(from, setTimeout(() => { updateFriend(from, { typing: false }); publish() }, TYPING_MS))
      updateFriend(from, { typing: true })
      return publish()
    }
    case 'chat.history': {
      const id = String(o.with)
      const chat = chatOf(id)
      const known = new Set(chat.messages.map((m) => m.id))
      const page = list(o.messages).map(decode).filter((m): m is SocialsMessage => !!m && !known.has(m.id))
      const messages = [...page, ...chat.messages].sort((a, b) => a.id - b.id)
      return setChat(id, { messages, loaded: true, more: !!o.more })
    }
    case 'chat.msg': {
      const message = decode(o)
      const id = String(o.from) === me ? String(o.to) : String(o.from)
      if (!message) return
      const chat = chatOf(id)
      if (!message.mine) {
        const friend = friends.find((f) => f.id === id)
        updateFriend(id, { unread: (friend?.unread ?? 0) + 1, typing: false })
        events.notice({ kind: 'message', title: friend?.name ?? 'NaviraSocials', body: message.text || t('Hat ein Bild geschickt.'), friendId: id })
      }
      return chat.loaded ? setChat(id, { ...chat, messages: [...chat.messages, message] }) : publish()
    }
    case 'notice':
      return events.notice({ kind: 'info', title: 'NaviraSocials', body: explain(String(o.code), String(o.name ?? '')) })
    case 'error':
      if (o.code !== 'login_failed') events.notice({ kind: 'error', title: 'NaviraSocials', body: explain(String(o.code), String(o.arg ?? '')) })
      return
    case 'call.incoming': {
      const name = friends.find((f) => f.id === String(o.from))?.name ?? ''
      return events.notice({ kind: 'info', title: t('{0} ruft an', name), body: t('Annehmen kannst du den Anruf im Spiel oder auf socials.codeflash.eu.') })
    }
  }
}

function needFriend(id: string): Friend {
  const friend = friends.find((f) => f.id === id)
  if (!friend) throw new Error(t('Ihr seid nicht mehr befreundet.'))
  return friend
}

/** Lädt die neuesten oder, falls schon welche da sind, die davor liegenden Nachrichten. */
export function loadHistory(id: string): void {
  const chat = chatOf(id)
  if (chat.loaded && !chat.more) return
  send({ t: 'chat.history', with: id, before: chat.loaded ? (chat.messages[0]?.id ?? 0) : 0 })
}

export function markRead(id: string): void {
  if (!friends.find((f) => f.id === id)?.unread) return
  updateFriend(id, { unread: 0 })
  send({ t: 'chat.read', with: id })
  publish()
}

export const sendTyping = (id: string): void => void send({ t: 'typing', to: id })

const request = async (path: string, init: RequestInit = {}): Promise<Response> => {
  if (!token) throw new Error(t('NaviraSocials ist gerade nicht verbunden.'))
  return fetch(SERVER + path, { ...init, headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(REQUEST_MS) })
}

export async function sendMessage(id: string, text: string, image?: Uint8Array): Promise<void> {
  const friend = needFriend(id)
  const body = String(text).trim().slice(0, 1000)
  if (!body && !image) return
  if (!vault!.isCurrent(id, friend.key)) throw new Error(t('Bestätige zuerst den neuen Schlüssel von {0}.', friend.name))
  let uploaded = { id: '', key: '' }
  if (image) {
    const key = newImageKey()
    const data = seal(key, IMAGE_AAD, image)
    if (data.length > maxImage) throw new Error(t('Das Bild ist zu groß.'))
    const res = await request('/images', { method: 'POST', body: data as BodyInit })
    if (res.status !== 201) throw new Error(res.status === 507 ? t('Dein Speicher für Bilder ist voll.') : t('Das Bild wurde nicht hochgeladen.'))
    uploaded = { id: String(((await res.json()) as Raw).id), key: key.toString('base64') }
  }
  const box = vault!.sealMessage(me, id, friend.key, body, uploaded.id, uploaded.key)
  if (!send({ t: 'chat.send', to: id, box, ...(uploaded.id ? { image: uploaded.id } : {}) })) throw new Error(t('NaviraSocials ist gerade nicht verbunden.'))
}

const mimeOf = (b: Buffer): string | null =>
  b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b.readUInt32BE(0) === 0x89504e47 ? 'image/png' : b.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp' : b.toString('latin1', 0, 3) === 'GIF' ? 'image/gif' : null

function remember<T>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>): Promise<T> {
  let value = cache.get(key)
  if (!value) {
    value = load()
    value.catch(() => cache.delete(key))
    cache.set(key, value)
  }
  return value
}

export function loadImage(id: string, key: string): Promise<string> {
  return remember(images, id, async () => {
    if (!/^[0-9a-f]{32}$/.test(id)) throw new Error(t('Das Bild gibt es nicht mehr.'))
    const res = await request(`/images/${id}`)
    if (!res.ok) throw new Error(t('Das Bild gibt es nicht mehr.'))
    const plain = openSealed(Buffer.from(key, 'base64'), IMAGE_AAD, new Uint8Array(await res.arrayBuffer()))
    const mime = mimeOf(plain)
    if (!mime) throw new Error(t('Das Bild lässt sich nicht anzeigen.'))
    return `data:${mime};base64,${plain.toString('base64')}`
  })
}

export function loadSkin(playerId: string): Promise<string | null> {
  const id = playerId.replaceAll('-', '')
  return remember(skins, id, async () => {
    if (!/^[0-9a-f]{32}$/.test(id)) return null
    const res = await request(`/skin/${id}`)
    return res.ok ? `data:image/png;base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}` : null
  })
}

export function trustFriend(id: string): void {
  vault!.trust(id, needFriend(id).key)
  updateFriend(id, { keyChanged: false })
  const { [id]: _, ...chats } = state.chats
  publish({ chats })
  loadHistory(id)
}

export const safetyCode = (id: string): string => vault!.safetyCode(me, id, needFriend(id).key)
export const addFriend = (name: string): void => void send({ t: 'friend.add', name: name.trim() })
export const acceptFriend = (id: string): void => void send({ t: 'friend.accept', id })
export const removeFriend = (id: string): void => void send({ t: 'friend.remove', id })
