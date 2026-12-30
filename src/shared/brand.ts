export const APP_NAME = 'Navira Launcher'

/**
 * Designs für Launcher und Mods: Fläche, Fläche unter der Maus, Schrift auf dunklem Grund.
 * Dieselben Namen und Farben stehen in NaviraMENUS (Theme) und NaviraSOCIALS (Ui.THEMES).
 */
export const THEMES = {
  winter: ['#2f6fed', '#3d7dfa', '#5b93ff'],
  autumn: ['#d9502e', '#e8623f', '#ff9064'],
  bamboo: ['#2f9246', '#3ba554', '#6bd583'],
  coral: ['#8a4fe0', '#9a62ee', '#be94ff'],
  city: ['#128a9c', '#1a9eb2', '#4fd6e8']
} as const satisfies Record<string, readonly [string, string, string]>
export type Theme = keyof typeof THEMES

/**
 * Logo-Konzept: ein „N“ aus zwei Säulen auf verschiedener Höhe (das N von Navira),
 * verbunden durch eine helle Stufe. Einzige Quelle für Oberfläche, Ladescreen und App-Icon.
 */
export const LOGO_VIEWBOX = '0 0 32 32'
export const LOGO_SHAPES = [
  { d: 'M6 8h3a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z', fill: '#5b93ff' },
  { d: 'M23 4h3a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', fill: '#2f6fed' },
  { d: 'M11 10l10 5v7L11 17z', fill: '#d5e3ff' }
] as const

export const logoSvg = (extra = ''): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${LOGO_VIEWBOX}">${extra}${LOGO_SHAPES.map((s) => `<path d="${s.d}" fill="${s.fill}"/>`).join('')}</svg>`
