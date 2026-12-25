import coast from './assets/art/coast.webp'
import dawn from './assets/art/dawn.webp'
import ember from './assets/art/ember.webp'
import forest from './assets/art/forest.webp'
import frost from './assets/art/frost.webp'
import mesa from './assets/art/mesa.webp'

export const PRESETS: Record<string, string> = { dawn, coast, frost, forest, ember, mesa }

/** Übersetzt die gespeicherte Bildangabe in eine ladbare URL. */
export function imageUrl(image: string | undefined): string {
  const [kind, name = ''] = (image ?? '').split(':')
  if (kind === 'file') return `navira-img://images/${encodeURIComponent(name)}`
  return PRESETS[name] ?? dawn
}
