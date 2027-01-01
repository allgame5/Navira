import { useStore } from './store.ts'

/** Dieselben Klänge wie in NaviraMENUS. Mehrere Varianten eines Klangs wechseln sich zufällig ab. */
const FILES = import.meta.glob<string>('./assets/sounds/*.ogg', { eager: true, query: '?url&no-inline', import: 'default' })

const VOLUME = { click: 0.3, hover: 0.07, select: 0.3, on: 0.3, off: 0.3, back: 0.3, page: 0.16, apply: 0.4, launch: 0.4 }
export type Sound = keyof typeof VOLUME

const variants = (name: Sound): string[] =>
  Object.entries(FILES).filter(([path]) => new RegExp(`/${name}\\d?\\.ogg$`).test(path)).map(([, url]) => url)
const players = new Map<string, HTMLAudioElement>()
let last = { sound: '', at: 0 }

export function play(sound: Sound): void {
  if (!useStore.getState().settings?.uiSounds || document.hidden) return
  const now = performance.now()
  // Eigene Klänge eines Knopfs gehen vor, der allgemeine Klick danach bleibt still.
  if (now - last.at < (sound === 'hover' ? 45 : sound === 'click' ? 90 : 0)) return
  last = { sound, at: now }
  const urls = variants(sound)
  const url = urls[Math.floor(Math.random() * urls.length)]
  if (!url) return
  let player = players.get(url)
  if (!player) players.set(url, (player = new Audio(url)))
  player.volume = VOLUME[sound]
  player.playbackRate = sound === 'hover' || sound === 'click' ? 0.97 + Math.random() * 0.06 : 1
  player.currentTime = 0
  void player.play().catch(() => {})
}

const PRESSABLE = 'button, a[href], [role=switch], select, label:has([role=switch])'

/** Ein Lauscher für die ganze Oberfläche: So klingt jeder Knopf, ohne dass er etwas davon wissen muss. */
export function initSounds(): void {
  document.addEventListener('pointerover', (e) => {
    const target = (e.target as Element).closest?.(PRESSABLE)
    if (target && !target.contains(e.relatedTarget as Node | null) && !target.matches(':disabled')) play('hover')
  })
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    const target = (e.target as Element).closest?.(PRESSABLE)
    if (!target || target.matches(':disabled')) return
    const toggle = target.matches('[role=switch]') ? target : target.querySelector('[role=switch]')
    if (toggle) return play((toggle as HTMLInputElement).checked ? 'off' : 'on')
    play((target.getAttribute('data-sound') as Sound | null) ?? (target.hasAttribute('aria-pressed') ? 'select' : 'click'))
  }, true)
}
