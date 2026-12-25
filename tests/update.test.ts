import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { migrateData } from '../src/main/core/migrate.ts'
import { describeUpdateError, plainNotes } from '../src/main/core/update-info.ts'

test('Changelog: HTML von GitHub und Markdown werden zu schlichtem Text', () => {
  assert.equal(plainNotes('<h2>Neu</h2>\n<ul>\n<li>Login &amp; Splash</li>\n<li>Fixes</li>\n</ul>'), 'Neu\n• Login & Splash\n• Fixes')
  assert.equal(plainNotes('## Neu\n- **Login**\n* Fixes'), 'Neu\n• Login\n• Fixes')
  assert.equal(plainNotes([{ version: '2', note: 'a' }, { version: '1', note: null }]), 'a')
  assert.equal(plainNotes(null), '')
})

test('Update-Fehler: kein Release ist kein Fehler, offline und beschädigte Datei schon', () => {
  const of = (code: string, message = '') => describeUpdateError(Object.assign(new Error(message), { code }))
  assert.equal(of('ERR_UPDATER_NO_PUBLISHED_VERSIONS').noRelease, true)
  assert.equal(of('ERR_UPDATER_CHANNEL_FILE_NOT_FOUND').noRelease, true)
  assert.equal(describeUpdateError(new Error('No published versions on GitHub')).noRelease, true)
  assert.equal(of('HTTP_ERROR_404', '404 "method: GET').noRelease, true)
  assert.match(of('', 'net::ERR_INTERNET_DISCONNECTED').message, /Keine Verbindung/)
  assert.match(of('ERR_CHECKSUM_MISMATCH', 'sha512 checksum mismatch').message, /beschädigt/)
})

test('Datenumzug: verschiebt alles, passt Pfade an und überschreibt nie neue Daten', () => {
  const base = mkdtempSync(join(tmpdir(), 'navira-'))
  const [oldDir, newDir] = [join(base, 'Basalt Launcher'), join(base, 'Navira Launcher')]
  assert.equal(migrateData(oldDir, newDir), false)
  mkdirSync(join(oldDir, 'config'), { recursive: true })
  mkdirSync(join(oldDir, 'instances', 'x'), { recursive: true })
  writeFileSync(join(oldDir, 'Local State'), 'key')
  writeFileSync(join(oldDir, 'config', 'settings.json'), JSON.stringify({ javaPath: join(oldDir, 'minecraft', 'java.exe') }))
  assert.equal(migrateData(oldDir, newDir), true)
  assert.equal(JSON.parse(readFileSync(join(newDir, 'config', 'settings.json'), 'utf8')).javaPath, join(newDir, 'minecraft', 'java.exe'))
  assert.ok(existsSync(join(newDir, 'instances', 'x')) && existsSync(join(newDir, 'Local State')))
  mkdirSync(join(oldDir, 'config'), { recursive: true })
  assert.equal(migrateData(oldDir, newDir), false)
})
