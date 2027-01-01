import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { en } from '../src/shared/en.ts'
import * as labels from '../src/renderer/src/components/content/labels.ts'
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

test('Englisch: Kategorien und Sortierungen von Modrinth', () => {
  const { TYPE_LABELS, SORT_LABELS, VERSION_LABELS, CATEGORY_LABELS, FILTERS } = labels
  const groups = Object.values(FILTERS).flat()
  const names = [TYPE_LABELS, SORT_LABELS, VERSION_LABELS, CATEGORY_LABELS].flatMap((x) => Object.values(x))
  assert.deepEqual([...names, ...groups.map((g) => g.title)].filter((k) => !(k in en)), [])
  // Auflösungen wie 16x brauchen keinen Namen.
  assert.deepEqual(groups.flatMap((g) => g.values).filter((c) => !(c in CATEGORY_LABELS) && !/^\d+x/.test(c)), [])
})

test('Sprache umschalten', () => {
  setLanguage('en')
  assert.equal(t('{0} startet nicht', 'X'), "X won't start")
  setLanguage('de')
  assert.equal(t('{0} startet nicht', 'X'), 'X startet nicht')
})
