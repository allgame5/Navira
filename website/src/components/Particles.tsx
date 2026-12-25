import { useEffect, useRef } from 'react'

export type Weather = 'dust' | 'breeze' | 'soul'

const LOOK: Record<Weather, { color: string; vx: number; vy: number; count: number }> = {
  dust: { color: '255 214 170', vx: 6, vy: -14, count: 34 },
  breeze: { color: '222 240 255', vx: 26, vy: -4, count: 26 },
  soul: { color: '96 226 236', vx: 4, vy: -12, count: 40 }
}

/** Kleine eckige Partikel passend zur Szene. Pausiert, wenn der Bereich nicht zu sehen ist. */
export function Particles({ weather }: { weather: Weather }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const { color, vx, vy, count } = LOOK[weather]
    const dots = Array.from({ length: count }, () => ({
      x: Math.random(), y: Math.random(), size: 2 + Math.random() * 4, speed: 0.5 + Math.random(), phase: Math.random() * 6.3
    }))
    const wrap = (v: number): number => ((v % 1) + 1) % 1
    let frame = 0
    let last = 0
    const step = (now: number): void => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h]
      ctx.clearRect(0, 0, w, h)
      for (const d of dots) {
        d.x = wrap(d.x + ((vx + Math.sin(now / 1400 + d.phase) * 12) * d.speed * dt) / w)
        d.y = wrap(d.y + (vy * d.speed * dt) / h)
        ctx.fillStyle = `rgb(${color} / ${0.35 + 0.3 * Math.sin(now / 900 + d.phase)})`
        ctx.fillRect(d.x * w, d.y * h, d.size, d.size)
      }
      frame = requestAnimationFrame(step)
    }
    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame)
      if (!entry!.isIntersecting) return
      last = performance.now()
      frame = requestAnimationFrame(step)
    })
    observer.observe(canvas)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [weather])

  return <canvas ref={ref} />
}
