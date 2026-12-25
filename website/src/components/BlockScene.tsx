import { useEffect, useRef } from 'react'

const DURATION = 1100
const cache = new Map<string, Promise<HTMLImageElement>>()

export function loadImage(src: string): Promise<HTMLImageElement> {
  let image = cache.get(src)
  if (!image) {
    const el = new Image()
    el.src = src
    cache.set(src, (image = el.decode().then(() => el)))
  }
  return image
}

/** Bildausschnitt, der die Fläche wie "object-fit: cover" füllt. */
function cover(img: HTMLImageElement, w: number, h: number) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight)
  return { scale, x: (img.naturalWidth - w / scale) / 2, y: (img.naturalHeight - h / scale) / 2 }
}

/** Zeigt ein Bild und baut beim Wechsel das nächste Block für Block auf. */
export function BlockScene({ src }: { src: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const painted = useRef(false)

  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    let frame = 0
    let cancelled = false
    let image: HTMLImageElement | null = null

    const drawFull = (): void => {
      if (!image) return
      const { width: w, height: h } = canvas
      const c = cover(image, w, h)
      ctx.drawImage(image, c.x, c.y, w / c.scale, h / c.scale, 0, 0, w, h)
    }

    function transition(img: HTMLImageElement): void {
      const { width: w, height: h } = canvas
      const before = document.createElement('canvas')
      before.width = w
      before.height = h
      before.getContext('2d')!.drawImage(canvas, 0, 0)
      const c = cover(img, w, h)
      const size = Math.ceil(Math.max(w / 26, 34))
      const reach = Math.hypot(w, h)
      const blocks: { x: number; y: number; delay: number }[] = []
      for (let y = 0; y < h; y += size) {
        // Die Welle läuft von unten links los, wo die Profilkarten liegen.
        for (let x = 0; x < w; x += size) blocks.push({ x, y, delay: (Math.hypot(x, h - y) / reach) * 0.6 + Math.random() * 0.12 })
      }
      const begin = performance.now()
      const step = (now: number): void => {
        const t = (now - begin) / DURATION
        if (t >= 1) return drawFull()
        ctx.drawImage(before, 0, 0)
        for (const b of blocks) {
          const p = Math.min(1, Math.max(0, (t - b.delay) / 0.28))
          if (p === 0) continue
          const s = size * (1 - (1 - p) ** 3)
          const x = b.x + (size - s) / 2
          const y = b.y + (size - s) / 2
          ctx.drawImage(img, c.x + x / c.scale, c.y + y / c.scale, s / c.scale, s / c.scale, x, y, s, s)
        }
        frame = requestAnimationFrame(step)
      }
      frame = requestAnimationFrame(step)
    }

    const fit = (): void => {
      const dpr = Math.min(devicePixelRatio, 1.5)
      const w = Math.round(canvas.clientWidth * dpr)
      const h = Math.round(canvas.clientHeight * dpr)
      if (!w || !h || (canvas.width === w && canvas.height === h)) return
      cancelAnimationFrame(frame)
      canvas.width = w
      canvas.height = h
      drawFull()
    }
    const observer = new ResizeObserver(fit)
    fit()
    observer.observe(canvas)

    loadImage(src).then((img) => {
      if (cancelled) return
      image = img
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches
      if (painted.current && !still) transition(img)
      else drawFull()
      painted.current = true
    }).catch(() => {})

    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [src])

  return <canvas ref={ref} />
}
