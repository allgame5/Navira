import { motion, useScroll } from 'motion/react'
import { useEffect, useState } from 'react'
import { DownloadButton } from './DownloadButton.tsx'

const LINKS = [['launcher', 'Launcher'], ['technik', 'Technik'], ['fragen', 'Fragen']] as const

export function Header() {
  const { scrollYProgress } = useScroll()
  const [active, setActive] = useState('')

  useEffect(() => {
    // Aktiv ist der Abschnitt, der gerade die Bildschirmmitte kreuzt.
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((e) => setActive((now) => (e.isIntersecting ? e.target.id : now === e.target.id ? '' : now))),
      { rootMargin: '-50% 0px -50% 0px' }
    )
    LINKS.forEach(([id]) => observer.observe(document.getElementById(id)!))
    return () => observer.disconnect()
  }, [])

  return (
    <motion.header className="top" initial={{ y: -90 }} animate={{ y: 0 }} transition={{ duration: 0.8, ease: [0.2, 0.8, 0.2, 1] }}>
      <a className="brand" href="#start"><img src="/assets/logo.svg" alt="" width="30" height="30" />Navira Launcher</a>
      <nav aria-label="Hauptnavigation">
        {LINKS.map(([id, label]) => (
          <a key={id} href={`#${id}`} aria-current={active === id ? 'true' : undefined}>
            {active === id && <motion.i className="pill" layoutId="nav" transition={{ type: 'spring', stiffness: 380, damping: 32 }} />}
            <span>{label}</span>
          </a>
        ))}
      </nav>
      <DownloadButton small />
      <motion.i className="progress" style={{ scaleX: scrollYProgress }} aria-hidden="true" />
    </motion.header>
  )
}
