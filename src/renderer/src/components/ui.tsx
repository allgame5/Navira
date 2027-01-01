import { useEffect, useLayoutEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { X } from 'lucide-react'
import type { Account } from '../../../shared/types.ts'
import { t } from '../../../shared/i18n.ts'


type Variant = 'primary' | 'soft' | 'danger'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-white hover:bg-accent-hover',
  soft: 'rim bg-white/10 text-ink hover:bg-white/18',
  danger: 'bg-danger/12 text-danger hover:bg-danger/20'
}

export function Button({ variant = 'soft', className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 min-h-10 text-sm font-semibold whitespace-nowrap transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 ${VARIANTS[variant]} ${className}`}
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
      className={`grid size-9 shrink-0 place-items-center rounded-lg text-muted transition hover:bg-white/10 hover:text-ink disabled:pointer-events-none disabled:opacity-40 ${className}`}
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

export function Toggle({ label, hint, checked, disabled, onChange }: { label: string; hint?: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-6">
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        {hint && <span className="mt-0.5 block text-xs leading-relaxed text-muted">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="relative h-6 w-11 shrink-0 rounded-full bg-white/15 transition-[background-color,opacity] peer-disabled:opacity-45 peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent-bright after:absolute after:top-1 after:left-1 after:size-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-5" />
    </label>
  )
}

/** Glastropfen, der federnd zum aktiven Knopf gleitet. Gehört als erstes Kind in einen Container mit „relative“. */
export function Pill({ value, className = '' }: { value: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const pill = ref.current!
    const box = pill.parentElement!
    const place = (): void => {
      const active = box.querySelector<HTMLElement>('[aria-pressed=true], [aria-current=page]')
      pill.style.opacity = active ? '1' : '0'
      if (!active) return
      pill.style.width = `${active.offsetWidth}px`
      pill.style.height = `${active.offsetHeight}px`
      pill.style.transform = `translate(${active.offsetLeft}px, ${active.offsetTop}px)`
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(box)
    return () => observer.disconnect()
  })
  return <span ref={ref} data-value={value} aria-hidden="true" className={`pill pointer-events-none absolute top-0 left-0 rounded-lg transition-[transform,width,opacity] duration-300 ease-out ${className}`} />
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string; disabled?: boolean }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" className="relative inline-flex h-10 rounded-xl border border-white/8 bg-black/30 p-0.75">
      <Pill value={value} />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          disabled={o.disabled && o.value !== value}
          onClick={() => onChange(o.value)}
          className={`relative rounded-lg px-3.5 text-sm font-semibold whitespace-nowrap transition-colors disabled:opacity-35 ${o.value === value ? 'text-ink' : 'text-muted hover:text-ink'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Modal({ title, onClose, children, footer, wide }: { wide?: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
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
      className={`animate-pop m-auto w-full ${wide ? 'max-w-4xl' : 'max-w-2xl'} overflow-hidden outline-none rounded-2xl glass bg-panel/85! text-ink backdrop:bg-black/60 backdrop:backdrop-blur-sm`}
    >
      <div className="flex max-h-[84vh] flex-col">
        <header className="flex items-center justify-between py-4 pr-4 pl-6">
          <h2 className="text-lg font-bold">{title}</h2>
          <IconButton label={t('Schließen')} onClick={onClose}><X size={18} /></IconButton>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto pr-3.5 pb-6 pl-6 [scrollbar-gutter:stable]">{children}</div>
        {footer && <footer className="flex items-center gap-3 border-t border-white/8 px-6 py-4">{footer}</footer>}
      </div>
    </dialog>
  )
}

/** Zeigt den Kopf aus der Skin-Textur (8×8 Pixel ab Position 8,8). */
export function Avatar({ account, size = 32 }: { account: Pick<Account, 'name' | 'skinUrl'> | undefined; size?: number }) {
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
    <div className="flex h-full flex-col px-9 pt-1 pb-6">
      <header className="mb-4 flex min-h-11 flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-[-0.02em]">{title}</h1>
        <div className="flex flex-wrap items-center gap-3">{actions}</div>
      </header>
      {children}
    </div>
  )
}

export const Empty = ({ children }: { children: ReactNode }) => (
  <div className="grid h-full min-h-40 place-items-center p-8 text-center text-sm leading-relaxed text-muted">{children}</div>
)
