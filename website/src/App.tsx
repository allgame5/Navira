import { End } from './components/End.tsx'
import { Faq } from './components/Faq.tsx'
import { Header } from './components/Header.tsx'
import { Hero } from './components/Hero.tsx'
import { Tech } from './components/Tech.tsx'
import { Tour } from './components/Tour.tsx'
import { RELEASES_URL, REPO_URL } from './download.ts'

export const App = () => (
  <>
    <a className="skip" href="#inhalt">Zum Inhalt</a>
    <Header />
    <main id="inhalt">
      <Hero />
      <Tour />
      <Tech />
      <Faq />
      <End />
    </main>
    <footer className="wrap">
      <p>Navira Launcher ist kein offizielles Minecraft-Produkt und steht in keiner Verbindung zu Mojang oder Microsoft und wurde nicht von ihnen genehmigt.</p>
      <nav aria-label="Weitere Links">
        <a href={RELEASES_URL}>Alle Versionen</a>
        <a href={`${REPO_URL}/issues`}>Fehler melden</a>
      </nav>
    </footer>
  </>
)
