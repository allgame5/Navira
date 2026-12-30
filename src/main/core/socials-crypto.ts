import {
  createCipheriv, createDecipheriv, createHash, createPrivateKey, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes, randomUUID,
  type KeyObject
} from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { t } from '../../shared/i18n.ts'
import { readFormerKeys, readKey, writeKey } from '../naviracore/index.ts'

/**
 * Dieselbe Verschlüsselung wie in der Mod NaviraCORE (crypto/Crypto.java und crypto/MessageKeys.java):
 * X25519, HKDF-SHA256 und AES-256-GCM. Jede Abweichung würde heißen, dass sich Mod und Launcher nicht mehr lesen können.
 */
const VERSION = 2
const KEY = 32
const HEAD = 1 + 2 * KEY
const PAD = 64
/** Steuerzeichen und das Minecraft-Zeichen § fliegen raus, Zeilenumbrüche bleiben. */
const CLEAN = /[\p{Cc}§]/gu
export const IMAGE_AAD = 'navirasocials image v2'

const b64 = (b: Uint8Array): string => Buffer.from(b).toString('base64')
const unb64 = (s: string): Buffer => Buffer.from(s, 'base64')
const sorted = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`)

const rawPublic = (key: KeyObject): Buffer => Buffer.from((key.export({ format: 'jwk' }) as { x: string }).x, 'base64url')
const fromRaw = (raw: Buffer): KeyObject =>
  createPublicKey({ key: { kty: 'OKP', crv: 'X25519', x: raw.toString('base64url') }, format: 'jwk' })

/** 12 Byte Startwert, verschlüsselter Inhalt, 16 Byte Prüfsumme */
export function seal(key: Uint8Array, aad: Uint8Array | string, plain: Uint8Array): Buffer {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, nonce).setAAD(Buffer.from(aad as string))
  return Buffer.concat([nonce, cipher.update(plain), cipher.final(), cipher.getAuthTag()])
}

export function openSealed(key: Uint8Array, aad: Uint8Array | string, sealed: Uint8Array): Buffer {
  const data = Buffer.from(sealed)
  if (data.length < 28) throw new Error('zu kurz')
  const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12)).setAAD(Buffer.from(aad as string)).setAuthTag(data.subarray(-16))
  return Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()])
}

type Trusted = Record<string, string[]>

/** Eigener Schlüssel und bestätigte Schlüssel der Freunde, im selben Ordner wie bei der Mod. */
export class SocialsVault {
  readonly publicKey: string
  /** Öffentlicher → geheimer Schlüssel, der aktuelle und die früheren */
  readonly #own = new Map<string, KeyObject>()
  readonly #trustedFile: string
  readonly #chatKeys = new Map<string, Buffer>()
  #trusted: Trusted = {}

  static exists = (dir: string): boolean => existsSync(join(dir, 'identity.json'))

  /** Legt einen neuen Schlüssel an. Ein vorhandener wird nie ersetzt, sonst wäre der alte Verlauf verloren. */
  static create(dir: string): void {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const { privateKey, publicKey } = generateKeyPairSync('x25519')
    if (SocialsVault.exists(dir)) throw new Error('EEXIST: Es gibt schon einen Schlüssel')
    writeKey(dir, { secret: b64(privateKey.export({ format: 'der', type: 'pkcs8' })), public: b64(rawPublic(publicKey)) })
  }

  constructor(dir: string) {
    const file = join(dir, 'identity.json')
    this.#trustedFile = join(dir, 'trusted.json')
    try {
      const mine = readKey(dir)
      for (const k of [...readFormerKeys(dir), mine]) this.#own.set(k.public, createPrivateKey({ key: unb64(k.secret), format: 'der', type: 'pkcs8' }))
      this.publicKey = mine.public
    } catch (e) {
      throw new Error(t('Die Schlüsseldatei von NaviraSocials ist beschädigt: {0}', file), { cause: e })
    }
    this.#load()
  }

  /** Die Mod schreibt dieselbe Datei, deshalb vor jeder Änderung neu lesen. */
  #load(): void {
    this.#trusted = existsSync(this.#trustedFile) ? ((JSON.parse(readFileSync(this.#trustedFile, 'utf8')) as Trusted | null) ?? {}) : {}
  }

  /** Der erste Schlüssel einer Person wird übernommen, spätere Änderungen muss der Nutzer bestätigen. */
  observe(person: string, key: string): void {
    if (key && !this.#trusted[person]) this.trust(person, key)
  }

  trust(person: string, key: string): void {
    this.#load()
    this.#trusted[person] = [...(this.#trusted[person] ?? []).filter((k) => k !== key), key]
    writeFileSync(`${this.#trustedFile}.navira`, JSON.stringify(this.#trusted, null, 2), { mode: 0o600 })
    renameSync(`${this.#trustedFile}.navira`, this.#trustedFile)
    if (process.platform !== 'win32') chmodSync(this.#trustedFile, 0o600)
  }

  isCurrent = (person: string, key: string): boolean => !!key && this.#trusted[person]?.at(-1) === key

  #chatKey(other: string, mine = this.publicKey): Buffer {
    let key = this.#chatKeys.get(`${mine}|${other}`)
    if (!key) {
      const shared = diffieHellman({ privateKey: this.#own.get(mine)!, publicKey: fromRaw(unb64(other)) })
      key = Buffer.from(hkdfSync('sha256', shared, Buffer.alloc(32), `navirasocials chat v2|${sorted(mine, other)}`, 32))
      this.#chatKeys.set(`${mine}|${other}`, key)
    }
    return key
  }

  /** Alles, was der Server offen sieht, wird mitgesichert: Er kann nichts umhängen oder vertauschen. */
  #bind = (from: string, to: string, image: string, head: Uint8Array): Buffer => Buffer.concat([Buffer.from(`msg|${from}|${to}|${image}|`), head])

  sealMessage(me: string, to: string, key: string, text: string, image = '', imageKey = ''): string {
    const plain = Buffer.from(JSON.stringify({ i: randomUUID(), t: text, k: imageKey }))
    // Auf volle 64 Byte auffüllen, um die Länge zu verschleiern.
    const padded = Buffer.alloc(Math.ceil(plain.length / PAD) * PAD, 0x20)
    plain.copy(padded)
    const head = Buffer.concat([Buffer.from([VERSION]), unb64(this.publicKey), unb64(key)])
    return b64(Buffer.concat([head, seal(this.#chatKey(key), this.#bind(me, to, image, head), padded)]))
  }

  /** null, wenn die Nachricht nicht lesbar oder nicht echt ist. */
  openMessage(me: string, from: string, to: string, image: string, box: string): { text: string; imageKey: string } | null {
    try {
      const raw = unb64(box)
      if (raw.length < HEAD || raw[0] !== VERSION) return null
      const own = from === me
      const sender = b64(raw.subarray(1, 1 + KEY))
      const receiver = b64(raw.subarray(1 + KEY, HEAD))
      const other = own ? receiver : sender
      const mine = own ? sender : receiver
      if (!this.#own.has(mine)) return null
      if (!this.#trusted[own ? to : from]?.includes(other)) return null
      const head = raw.subarray(0, HEAD)
      const o = JSON.parse(openSealed(this.#chatKey(other, mine), this.#bind(from, to, image, head), raw.subarray(HEAD)).toString('utf8')) as { t: string; k?: string }
      return { text: String(o.t).replace(CLEAN, (c) => (c === '\n' ? c : '')).slice(0, 1000), imageKey: String(o.k ?? '') }
    } catch {
      return null
    }
  }

  /** Beide Seiten sehen dieselben 30 Ziffern, solange niemand dazwischen sitzt. */
  safetyCode(me: string, person: string, key: string): string {
    const h = createHash('sha512').update(`navirasocials code|${sorted(`${me}:${this.publicKey}`, `${person}:${key}`)}`).digest()
    return Array.from({ length: 6 }, (_, i) => String(h.readUIntBE(i * 5, 5) % 100_000).padStart(5, '0')).join(' ')
  }
}

export const newImageKey = (): Buffer => randomBytes(32)

/** Muss exakt so auch im Server stehen (app.js, loginHash). */
export const loginHash = (nonce: string, pin: string): string => createHash('sha1').update(`navirasocials|${nonce}|${pin}`).digest('hex')
