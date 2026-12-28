import { en } from './en.ts'

export type Language = 'de' | 'en'

let language: Language = 'de'

export const setLanguage = (next: Language): void => void (language = next)
export const getLanguage = (): Language => language

/** Für Datums- und Zahlenformate */
export const locale = (): string => (language === 'de' ? 'de-DE' : 'en-GB')

/** Der deutsche Text ist der Schlüssel, {0}, {1} … werden durch die weiteren Angaben ersetzt. Übersetzungen stehen in en.ts. */
export function t(text: string, ...args: unknown[]): string {
  const template = language === 'de' ? text : (en[text] ?? text)
  return template.replace(/\{(\d)\}/g, (_, i: string) => String(args[Number(i)] ?? ''))
}
