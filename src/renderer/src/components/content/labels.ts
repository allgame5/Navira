import type { ContentType, SortOrder, VersionType } from '../../../../shared/types.ts'

export const TYPE_LABELS: Record<ContentType, string> = {
  mod: 'Mods', modpack: 'Modpacks', resourcepack: 'Resource Packs', shader: 'Shader', datapack: 'Datapacks'
}

export const SORT_LABELS: Record<SortOrder, string> = {
  relevance: 'Beste Treffer', downloads: 'Meiste Downloads', follows: 'Beliebteste', updated: 'Zuletzt aktualisiert', newest: 'Neueste'
}

export const VERSION_LABELS: Record<VersionType, string> = { release: 'Stabil', beta: 'Beta', alpha: 'Alpha' }

/** Kategorien von Modrinth mit ihrem Namen in der Oberfläche */
export const CATEGORY_LABELS: Record<string, string> = {
  adventure: 'Abenteuer', cursed: 'Verrückt', decoration: 'Dekoration', economy: 'Wirtschaft', equipment: 'Ausrüstung', food: 'Essen',
  'game-mechanics': 'Spielmechanik', library: 'Bibliothek', magic: 'Magie', management: 'Verwaltung', minigame: 'Minispiele', mobs: 'Mobs',
  optimization: 'Leistung', social: 'Soziales', storage: 'Lager', technology: 'Technik', transportation: 'Transport', utility: 'Nützliches', worldgen: 'Weltgenerierung',
  challenging: 'Schwierig', combat: 'Kampf', 'kitchen-sink': 'Von allem etwas', lightweight: 'Schlank', multiplayer: 'Mehrspieler', quests: 'Quests',
  cartoon: 'Comic', fantasy: 'Fantasy', realistic: 'Realistisch', 'semi-realistic': 'Halb realistisch', 'vanilla-like': 'Wie Vanilla',
  atmosphere: 'Atmosphäre', bloom: 'Bloom', 'colored-lighting': 'Farbiges Licht', foliage: 'Pflanzen', 'path-tracing': 'Path Tracing', pbr: 'PBR', reflections: 'Spiegelungen', shadows: 'Schatten',
  potato: 'Sehr sparsam', low: 'Sparsam', medium: 'Mittel', high: 'Anspruchsvoll', screenshot: 'Für Screenshots',
  modded: 'Für Mods', simplistic: 'Schlicht', themed: 'Mit Thema', tweaks: 'Kleine Änderungen',
  audio: 'Ton', blocks: 'Blöcke', entities: 'Kreaturen', environment: 'Umgebung', fonts: 'Schriften', gui: 'Menüs', items: 'Gegenstände', locale: 'Sprache', models: 'Modelle'
}

export interface FilterGroup {
  title: string
  values: string[]
}

const MOD_CATEGORIES = [
  'optimization', 'utility', 'adventure', 'decoration', 'economy', 'equipment', 'food', 'game-mechanics', 'library', 'magic', 'management', 'minigame',
  'mobs', 'social', 'storage', 'technology', 'transportation', 'worldgen', 'cursed'
]

export const FILTERS: Record<ContentType, FilterGroup[]> = {
  mod: [{ title: 'Kategorie', values: MOD_CATEGORIES }],
  datapack: [{ title: 'Kategorie', values: MOD_CATEGORIES }],
  modpack: [{ title: 'Kategorie', values: ['optimization', 'lightweight', 'adventure', 'challenging', 'combat', 'kitchen-sink', 'magic', 'multiplayer', 'quests', 'technology'] }],
  shader: [
    { title: 'Leistung', values: ['potato', 'low', 'medium', 'high', 'screenshot'] },
    { title: 'Stil', values: ['vanilla-like', 'semi-realistic', 'realistic', 'fantasy', 'cartoon', 'cursed'] },
    { title: 'Effekte', values: ['atmosphere', 'bloom', 'colored-lighting', 'foliage', 'path-tracing', 'pbr', 'reflections', 'shadows'] }
  ],
  resourcepack: [
    { title: 'Kategorie', values: ['vanilla-like', 'realistic', 'simplistic', 'themed', 'tweaks', 'utility', 'combat', 'decoration', 'modded', 'cursed'] },
    { title: 'Ändert', values: ['blocks', 'items', 'entities', 'environment', 'equipment', 'gui', 'fonts', 'audio', 'models', 'locale'] },
    { title: 'Auflösung', values: ['8x-', '16x', '32x', '48x', '64x', '128x', '256x', '512x+'] }
  ]
}

/** Zum Vergleich: Abgeschaltete Dateien enden zusätzlich auf .disabled */
export const plain = (file: string): string => file.replace(/\.disabled$/, '')
