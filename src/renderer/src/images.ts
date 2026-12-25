import autumn from './assets/art/autumn.webp'
import bamboo from './assets/art/bamboo.webp'
import bridge from './assets/art/bridge.webp'
import camp from './assets/art/camp.webp'
import campfire from './assets/art/campfire.webp'
import city from './assets/art/city.webp'
import coral from './assets/art/coral.webp'
import dropper from './assets/art/dropper.webp'

export const PRESETS: Record<string, string> = { campfire, bridge, city, camp, coral, bamboo, autumn, dropper }

/** Übersetzt die gespeicherte Bildangabe in eine ladbare URL. */
export function imageUrl(image: string | undefined): string {
  const [kind, name = ''] = (image ?? '').split(':')
  if (kind === 'file') return `navira-img://images/${encodeURIComponent(name)}`
  return PRESETS[name] ?? campfire
}
