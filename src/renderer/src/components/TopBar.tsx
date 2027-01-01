import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Bell, Check, LogOut, MessageCircle, Newspaper, Plus, Settings as Gear } from 'lucide-react'
import { APP_NAME } from '../../../shared/brand.ts'
import { api, attempt, hideSocials, openDialog, setView, showSocials, useSignedIn, useStore, type View } from '../store.ts'
import { formatDateTime } from '../format.ts'
import { Logo } from './Logo.tsx'
import { NoticeIcon } from './Toasts.tsx'
import { Avatar, Button, IconButton } from './ui.tsx'
import { WindowControls } from './WindowControls.tsx'
import { t } from '../../../shared/i18n.ts'

const TABS: { view: View; label: string }[] = [
  { view: 'home', label: 'Home' },
  { view: 'instances', label: 'Instanzen' },
  { view: 'wardrobe', label: 'Garderobe' },
  { view: 'versions', label: 'Versions' },
  { view: 'browse', label: 'Browse' },
  { view: 'stats', label: 'Stats' }
]

function Popover({ button, children }: { button: (toggle: () => void, open: boolean) => ReactNode; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: Event): void => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])
  return (
    <div ref={ref} className="relative">
      {button(() => setOpen(!open), open)}
      {open && (
        <div className="animate-pop absolute top-13 right-0 z-40 w-80 rounded-2xl glass bg-panel/92! p-2">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}

/** Nur ein kleines Zeichen. Der Punkt zeigt, dass es etwas Neues gibt. */
function NewsButton() {
  const open = useStore((s) => s.view === 'news')
  const fresh = useStore((s) => (s.news?.find((n) => n.source !== 'snapshot')?.date ?? '') > s.newsSeen)
  return (
    <IconButton label={fresh ? t('News, etwas Neues') : 'News'} aria-current={open ? 'page' : undefined} data-sound="page" className={`relative ${open ? 'bg-white/12 text-ink' : ''}`} onClick={() => setView('news')}>
      <Newspaper size={18} />
      {fresh && !open && <span className="absolute top-1.5 right-1.5 size-2.5 rounded-full border-2 border-base bg-accent-bright" />}
    </IconButton>
  )
}

function SocialsButton() {
  const enabled = useStore((s) => s.settings?.socials ?? false)
  const unread = useStore((s) => (s.socials?.friends ?? []).reduce((n, f) => n + f.unread, 0) + (s.socials?.incoming.length ?? 0))
  const open = useStore((s) => s.socialsOpen)
  const signedIn = useSignedIn()
  if (!enabled || !signedIn) return null
  return (
    <IconButton aria-expanded={open} label={unread ? t('NaviraSocials, {0} neu', unread) : 'NaviraSocials'} className="relative" onClick={() => (open ? hideSocials() : showSocials())}>
      <MessageCircle size={18} />
      {unread > 0 && <span className="absolute -top-0.5 -right-0.5 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-accent px-1 text-[11px] font-bold text-white">{unread > 99 ? '99+' : unread}</span>}
    </IconButton>
  )
}

function Notifications() {
  const notices = useStore((s) => s.notices)
  const unread = useStore((s) => s.unread)
  return (
    <Popover
      button={(toggle, open) => (
        <IconButton
          label={unread ? t('Benachrichtigungen, {0} neu', unread) : t('Benachrichtigungen')}
          aria-expanded={open}
          className="relative"
          onClick={() => { useStore.setState({ unread: 0 }); toggle() }}
        >
          <Bell size={18} />
          {unread > 0 && <span className="absolute top-1.5 right-1.5 size-2.5 rounded-full border-2 border-base bg-accent-bright" />}
        </IconButton>
      )}
    >
      {() =>
        notices.length ? (
          <ul className="max-h-96 overflow-y-auto">
            {notices.map((n) => (
              <li key={n.id} className="flex gap-3 rounded-xl p-3">
                <NoticeIcon kind={n.kind} />
                <div className="min-w-0">
                  <p className="text-sm font-bold">{n.title}</p>
                  <p className="text-sm break-words text-muted select-text">{n.body}</p>
                  <p className="mt-1 text-xs text-muted">{formatDateTime(n.time)}</p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="p-4 text-sm text-muted">{t('Hier erscheinen Downloads, Abstürze und neue Minecraft-Versionen.')}</p>
        )
      }
    </Popover>
  )
}

const MENU_ITEM = 'flex w-full items-center gap-3 rounded-xl p-2.5 text-left text-sm font-semibold hover:bg-white/6'

function AccountMenu() {
  const accounts = useStore((s) => s.accounts)
  const active = accounts.find((a) => a.active)
  const signedIn = useSignedIn()
  if (!active || !signedIn) return <Button variant="primary" className="mx-1 px-3.5! py-2!" onClick={() => openDialog({ type: 'login' })}>{t('Anmelden')}</Button>
  return (
    <Popover
      button={(toggle, open) => (
        <button type="button" aria-label={t('Account: {0}', active.name)} title={active.name} aria-expanded={open} onClick={toggle} className="mx-1 rounded-[28%] transition hover:brightness-125">
          <Avatar account={active} />
        </button>
      )}
    >
      {(close) => (
        <>
          {accounts.map((a) => (
            <button
              key={a.uuid}
              type="button"
              aria-pressed={a.active}
              className={MENU_ITEM}
              onClick={() => attempt(t('Account nicht gewechselt'), () => api.selectAccount(a.uuid)).then(close)}
            >
              <Avatar account={a} />
              <span className="min-w-0 flex-1 truncate">{a.name}{a.loginError && <span className="block text-xs font-normal text-warn">{t('Neu anmelden')}</span>}</span>
              {a.active && <Check size={16} className="text-accent-bright" aria-hidden="true" />}
            </button>
          ))}
          <hr className="my-2 border-white/8" />
          <button type="button" className={`${MENU_ITEM} text-muted hover:text-ink`} onClick={() => { close(); openDialog({ type: 'login' }) }}>
            <span className="grid size-8 place-items-center"><Plus size={18} /></span>{t('Weiteren Account hinzufügen')}
          </button>
          <button type="button" className={`${MENU_ITEM} text-danger`} onClick={() => attempt(t('Abmelden fehlgeschlagen'), () => api.removeAccount(active.uuid))}>
            <span className="grid size-8 place-items-center"><LogOut size={17} /></span>{t('Abmelden')}
          </button>
        </>
      )}
    </Popover>
  )
}

export function TopBar() {
  const view = useStore((s) => s.view)
  return (
    <header className="drag relative z-30 flex h-18 shrink-0 items-center pr-5 pl-9">
      <div className="flex items-center gap-2.5">
        <Logo />
        <span className="text-lg font-bold tracking-tight max-[1180px]:hidden">{APP_NAME}</span>
      </div>
      <nav className="no-drag ml-[clamp(0.75rem,2.4vw,3rem)] flex gap-0.5">
        {TABS.map((tab) => (
          <button
            key={tab.view}
            type="button"
            aria-current={view === tab.view ? 'page' : undefined}
            onClick={() => setView(tab.view)}
            data-sound="page"
            className={`relative px-2.5 py-2 text-[15px] font-semibold transition-colors after:absolute after:inset-x-2.5 after:bottom-0 after:h-0.5 after:rounded-full after:bg-accent-bright after:transition-transform after:duration-300 ${view === tab.view ? 'text-ink' : 'text-muted after:scale-x-0 hover:text-ink'}`}
          >
            {t(tab.label)}
          </button>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-1">
        <div className="no-drag flex items-center gap-1">
          <NewsButton />
          <SocialsButton />
          <Notifications />
          <IconButton label={t('Einstellungen')} aria-current={view === 'settings' ? 'page' : undefined} className={view === 'settings' ? 'bg-white/12 text-ink' : ''} onClick={() => setView('settings')}>
            <Gear size={18} />
          </IconButton>
          <AccountMenu />
          <span className="mx-1.5 h-5 w-px bg-white/15" />
          <WindowControls />
        </div>
      </div>
    </header>
  )
}
