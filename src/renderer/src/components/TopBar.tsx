import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Bell, Check, LogOut, Plus, Settings as Gear } from 'lucide-react'
import { APP_NAME } from '../../../shared/brand.ts'
import { api, attempt, openDialog, setView, useStore, type View } from '../store.ts'
import { formatDateTime } from '../format.ts'
import { Logo } from './Logo.tsx'
import { NoticeIcon } from './Toasts.tsx'
import { Avatar, IconButton } from './ui.tsx'
import { WindowControls } from './WindowControls.tsx'

const TABS: { view: View; label: string }[] = [
  { view: 'home', label: 'Home' },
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
        <div className="animate-pop absolute top-12 right-0 z-40 w-80 rounded-2xl border border-white/10 bg-panel/95 p-2 shadow-2xl backdrop-blur-xl">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}

function Notifications() {
  const notices = useStore((s) => s.notices)
  const unread = useStore((s) => s.unread)
  return (
    <Popover
      button={(toggle, open) => (
        <IconButton
          label={unread ? `Benachrichtigungen, ${unread} neu` : 'Benachrichtigungen'}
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
          <p className="p-4 text-sm text-muted">Hier erscheinen Downloads, Abstürze und neue Minecraft-Versionen.</p>
        )
      }
    </Popover>
  )
}

const MENU_ITEM = 'flex w-full items-center gap-3 rounded-xl p-2.5 text-left text-sm font-semibold hover:bg-white/6'

function AccountMenu() {
  const accounts = useStore((s) => s.accounts)
  const active = accounts.find((a) => a.active)
  if (!active) return null
  return (
    <Popover
      button={(toggle, open) => (
        <button type="button" aria-label={`Account: ${active.name}`} title={active.name} aria-expanded={open} onClick={toggle} className="mx-1 rounded-[28%] transition hover:brightness-125">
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
              onClick={() => attempt('Account nicht gewechselt', () => api.selectAccount(a.uuid)).then(close)}
            >
              <Avatar account={a} />
              <span className="min-w-0 flex-1 truncate">{a.name}{a.loginError && <span className="block text-xs font-normal text-warn">Neu anmelden</span>}</span>
              {a.active && <Check size={16} className="text-accent-bright" aria-hidden="true" />}
            </button>
          ))}
          <hr className="my-2 border-white/8" />
          <button type="button" className={`${MENU_ITEM} text-muted hover:text-ink`} onClick={() => { close(); openDialog({ type: 'login' }) }}>
            <span className="grid size-8 place-items-center"><Plus size={18} /></span> Weiteren Account hinzufügen
          </button>
          <button type="button" className={`${MENU_ITEM} text-danger`} onClick={() => attempt('Abmelden fehlgeschlagen', () => api.removeAccount(active.uuid))}>
            <span className="grid size-8 place-items-center"><LogOut size={17} /></span> Abmelden
          </button>
        </>
      )}
    </Popover>
  )
}

export function TopBar() {
  const view = useStore((s) => s.view)
  return (
    <header className="drag relative z-30 grid h-16 shrink-0 grid-cols-[1fr_auto_1fr] items-center px-4">
      <div className="flex items-center gap-2.5 pl-1">
        <Logo />
        <span className="text-[15px] font-extrabold tracking-tight">{APP_NAME}</span>
      </div>
      <nav className="no-drag glass flex rounded-full p-1">
        {TABS.map((t) => (
          <button
            key={t.view}
            type="button"
            aria-current={view === t.view ? 'page' : undefined}
            onClick={() => setView(t.view)}
            className={`rounded-full px-5 py-1.5 text-sm font-semibold transition ${view === t.view ? 'bg-white/16 text-ink' : 'text-muted hover:text-ink'}`}
          >
            {t.label}
          </button>
        ))}
      </nav>
      <div className="flex items-center justify-end gap-1">
        <div className="no-drag flex items-center gap-1">
          <Notifications />
          <IconButton label="Einstellungen" aria-current={view === 'settings' ? 'page' : undefined} className={view === 'settings' ? 'bg-white/12 text-ink' : ''} onClick={() => setView('settings')}>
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
