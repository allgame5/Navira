import { motion, useInView, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from 'motion/react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { REPO_URL } from '../download.ts'
import { BlockScene, loadImage } from './BlockScene.tsx'
import { DownloadButton } from './DownloadButton.tsx'
import { Particles, type Weather } from './Particles.tsx'

const SCENES: { name: string; src: string; weather: Weather }[] = [
  { name: '26.2 Fabric', src: '/assets/campfire.webp', weather: 'dust' },
  { name: '26.1.2 Fabric', src: '/assets/bridge.webp', weather: 'breeze' },
  { name: '1.21.11 Fabric', src: '/assets/city.webp', weather: 'soul' }
]
const HEADLINE = [['Ein', 'Klick', 'bis'], ['in', 'deine', 'Welt.']]
const SCENE_SECONDS = 8
const EASE = [0.2, 0.8, 0.2, 1] as const

export function Hero() {
  const ref = useRef<HTMLElement>(null)
  const [index, setIndex] = useState(0)
  // Die Szenen wechseln von selbst, bis jemand eine Karte wählt.
  const [auto, setAuto] = useState(true)
  const still = useReducedMotion()
  const visible = useInView(ref, { amount: 0.5 })
  const playing = auto && visible && !still
  const scene = SCENES[index]!

  const { scrollY } = useScroll()
  const drop = useTransform(scrollY, [0, 900], [0, 190])
  const lift = useTransform(scrollY, [0, 900], [0, -90])
  const fade = useTransform(scrollY, [80, 620], [1, 0])
  const mouseX = useMotionValue(0)
  const mouseY = useMotionValue(0)
  const x = useSpring(mouseX, { stiffness: 50, damping: 18 })
  const y = useSpring(mouseY, { stiffness: 50, damping: 18 })

  useEffect(() => SCENES.forEach((s) => void loadImage(s.src).catch(() => {})), [])

  const follow = (e: PointerEvent): void => {
    if (still || e.pointerType !== 'mouse') return
    mouseX.set((e.clientX / innerWidth - 0.5) * -28)
    mouseY.set((e.clientY / innerHeight - 0.5) * -18)
  }

  return (
    <section className="hero" id="start" ref={ref} onPointerMove={follow}>
      <motion.div className="scenes" style={{ y: still ? 0 : drop }} aria-hidden="true">
        <motion.div className="layer" style={{ x, y }}><BlockScene src={scene.src} /></motion.div>
        <div className="layer"><Particles weather={scene.weather} /></div>
      </motion.div>

      <motion.div className="wrap hero-text" style={still ? undefined : { y: lift, opacity: fade }}>
        <h1 aria-label="Ein Klick bis in deine Welt.">
          {HEADLINE.map((line, l) => (
            <span className="line" key={l} aria-hidden="true">
              {line.map((word, w) => (
                <motion.span key={word} initial={{ y: '110%' }} animate={{ y: 0 }} transition={{ duration: 0.9, delay: 0.15 + (l * 3 + w) * 0.07, ease: EASE }}>{word}</motion.span>
              ))}
            </span>
          ))}
        </h1>
        <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.65, ease: EASE }}>
          <p className="lead">Navira lädt die richtige Minecraft-Version, das passende Java und Fabric. Du drückst nur noch auf Launch.</p>
          <div className="actions">
            <DownloadButton />
            <a className="button glass" href={REPO_URL}>Quellcode ansehen</a>
          </div>
          <p className="note">Windows, 64 Bit. Du brauchst ein Microsoft-Konto mit Minecraft: Java Edition.</p>
        </motion.div>
      </motion.div>

      <div className="wrap cards" role="group" aria-label="Hintergrund wählen">
        {SCENES.map((s, i) => (
          <motion.button
            key={s.name}
            type="button"
            aria-pressed={i === index}
            onClick={() => { setAuto(false); setIndex(i) }}
            initial={{ opacity: 0, y: 60 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.85 + i * 0.1, ease: EASE }}
          >
            <img src={s.src} alt="" />
            <span>{s.name}</span>
            {i === index && playing && (
              <motion.i
                className="timer"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: SCENE_SECONDS, ease: 'linear' }}
                onAnimationComplete={() => setIndex((n) => (n + 1) % SCENES.length)}
              />
            )}
          </motion.button>
        ))}
      </div>
    </section>
  )
}
