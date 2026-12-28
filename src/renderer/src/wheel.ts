import { useRef, type WheelEvent } from 'react'

const DISTANCE = 80
const PAUSE_MS = 250

/**
 * Wechselt mit dem Mausrad zwischen Startseite und Instanzen. Zählt nur, wenn die Bewegung schon am Rand der Liste
 * beginnt, damit schnelles Scrollen zum Anfang nicht gleich die Seite wechselt.
 */
export function usePageWheel(direction: 'up' | 'down', go: () => void): (e: WheelEvent) => void {
  const wheel = useRef({ last: 0, sum: 0, armed: false })
  return (e) => {
    const w = wheel.current
    if (e.timeStamp - w.last > PAUSE_MS) {
      const list = (e.target as HTMLElement).closest('[data-scroll]')
      w.sum = 0
      w.armed = !list || (direction === 'up' ? list.scrollTop <= 0 : list.scrollTop + list.clientHeight >= list.scrollHeight - 1)
    }
    w.last = e.timeStamp
    const delta = direction === 'down' ? e.deltaY : -e.deltaY
    if (!w.armed || delta <= 0 || Math.abs(e.deltaX) > delta) return
    w.sum += delta
    if (w.sum < DISTANCE) return
    w.armed = false
    go()
  }
}
