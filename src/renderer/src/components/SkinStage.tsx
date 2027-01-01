import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { AMBIENT, type Emote } from '../skin/poses.ts'
import { SkinRenderer } from '../skin/renderer.ts'

interface Props {
  skin: string
  slim: boolean
  cape: string | null
  /** Bei jeder Änderung von at beginnt die Bewegung neu. */
  emote?: { name: Emote; at: number }
  zoom?: number
  /** Ohne Ziehen: ein Klick löst onClick aus. */
  onClick?: () => void
  /** Regt sich von selbst und winkt, wenn die Maus kommt. */
  lively?: boolean
  label: string
  className?: string
}

/** Farbe des Designs für das Licht von hinten */
function accent(): [number, number, number] {
  const hex = /^#([0-9a-f]{6})$/i.exec(getComputedStyle(document.documentElement).getPropertyValue('--color-accent-bright').trim())?.[1]
  return hex ? [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number] : [0.35, 0.5, 0.9]
}

/** Die Spielfigur: atmet, schaut zur Maus und lässt sich drehen. */
export function SkinStage({ skin, slim, cape, emote, zoom = 1, onClick, lively = false, label, className = '' }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const renderer = useRef<SkinRenderer | null>(null)
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const size = useRef(zoom)
  const [failed, setFailed] = useState(false)
  size.current = zoom

  useEffect(() => {
    const element = canvas.current!
    let stage: SkinRenderer
    try {
      stage = renderer.current = new SkinRenderer(element)
    } catch {
      // Ohne Grafiktreiber bleibt die Garderobe trotzdem benutzbar.
      return setFailed(true)
    }
    const fit = (): void => {
      const ratio = Math.min(2, devicePixelRatio)
      element.width = Math.round(element.clientWidth * ratio)
      element.height = Math.round(element.clientHeight * ratio)
    }
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    fit()
    const follow = (e: globalThis.PointerEvent): void => {
      const box = element.getBoundingClientRect()
      stage.look = {
        x: Math.max(-1, Math.min(1, (e.clientX - box.left - box.width / 2) / 420)),
        y: Math.max(-1, Math.min(1, (e.clientY - box.top - box.height * 0.25) / 380))
      }
    }
    window.addEventListener('pointermove', follow)
    let last = performance.now()
    let colored = -Infinity
    let stir = last + 7000
    let handle = requestAnimationFrame(function step(now) {
      // Nach einer Pause nicht springen.
      if (element.width && !document.hidden) stage.frame(Math.min(0.05, (now - last) / 1000), size.current)
      last = now
      if (now - colored > 1000) {
        colored = now
        stage.glow = accent()
      }
      if (lively && now > stir) {
        stir = now + 7000 + Math.random() * 8000
        if (stage.emote === 'idle' && !drag.current && !document.hidden) stage.play(AMBIENT[Math.floor(Math.random() * AMBIENT.length)]!)
      }
      handle = requestAnimationFrame(step)
    })
    return () => {
      cancelAnimationFrame(handle)
      observer.disconnect()
      window.removeEventListener('pointermove', follow)
      stage.dispose()
      renderer.current = null
    }
  }, [lively])

  useEffect(() => void renderer.current?.show(skin, slim, cape).catch(() => {}), [skin, slim, cape])
  useEffect(() => {
    if (emote) renderer.current?.play(emote.name)
  }, [emote])

  const down = (e: PointerEvent): void => {
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, moved: false }
  }
  const moveTo = (e: PointerEvent): void => {
    const start = drag.current
    const stage = renderer.current
    if (!start || !stage) return
    const dx = e.clientX - start.x
    const dy = e.clientY - start.y
    if (!start.moved && Math.hypot(dx, dy) < 4) return
    drag.current = { x: e.clientX, y: e.clientY, moved: true }
    stage.yaw += dx * 0.011
    stage.pitch = Math.max(-0.5, Math.min(0.6, stage.pitch + dy * 0.006))
    stage.spin = dx * 0.35
  }
  const up = (): void => {
    if (drag.current && !drag.current.moved) onClick?.()
    drag.current = null
  }

  if (failed) return <div className={className} />
  return (
    <canvas
      ref={canvas}
      role={onClick ? 'button' : 'img'}
      tabIndex={onClick ? 0 : undefined}
      aria-label={label}
      title={onClick ? label : undefined}
      onPointerEnter={() => { if (lively && renderer.current?.emote === 'idle') renderer.current.play('wave') }}
      onPointerDown={down}
      onPointerMove={moveTo}
      onPointerUp={up}
      onPointerCancel={() => (drag.current = null)}
      onKeyDown={(e) => { if (onClick && (e.key === 'Enter' || e.key === ' ')) onClick() }}
      className={`cursor-grab touch-none active:cursor-grabbing ${className}`}
    />
  )
}
