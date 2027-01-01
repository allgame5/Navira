import { useEffect, useState } from 'react'
import { LoginDialog } from './components/LoginDialog.tsx'
import { ImportDialog } from './components/Import.tsx'
import { ProfileDialog } from './components/ProfileDialog.tsx'
import { ServerDialog } from './components/ServerDialog.tsx'
import { Toasts } from './components/Toasts.tsx'
import { SocialsPanel } from './components/Socials.tsx'
import { TopBar } from './components/TopBar.tsx'
import { UpdateBanner } from './components/UpdateBanner.tsx'
import { imageUrl } from './images.ts'
import { homeProfiles, useActiveProfile, useSignedIn, useStore } from './store.ts'
import { Browse } from './views/Browse.tsx'
import { Instances } from './views/Instances.tsx'
import { Home } from './views/Home.tsx'
import { Login } from './views/Login.tsx'
import { SettingsView } from './views/Settings.tsx'
import { News } from './views/News.tsx'
import { Setup } from './views/Setup.tsx'
import { Stats } from './views/Stats.tsx'
import { Wardrobe } from './views/Wardrobe.tsx'
import { Versions } from './views/Versions.tsx'

/** Blendet beim Profilwechsel das neue Bild weich über das alte. */
function Backdrop({ src, dimmed }: { src: string; dimmed: boolean }) {
  const [layers, setLayers] = useState([src])
  useEffect(() => {
    setLayers((l) => (l.at(-1) === src ? l : [...l.slice(-1), src]))
  }, [src])
  return (
    <div className="absolute inset-0 -z-10 overflow-hidden">
      <div className={`absolute inset-0 transition-[filter,scale] duration-500 ${dimmed ? 'scale-105 blur-md' : ''}`}>
        {layers.map((layer) => (
          <img key={layer} src={layer} alt="" className="animate-fade absolute inset-0 size-full object-cover" />
        ))}
      </div>
      <div className="absolute inset-0 bg-linear-to-r from-[#070a10]/90 via-[#070a10]/45 to-transparent" />
      <div className="absolute inset-0 bg-linear-to-t from-[#070a10]/90 via-transparent to-[#070a10]/55" />
      <div className={`absolute inset-0 bg-linear-to-b from-base/75 to-base/97 transition-opacity duration-500 ${dimmed ? '' : 'opacity-0'}`} />
    </div>
  )
}

const VIEWS = { home: Home, instances: Instances, versions: Versions, browse: Browse, stats: Stats, wardrobe: Wardrobe, news: News, settings: SettingsView }

export function App() {
  const ready = useStore((s) => s.ready)
  const view = useStore((s) => s.view)
  const dialog = useStore((s) => s.dialog)
  const profile = useActiveProfile()
  const signedIn = useSignedIn()
  const guest = useStore((s) => s.guest)
  const inside = signedIn || guest
  const profiles = useStore((s) => s.profiles)
  const language = useStore((s) => s.settings?.language)
  const setup = useStore((s) => s.setupOpen || s.settings?.setupDone === false)
  // Auf der Startseite steht nur, was dort auch gezeigt wird.
  const home = homeProfiles(profiles)
  const shown = view === 'home' ? (home.find((p) => p.id === profile?.id) ?? home[0]) : profile
  const Current = VIEWS[view]
  return (
    <div key={language} className="relative isolate flex h-full flex-col">
      <Backdrop src={imageUrl(shown?.image)} dimmed={!inside || setup || view !== 'home'} />
      {ready && (inside && setup ? (
        <div key="setup" className="animate-fade min-h-0 flex-1"><Setup /></div>
      ) : inside ? (
        <div key="app" className="animate-fade flex min-h-0 flex-1 flex-col">
          <TopBar />
          <UpdateBanner />
          <main key={view} style={{ viewTransitionName: 'page' }} className={`min-h-0 flex-1 ${view === 'home' || view === 'instances' ? '' : 'animate-fade'}`}><Current /></main>
          {signedIn && <SocialsPanel />}
        </div>
      ) : (
        <div key="login" className="animate-fade min-h-0 flex-1"><Login /></div>
      ))}
      {dialog?.type === 'profile' && <ProfileDialog profile={dialog.profile} mcVersion={dialog.mcVersion} />}
      {dialog?.type === 'login' && <LoginDialog />}
      {dialog?.type === 'import' && <ImportDialog />}
      {dialog?.type === 'server' && <ServerDialog profile={dialog.profile} />}
      <Toasts />
    </div>
  )
}
