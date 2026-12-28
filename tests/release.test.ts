import assert from 'node:assert/strict'
import { test } from 'node:test'
// @ts-expect-error Skript ohne Typen
import { nextVersion, releaseNotes } from '../scripts/next-version.mjs'

test('Release: nächste Versionsnummer', () => {
  assert.equal(nextVersion('1.4.0', ['v1.2.0', 'v1.3.0']), '1.4.0')
  assert.equal(nextVersion('1.4.0', ['v1.4.0', 'v1.3.0']), '1.4.1')
  assert.equal(nextVersion('1.4.0', ['v1.4.9', 'v1.4.10', 'v1.4.2']), '1.4.11')
  assert.equal(nextVersion('2.0.0', ['v1.4.10', 'test']), '2.0.0')
  assert.equal(nextVersion('1.0.0', []), '1.0.0')
})

test('Release: neuer Changelog oder Commit-Nachrichten', () => {
  assert.equal(releaseNotes('- Neu\n', '- Alt\n', ['x']), '- Neu')
  assert.equal(releaseNotes('- Alt\n', '- Alt', ['Fehler behoben', 'Merge branch x', 'Fehler behoben', '']), '- Fehler behoben')
  assert.equal(releaseNotes('- Alt', '- Alt', []), '- Kleine Verbesserungen')
})
