import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react'
import { useRef } from 'react'
import { DownloadButton } from './DownloadButton.tsx'
import { Reveal } from './Reveal.tsx'

export function End() {
  const ref = useRef<HTMLElement>(null)
  const still = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end end'] })
  const scale = useTransform(scrollYProgress, [0, 1], [1.35, 1])
  return (
    <section className="end" ref={ref}>
      <motion.img src="/assets/camp.webp" alt="" loading="lazy" style={still ? undefined : { scale }} />
      <Reveal className="wrap">
        <h2>Bereit, wenn du es bist.</h2>
        <DownloadButton />
      </Reveal>
    </section>
  )
}
