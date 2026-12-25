import { AnimatePresence, motion } from 'motion/react'
import { useState, type ComponentType } from 'react'
import { Reveal } from './Reveal.tsx'
import { DiscordDemo, FilesDemo, JavaDemo, LoginDemo, UpdateDemo } from './demos.tsx'

const TOPICS: { name: string; text: string; Demo: ComponentType }[] = [
  { name: 'Java', text: 'Navira findet ein passendes Java auf deinem PC. Fehlt es, lädt der Launcher die Laufzeit von Mojang.', Demo: JavaDemo },
  { name: 'Dateien', text: 'Jede Spieldatei wird nach dem Download geprüft. Beschädigte Dateien ersetzt die Reparatur im Profil.', Demo: FilesDemo },
  { name: 'Anmeldung', text: 'Du meldest dich bei Microsoft in deinem Browser an. Dein Passwort sieht der Launcher nie, die Zugangsdaten liegen verschlüsselt auf deinem PC.', Demo: LoginDemo },
  { name: 'Updates', text: 'Neue Versionen zeigt der Launcher mit Änderungsliste an. Installiert wird erst, wenn du zustimmst.', Demo: UpdateDemo },
  { name: 'Discord', text: 'Dein Status zeigt Profil, Version und Spielzeit. In den Einstellungen schaltest du das mit einem Klick ab.', Demo: DiscordDemo }
]

export function Tech() {
  const [active, setActive] = useState(0)
  const { name, Demo } = TOPICS[active]!

  return (
    <section className="tech" id="technik">
      <div className="wrap">
        <Reveal><h2>Was Navira dir abnimmt</h2></Reveal>
        <div className="topics">
          {/* Nur Veranschaulichung, der Inhalt steht vollständig im Text. */}
          <div className="demo sticky" aria-hidden="true">
            <AnimatePresence mode="wait">
              <motion.div key={name} className="demo-in" initial={{ opacity: 0, y: 22, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -22, scale: 0.97 }} transition={{ duration: 0.28 }}>
                <Demo />
              </motion.div>
            </AnimatePresence>
          </div>
          <div>
            {TOPICS.map((t, i) => (
              <motion.article key={t.name} className={i === active ? 'on' : undefined} onViewportEnter={() => setActive(i)} viewport={{ margin: '-50% 0px -50% 0px' }}>
                <h3>{t.name}</h3>
                <p>{t.text}</p>
                <div className="demo inline" aria-hidden="true"><div className="demo-in"><t.Demo /></div></div>
              </motion.article>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
