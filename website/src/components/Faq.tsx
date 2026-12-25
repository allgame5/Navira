import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { Reveal } from './Reveal.tsx'

const QUESTIONS = [
  ['Warum warnt Windows beim Installieren?', 'Der Installer ist nicht digital signiert, deshalb kennt Windows den Herausgeber nicht. Lade ihn nur von dieser Seite oder von GitHub. Mit „Weitere Informationen“ und „Trotzdem ausführen“ geht es weiter.'],
  ['Kann ich ohne gekauftes Minecraft spielen?', 'Nein. Navira startet nur mit einem Microsoft-Konto, das Minecraft: Java Edition besitzt.'],
  ['Welche Modloader gehen?', 'Fabric und Minecraft ohne Mods. Forge, NeoForge und Quilt unterstützt Navira nicht.'],
  ['Gibt es Navira für macOS oder Linux?', 'Bisher gibt es nur einen Installer für Windows.'],
  ['Was passiert mit meinen Welten bei einem Update?', 'Sie bleiben erhalten. Profile, Welten und Einstellungen liegen getrennt vom Programm.']
] as const

export function Faq() {
  const [open, setOpen] = useState<number | null>(null)
  return (
    <section className="wrap faq" id="fragen">
      <Reveal><h2>Häufige Fragen</h2></Reveal>
      <div>
        {QUESTIONS.map(([question, answer], i) => (
          <Reveal key={question} delay={i * 0.06} className="question">
            <h3>
              <button type="button" aria-expanded={open === i} aria-controls={`antwort-${i}`} onClick={() => setOpen(open === i ? null : i)}>
                {question}
                <motion.svg viewBox="0 0 24 24" aria-hidden="true" animate={{ rotate: open === i ? 180 : 0 }}><path d="m6 9 6 6 6-6" /></motion.svg>
              </button>
            </h3>
            <div id={`antwort-${i}`}>
              <AnimatePresence initial={false}>
                {open === i && (
                  <motion.div className="answer" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}>
                    <p>{answer}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  )
}
