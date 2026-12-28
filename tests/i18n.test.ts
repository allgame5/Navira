import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { en } from '../src/shared/en.ts'
import { setLanguage, t } from '../src/shared/i18n.ts'

const SRC = join(import.meta.dirname, '../src')

/** Alle Texte, die im Code als t('…') stehen */
export function usedTexts(): string[] {
  const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f))
  const texts = files.flatMap((f) =>
    [...readFileSync(join(SRC, f), 'utf8').matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]!.replace(/\\n/g, '\n').replace(/\\(.)/g, '$1'))
  )
  return [...new Set(texts)]
}

test('Englisch: jeder Text ist übersetzt, mit denselben Platzhaltern', () => {
  const used = usedTexts()
  assert.ok(used.length > 200)
  assert.deepEqual(used.filter((k) => !(k in en)), [])
  const slots = (s: string): string => [...new Set(s.match(/\{\d\}/g) ?? [])].sort().join()
  assert.deepEqual(Object.entries(en).filter(([de, text]) => slots(de) !== slots(text)).map(([de]) => de), [])
})

test('Sprache umschalten', () => {
  setLanguage('en')
  assert.equal(t('{0} startet nicht', 'X'), "X won't start")
  setLanguage('de')
  assert.equal(t('{0} startet nicht', 'X'), 'X startet nicht')
})
