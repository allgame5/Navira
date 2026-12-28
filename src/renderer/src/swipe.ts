import { useEffect, type RefObject } from 'react'

const OPEN_WHEEL = 120
const COOLDOWN_MS = 600
/** So weit muss sich der Finger bewegen, bevor die Richtung feststeht. */
const DECIDE_PX = 12
const FLICK = 0.5

/** Kann das Element unter dem Zeiger selbst noch in diese Richtung scrollen? Dann gehört die Geste ihm. */
function scrollsItself(target: EventTarget | null, direction: 1 | -1): boolean {
  for (let el = target as HTMLElement | null; el && el !== document.body; el = el.parentElement) {
    if (el.scrollWidth <= el.clientWidth + 1 || !/auto|scroll/.test(getComputedStyle(el).overflowX)) continue
    if (direction > 0 ? el.scrollLeft > 0 : el.scrollLeft < el.scrollWidth - el.clientWidth - 1) return true
  }
  return false
}

function blocked(e: PointerEvent): boolean {
  const el = e.target as HTMLElement
  if (document.querySelector('dialog[open]') || el.closest('input, textarea, select, .drag')) return true
  // Mit der Maus soll sich Text weiterhin markieren lassen.
  return e.pointerType === 'mouse' && getComputedStyle(el).userSelect === 'text'
}

/**
 * Wischen nach rechts öffnet das Panel, nach links schließt es: mit zwei Fingern auf dem Touchpad,
 * mit dem Finger auf dem Touchscreen oder mit gedrückter Maus. Das Panel folgt dabei dem Zeiger.
 */
export function useSwipePanel(ref: RefObject<HTMLElement | null>, enabled: boolean, open: boolean, change: (open: boolean) => void): void {
  useEffect(() => {
    if (!enabled) return
    let sum = 0
    let lastWheel = 0
    let pausedUntil = 0
    const wheel = (e: WheelEvent): void => {
      if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 2 || document.querySelector('dialog[open]')) return
      const direction = e.deltaX < 0 ? 1 : -1
      const now = performance.now()
      if (now - lastWheel > 250 || Math.sign(sum) !== direction) sum = 0
      lastWheel = now
      if (now < pausedUntil || open === direction > 0 || scrollsItself(e.target, direction)) return
      sum -= e.deltaX
      if (Math.abs(sum) < OPEN_WHEEL) return
      sum = 0
      pausedUntil = now + COOLDOWN_MS
      change(direction > 0)
    }

    let start: { x: number; y: number; id: number; time: number; dragging: boolean } | null = null
    const reset = (): void => {
      start = null
      if (ref.current) ref.current.style.translate = ref.current.style.transition = ''
    }
    const down = (e: PointerEvent): void => {
      if (e.button === 0 && e.isPrimary && !blocked(e)) start = { x: e.clientX, y: e.clientY, id: e.pointerId, time: e.timeStamp, dragging: false }
    }
    const move = (e: PointerEvent): void => {
      if (!start || e.pointerId !== start.id || !ref.current) return
      const dx = e.clientX - start.x
      const dy = Math.abs(e.clientY - start.y)
      if (!start.dragging) {
        if (Math.max(Math.abs(dx), dy) < DECIDE_PX) return
        if (Math.abs(dx) < dy * 1.5 || dx > 0 === open || scrollsItself(e.target, dx > 0 ? 1 : -1)) return reset()
        start.dragging = true
        ref.current.style.transition = 'none'
      }
      const width = ref.current.offsetWidth + 32
      const x = Math.min(0, Math.max(-width, (open ? 0 : -width) + dx))
      ref.current.style.translate = `${x}px 0`
    }
    const up = (e: PointerEvent): void => {
      if (!start || e.pointerId !== start.id) return
      const { x, time, dragging } = start
      const dx = e.clientX - x
      const width = ref.current?.offsetWidth ?? 1
      reset()
      if (!dragging) return
      // Der Knopf, auf dem das Wischen begann, soll nicht zusätzlich auslösen.
      const swallow = (click: MouseEvent): void => { click.stopPropagation(); click.preventDefault() }
      addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => removeEventListener('click', swallow, { capture: true }), 50)
      if (Math.abs(dx) > width / 4 || Math.abs(dx) / Math.max(1, e.timeStamp - time) > FLICK) change(dx > 0)
    }

    addEventListener('wheel', wheel, { passive: true })
    addEventListener('pointerdown', down)
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', reset)
    return () => {
      reset()
      removeEventListener('wheel', wheel)
      removeEventListener('pointerdown', down)
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      removeEventListener('pointercancel', reset)
    }
  }, [ref, enabled, open, change])
}
