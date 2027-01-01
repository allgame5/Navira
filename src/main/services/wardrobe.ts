import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Cape, Look, LookPatch, WardrobeState } from '../../shared/types.ts'
import { fetchJson, HttpError, sha1Of } from '../core/http.ts'
import { inspectSkin } from '../core/skin.ts'
import { replaceFile, sharedDir } from '../naviracore/shared-folder.ts'
import { activeSession, listAccounts, setSkin } from './accounts.ts'
import type { StoredAccount } from './auth.ts'
import { t } from '../../shared/i18n.ts'

/**
 * Die Garderobe liegt im gemeinsamen Ordner, denn NaviraMENUS zeigt im Spiel dieselbe:
 *
 *   wardrobe/index.json   { worn, looks: [{ id, name, file, slim, cape }] }
 *   wardrobe/<sha1>.png   die Skins
 */
interface Entry { id: string; name: string; file: string; slim: boolean; cape: string | null }
interface Index { worn: string | null; looks: Entry[] }

const PROFILE = 'https://api.minecraftservices.com/minecraft/profile'
const TEXTURE = /^https?:\/\/textures\.minecraft\.net\/texture\/[0-9a-f]{1,64}$/
const FILE = /^[0-9a-f]{40}\.png$/
const MAX_LOOKS = 200

interface MinecraftProfile {
  skins?: { state: string; url: string; variant: string }[]
  capes?: { id: string; state: string; url: string; alias: string }[]
}

let capes: { owner: string; list: Cape[] } | null = null
let onChange: (state: WardrobeState) => void = () => {}

export const setWardrobeListener = (fn: typeof onChange): void => void (onChange = fn)

const dir = (): string => join(sharedDir(), 'wardrobe')

function readIndex(): Index {
  try {
    const { worn, looks } = JSON.parse(readFileSync(join(dir(), 'index.json'), 'utf8')) as Partial<Index>
    const valid = (Array.isArray(looks) ? looks : []).filter((l) => typeof l?.id === 'string' && FILE.test(l.file) && existsSync(join(dir(), l.file)))
    return {
      worn: typeof worn === 'string' ? worn : null,
      looks: valid.map((l) => ({ id: l.id, name: String(l.name), file: l.file, slim: l.slim === true, cape: typeof l.cape === 'string' ? l.cape : null }))
    }
  } catch {
    return { worn: null, looks: [] }
  }
}

function saveIndex(index: Index): WardrobeState {
  replaceFile(join(dir(), 'index.json'), JSON.stringify(index, null, 2))
  const state = currentState(index)
  onChange(state)
  return state
}

const dataUrl = (data: Uint8Array): string => `data:image/png;base64,${Buffer.from(data).toString('base64')}`

const toLook = ({ file, ...rest }: Entry): Look => ({ ...rest, image: dataUrl(readFileSync(join(dir(), file))) })

function currentState(index = readIndex()): WardrobeState {
  const owner = listAccounts().find((a) => a.active)?.uuid
  return { looks: index.looks.map(toLook), worn: index.worn, capes: capes && capes.owner === owner ? capes.list : [] }
}

async function texture(url: string): Promise<Buffer> {
  if (!TEXTURE.test(url)) throw new Error(t('Unbekannte Adresse für einen Skin.'))
  const res = await fetch(url.replace(/^http:/, 'https:'), { signal: AbortSignal.timeout(20_000) })
  if (!res.ok) throw new HttpError(res.status, url)
  return Buffer.from(await res.arrayBuffer())
}

function store(index: Index, name: string, data: Uint8Array, slim = inspectSkin(data).slim, cape: string | null = null): Entry {
  inspectSkin(data)
  if (index.looks.length >= MAX_LOOKS) throw new Error(t('Die Garderobe ist voll. Lösche zuerst ein Outfit.'))
  const file = `${sha1Of(data)}.png`
  if (!existsSync(join(dir(), file))) replaceFile(join(dir(), file), data)
  const entry: Entry = { id: randomUUID(), name: cleanName(name), file, slim, cape }
  index.looks.unshift(entry)
  return entry
}

const cleanName = (name: string): string => name.replace(/\s+/g, ' ').trim().slice(0, 40) || 'Skin'

/** Anfrage an Mojang mit dem angemeldeten Konto. Ergibt das Profil mit Skins und Capes. */
async function profileRequest(account: StoredAccount, path: string, init: RequestInit = {}): Promise<MinecraftProfile> {
  let res: Response
  try {
    res = await fetch(PROFILE + path, { ...init, headers: { ...init.headers, Authorization: `Bearer ${account.accessToken}` }, signal: AbortSignal.timeout(30_000) })
  } catch (e) {
    throw new Error(t('Keine Verbindung zu {0}', 'api.minecraftservices.com'), { cause: e })
  }
  if (res.status === 429) throw new Error(t('Mojang erlaubt nur wenige Wechsel hintereinander. Warte eine Minute und versuche es noch einmal.'))
  if (!res.ok) throw new Error(t('Mojang hat den Wechsel abgelehnt ({0}).', res.status))
  return (await res.json().catch(() => ({}))) as MinecraftProfile
}

async function takeCapes(account: StoredAccount, profile: MinecraftProfile): Promise<void> {
  const known = new Map(capes?.owner === account.uuid ? capes.list.map((c) => [c.id, c.image]) : [])
  const list = await Promise.all(
    (profile.capes ?? []).map(async (c): Promise<Cape | null> => {
      const image = known.get(c.id) ?? (await texture(c.url).then(dataUrl).catch(() => null))
      return image ? { id: c.id, name: c.alias, image, active: c.state === 'ACTIVE' } : null
    })
  )
  capes = { owner: account.uuid, list: list.filter((c) => c !== null) }
}

export const getWardrobe = (): WardrobeState => currentState()

/** Holt Skin und Capes des Kontos. Ein Skin, der hier noch fehlt, kommt in die Garderobe. */
export async function refreshWardrobe(): Promise<WardrobeState> {
  const account = await activeSession()
  const profile = await profileRequest(account, '')
  await takeCapes(account, profile)
  const index = readIndex()
  const skin = profile.skins?.find((s) => s.state === 'ACTIVE')
  if (skin) {
    const data = await texture(skin.url)
    const file = `${sha1Of(data)}.png`
    const slim = skin.variant === 'SLIM'
    const cape = capes!.list.find((c) => c.active)?.id ?? null
    const same = index.looks.filter((l) => l.file === file && l.slim === slim)
    const worn = same.find((l) => l.id === index.worn) ?? same.find((l) => l.cape === cape) ?? same[0] ?? store(index, account.name, data, slim, cape)
    index.worn = worn.id
    setSkin(account.uuid, skin.url.replace(/^http:/, 'https:'))
  }
  return saveIndex(index)
}

export function addLook(name: string, data: Uint8Array): WardrobeState {
  const index = readIndex()
  store(index, name, data)
  return saveIndex(index)
}

export const addLookFile = async (path: string, name: string): Promise<WardrobeState> => addLook(name, await readFile(path))

/** Skin eines anderen Spielers über seinen Namen */
export async function addLookOf(player: string): Promise<WardrobeState> {
  const name = player.trim()
  if (!/^\w{2,16}$/.test(name)) throw new Error(t('Das ist kein gültiger Spielername.'))
  const missing = (e: unknown): never => {
    throw e instanceof HttpError && (e.status === 404 || e.status === 400) ? new Error(t('Den Spieler {0} gibt es nicht.', name)) : e
  }
  const found = await fetchJson<{ id: string; name: string }>(`https://api.mojang.com/users/profiles/minecraft/${name}`).catch(missing)
  const profile = await fetchJson<{ properties: { name: string; value: string }[] }>(`https://sessionserver.mojang.com/session/minecraft/profile/${found.id}`).catch(missing)
  const value = profile.properties.find((p) => p.name === 'textures')?.value ?? ''
  const skin = JSON.parse(Buffer.from(value, 'base64').toString() || '{}').textures?.SKIN as { url: string; metadata?: { model?: string } } | undefined
  if (!skin) throw new Error(t('{0} hat keinen eigenen Skin.', found.name))
  const data = await texture(skin.url)
  const index = readIndex()
  store(index, found.name, data, skin.metadata?.model === 'slim')
  return saveIndex(index)
}

export function updateLook(id: string, patch: LookPatch): WardrobeState {
  const index = readIndex()
  const look = index.looks.find((l) => l.id === id)
  if (!look) throw new Error(t('Dieses Outfit gibt es nicht mehr.'))
  if (patch.name !== undefined) look.name = cleanName(String(patch.name))
  if (patch.slim !== undefined) look.slim = patch.slim === true
  if (patch.cape !== undefined) look.cape = patch.cape === null ? null : String(patch.cape)
  return saveIndex(index)
}

export function duplicateLook(id: string): WardrobeState {
  const index = readIndex()
  const at = index.looks.findIndex((l) => l.id === id)
  if (at < 0) throw new Error(t('Dieses Outfit gibt es nicht mehr.'))
  if (index.looks.length >= MAX_LOOKS) throw new Error(t('Die Garderobe ist voll. Lösche zuerst ein Outfit.'))
  index.looks.splice(at + 1, 0, { ...index.looks[at]!, id: randomUUID() })
  return saveIndex(index)
}

export function deleteLook(id: string): WardrobeState {
  const index = readIndex()
  const look = index.looks.find((l) => l.id === id)
  const looks = index.looks.filter((l) => l.id !== id)
  if (look && !looks.some((l) => l.file === look.file)) rmSync(join(dir(), look.file), { force: true })
  return saveIndex({ worn: index.worn === id ? null : index.worn, looks })
}

/** Zieht das Outfit an: Skin und Cape gelten danach überall, auch in anderen Launchern. */
export async function wearLook(id: string): Promise<WardrobeState> {
  const look = readIndex().looks.find((l) => l.id === id)
  if (!look) throw new Error(t('Dieses Outfit gibt es nicht mehr.'))
  const account = await activeSession()
  const form = new FormData()
  form.set('variant', look.slim ? 'slim' : 'classic')
  form.set('file', new Blob([new Uint8Array(readFileSync(join(dir(), look.file)))], { type: 'image/png' }), 'skin.png')
  let profile = await profileRequest(account, '/skins', { method: 'POST', body: form })
  const active = profile.capes?.find((c) => c.state === 'ACTIVE')?.id ?? null
  // Ein Cape, das dieses Konto nicht besitzt, bleibt einfach weg.
  const wanted = profile.capes?.some((c) => c.id === look.cape) ? look.cape : null
  if (wanted !== active) {
    profile = await profileRequest(account, '/capes/active', wanted
      ? { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ capeId: wanted }) }
      : { method: 'DELETE' })
  }
  await takeCapes(account, profile)
  const url = profile.skins?.find((s) => s.state === 'ACTIVE')?.url
  if (url) setSkin(account.uuid, url.replace(/^http:/, 'https:'))
  return saveIndex({ ...readIndex(), worn: id })
}
