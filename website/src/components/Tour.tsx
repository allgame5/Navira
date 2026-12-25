import { AnimatePresence, motion, useReducedMotion, useScroll, useTransform } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { Reveal } from './Reveal.tsx'

const VIEWS = [
  { id: 'home', name: 'Home', text: 'Jedes Profil hat eigene Version, Mods, Bild und eigenen Arbeitsspeicher.', alt: 'Startseite des Launchers mit dem Profil 26.2 Fabric und dem Launch-Button' },
  { id: 'versions', name: 'Versions', text: 'Alle Releases, Snapshots und alten Versionen, direkt von Mojang.', alt: 'Liste der Minecraft-Versionen mit Knöpfen zum Installieren' },
  { id: 'browse', name: 'Browse', text: 'Fabric-Mods von Modrinth, samt allem, was sie zusätzlich brauchen.', alt: 'Mod-Suche mit Fabric API, Sodium und weiteren Mods' },
  { id: 'stats', name: 'Stats', text: 'Spielzeit, Live-Konsole und Absturzberichte an einem Ort.', alt: 'Statistik mit Spielzeit pro Tag und letzten Sitzungen' }
]
const SIZES = '(max-width: 1240px) 94vw, 1160px'
const srcSet = (id: string): string => `/assets/app-${id}-1000.webp 1000w, /assets/app-${id}.webp 2000w`

export function Tour() {
  const ref = useRef<HTMLDivElement>(null)
  const [[index, direction], setView] = useState([0, 1])
  const [touched, setTouched] = useState(false)
  const still = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'center center'] })
  const rotateX = useTransform(scrollYProgress, [0, 1], [24, 0])
  const scale = useTransform(scrollYProgress, [0, 1], [0.86, 1])
  const view = VIEWS[index]!

  useEffect(() => {
    // Die übrigen Screenshots laden, sobald der Rundgang näher kommt.
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry!.isIntersecting) return
      observer.disconnect()
      VIEWS.slice(1).forEach((v) => {
        const img = new Image()
        img.sizes = SIZES
        img.srcset = srcSet(v.id)
      })
    }, { rootMargin: '400px' })
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])

  const show = (next: number): void => {
    setTouched(true)
    if (next !== index) setView([next, next > index ? 1 : -1])
  }

  return (
    <section className="wrap tour" id="launcher">
      <Reveal><h2>Vier Tabs, mehr braucht es nicht</h2></Reveal>
      <div className="stage" ref={ref}>
        <motion.div className="window" style={still ? undefined : { rotateX, scale }}>
          <AnimatePresence initial={false} custom={direction}>
            <motion.img
              key={view.id}
              src={`/assets/app-${view.id}.webp`}
              srcSet={srcSet(view.id)}
              sizes={SIZES}
              width={2000}
              height={1258}
              alt={view.alt}
              custom={direction}
              variants={{
                enter: (d: number) => ({ opacity: 0, x: `${d * 7}%` }),
                center: { opacity: 1, x: 0 },
                leave: (d: number) => ({ opacity: 0, x: `${d * -7}%` })
              }}
              initial="enter"
              animate="center"
              exit="leave"
              transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }}
            />
          </AnimatePresence>
          {/* Liegt genau über den Tabs im Screenshot. Für Tastatur und Screenreader gibt es die Liste darunter. */}
          <div className="hotspots" aria-hidden="true">
            {VIEWS.map((v, i) => <i key={v.id} className={!touched && i === 2 ? 'hint' : undefined} onClick={() => show(i)} />)}
          </div>
        </motion.div>
      </div>
      <div className="views">
        {VIEWS.map((v, i) => (
          <button key={v.id} type="button" aria-pressed={i === index} onClick={() => show(i)}>
            {i === index && <motion.i className="pill" layoutId="view" transition={{ type: 'spring', stiffness: 380, damping: 34 }} />}
            <strong>{v.name}</strong>
            <span>{v.text}</span>
          </button>
        ))}
      </div>
      <p className="caption">Screenshots mit Beispieldaten.</p>
    </section>
  )
}
