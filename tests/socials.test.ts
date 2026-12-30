import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { IMAGE_AAD, openSealed, seal, SocialsVault } from '../src/main/core/socials-crypto.ts'

/**
 * Werte, die der echte Java-Code der Mod erzeugt hat. Schlägt hier etwas fehl, können sich Mod und Launcher nicht mehr lesen.
 * Die Datei liegt nur im privaten Repository NaviraSOZIALS_web (test/vectors.json). Fehlt sie, wird der Test übersprungen.
 */
const VECTORS = new URL('data/socials-vectors.json', import.meta.url)
const v = (existsSync(VECTORS) ? JSON.parse(readFileSync(VECTORS, 'utf8')) : {}) as Record<string, string> & { bTrusted: object }
const folder = (): string => mkdtempSync(join(tmpdir(), 'navira-socials-'))
process.env.NAVIRA_SHARED_DIR = folder()

function modVault(): SocialsVault {
  const dir = folder()
  writeFileSync(join(dir, 'identity.json'), JSON.stringify({ secret: v.bSecret, public: v.bPub }))
  writeFileSync(join(dir, 'trusted.json'), JSON.stringify(v.bTrusted))
  return new SocialsVault(dir)
}

test('Socials: Nachricht und Bild der Mod sind lesbar, Antworten auch', { skip: !existsSync(VECTORS) }, () => {
  const b = modVault()
  assert.deepEqual(b.openMessage(v.bId!, v.aId!, v.bId!, v.imageId!, v.box!), { text: v.text, imageKey: v.imageKey })
  assert.equal(openSealed(Buffer.from(v.imageKey!, 'base64'), IMAGE_AAD, Buffer.from(v.imageData!, 'base64')).toString(), v.imagePlain)
  assert.equal(b.safetyCode(v.bId!, v.aId!, v.aPub!), v.safety)
  const box = b.sealMessage(v.bId!, v.aId!, v.aPub!, 'Hallo zurück')
  assert.equal(b.openMessage(v.bId!, v.bId!, v.aId!, '', box)?.text, 'Hallo zurück')
  assert.equal(b.openMessage(v.bId!, v.bId!, 'jemand-anderes', '', box), null)
})

test('Socials: neuer Schlüssel, Austausch, geänderter Schlüssel', () => {
  const [dirA, dirB] = [folder(), folder()]
  for (const dir of [dirA, dirB]) SocialsVault.create(dir)
  assert.throws(() => SocialsVault.create(dirA), /EEXIST/)
  const a = new SocialsVault(dirA)
  const b = new SocialsVault(dirB)
  const box = a.sealMessage('a', 'b', b.publicKey, 'Test')
  assert.equal(b.openMessage('b', 'a', 'b', '', box), null, 'unbekannter Absender')
  b.observe('a', a.publicKey)
  assert.equal(b.openMessage('b', 'a', 'b', '', box)?.text, 'Test')
  b.observe('a', b.publicKey)
  assert.equal(b.isCurrent('a', b.publicKey), false, 'zweiter Schlüssel braucht eine Bestätigung')
  b.trust('a', b.publicKey)
  assert.equal(new SocialsVault(dirB).isCurrent('a', b.publicKey), true)
  assert.throws(() => openSealed(Buffer.alloc(32), 'x', seal(Buffer.alloc(32), 'y', Buffer.from('z'))))
})
