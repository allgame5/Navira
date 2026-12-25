import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { X } from 'lucide-react'
import type { Account } from '../../../shared/types.ts'

type Variant = 'primary' | 'soft' | 'danger'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-white shadow-lg shadow-accent/25 hover:bg-[#3d7dfa]',
  soft: 'bg-white/8 text-ink hover:bg-white/14',
  danger: 'bg-danger/12 text-danger hover:bg-danger/20'
}

export function Button({ variant = 'soft', className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold whitespace-nowrap transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 ${VARIANTS[variant]} ${className}`}
      {...rest}
    />
  )
}

export function IconButton({ label, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`grid size-9 shrink-0 place-items-center rounded-full text-muted transition hover:bg-white/10 hover:text-ink disabled:pointer-events-none disabled:opacity-40 ${className}`}
      {...rest}
    />
  )
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs leading-relaxed text-muted">{hint}</span>}
    </label>
  )
}

export function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-6">
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-muted">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="relative h-6 w-11 shrink-0 rounded-full bg-white/15 transition-colors peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent-bright after:absolute after:top-1 after:left-1 after:size-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-5" />
    </label>
  )
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" className="inline-flex rounded-xl bg-black/30 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition ${o.value === value ? 'bg-white/14 text-ink' : 'text-muted hover:text-ink'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
    ref.current?.focus()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onMouseDown={(e) => e.target === ref.current && onClose()}
      tabIndex={-1}
      className="animate-pop m-auto w-full outline-none max-w-2xl rounded-3xl border border-white/10 bg-panel text-ink shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <div className="flex max-h-[84vh] flex-col">
        <header className="flex items-center justify-between py-4 pr-4 pl-6">
          <h2 className="text-lg font-bold">{title}</h2>
          <IconButton label="Schließen" onClick={onClose}><X size={18} /></IconButton>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">{children}</div>
        {footer && <footer className="flex items-center gap-3 border-t border-white/8 px-6 py-4">{footer}</footer>}
      </div>
    </dialog>
  )
}

/** Zeigt den Kopf aus der Skin-Textur (8×8 Pixel ab Position 8,8). */
export function Avatar({ account, size = 32 }: { account: Account | undefined; size?: number }) {
  const style = account?.skinUrl
    ? {
        backgroundImage: `url(${account.skinUrl})`,
        backgroundSize: `${size * 8}px auto`,
        backgroundPosition: `-${size}px -${size}px`,
        imageRendering: 'pixelated' as const
      }
    : undefined
  return (
    <span className="grid shrink-0 place-items-center rounded-[28%] bg-white/12 text-xs font-bold text-ink" style={{ width: size, height: size, ...style }}>
      {!account?.skinUrl && (account?.name[0]?.toUpperCase() ?? '?')}
    </span>
  )
}

export function Page({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto flex h-full max-w-6xl flex-col px-8 pt-4 pb-8">
      <header className="mb-5 flex min-h-11 flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
        <div className="flex flex-wrap items-center gap-3">{actions}</div>
      </header>
      {children}
    </div>
  )
}

export const Empty = ({ children }: { children: ReactNode }) => (
  <div className="grid h-full min-h-40 place-items-center p-8 text-center text-sm leading-relaxed text-muted">{children}</div>
)
