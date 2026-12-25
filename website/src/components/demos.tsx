import { AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'

/** Zählt im Takt hoch, solange die Demo zu sehen ist. Bei reduzierter Bewegung bleibt sie auf dem gewünschten Endbild. */
function useTicks(ms: number, rest = 0) {
  const ref = useRef<HTMLDivElement>(null)
  const visible = useInView(ref)
  const still = useReducedMotion()
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!visible || still) return
    const timer = setInterval(() => setTick((t) => t + 1), ms)
    return () => clearInterval(timer)
  }, [visible, still, ms])
  return { ref, tick: still ? rest : tick }
}

const JAVA = [['26.2', 25], ['1.21.11', 21], ['1.18.2', 17], ['1.8.9', 8]] as const

export function JavaDemo() {
  const { ref, tick } = useTicks(1900)
  const [version, java] = JAVA[tick % JAVA.length]!
  return (
    <div ref={ref} className="java">
      <div className="slot">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.b key={version} initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -40, opacity: 0 }}>Minecraft {version}</motion.b>
        </AnimatePresence>
      </div>
      <div className="chips">
        {[8, 17, 21, 25].map((n) => (
          <motion.span key={n} animate={{ scale: n === java ? 1.08 : 1, backgroundColor: n === java ? '#2f6fed' : '#232a3a', color: n === java ? '#ffffff' : '#a3aec4' }}>Java {n}</motion.span>
        ))}
      </div>
    </div>
  )
}

const BROKEN = 17

export function FilesDemo() {
  const { ref, tick } = useTicks(110, 40)
  const at = tick % 58
  return (
    <div ref={ref} className="files">
      {Array.from({ length: 32 }, (_, i) => {
        const repaired = at > 40
        const state = i >= at ? 'wait' : i === BROKEN && !repaired ? 'bad' : 'ok'
        return <motion.i key={i} className={state} animate={{ scale: state === 'wait' ? 0.82 : 1 }} transition={{ type: 'spring', stiffness: 500, damping: 18 }} />
      })}
    </div>
  )
}

export function LoginDemo() {
  const { ref, tick } = useTicks(1300, 2)
  const step = tick % 4
  return (
    <div ref={ref} className="login">
      <div className="node">
        <svg viewBox="0 0 23 23"><path fill="#f25022" d="M1 1h10v10H1z" /><path fill="#7fba00" d="M12 1h10v10H12z" /><path fill="#00a4ef" d="M1 12h10v10H1z" /><path fill="#ffb900" d="M12 12h10v10H12z" /></svg>
        Browser
      </div>
      <div className="wire"><motion.i animate={{ left: step >= 1 ? '100%' : '0%', opacity: step === 1 ? 1 : 0 }} transition={{ left: { duration: step === 1 ? 1 : 0 }, opacity: { duration: 0.2 } }} /></div>
      <motion.div className="node" animate={{ borderColor: step >= 2 ? '#58d39b' : '#343c4e' }}>
        <img src="/assets/logo.svg" alt="" />
        <span>{step >= 2 ? 'Angemeldet' : 'Wartet …'}</span>
      </motion.div>
    </div>
  )
}

export function UpdateDemo() {
  const { ref, tick } = useTicks(90, 20)
  const percent = Math.min(100, Math.max(0, (tick % 90) - 14) * 2)
  return (
    <div ref={ref} className="update">
      <b>{percent === 0 ? 'Neue Version verfügbar' : percent < 100 ? 'Wird geladen' : 'Bereit zum Neustart'}</b>
      <div className="bar"><i style={{ transform: `scaleX(${percent / 100})` }} /></div>
      <span>{percent} %</span>
    </div>
  )
}

export function DiscordDemo() {
  const { ref, tick } = useTicks(1000)
  const seconds = 754 + tick
  return (
    <div ref={ref} className="discord">
      <div className="art"><img src="/assets/logo.svg" alt="" /></div>
      <div>
        <b>Navira</b>
        <span>Spielt 26.2 Fabric</span>
        <span>Minecraft 26.2 (Fabric)</span>
        <span className="time">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
      </div>
    </div>
  )
}
