import { useEffect, useLayoutEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { X } from 'lucide-react'
import type { Account } from '../../../shared/types.ts'import { t } from '../../../shared/i18n.ts'


type Variant = 'primary' | 'soft' | 'danger'

const VARIANTS: Record<Variant, string> = {
  primary: 'gloss bg-accent text-white hover:bg-[#3d7dfa]',
  soft: 'rim bg-white/10 text-ink hover:bg-white/18',
  danger: 'bg-danger/12 text-danger hover:bg-danger/20'
}

export function Button({ variant = 'soft', className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-full px-4.5 py-2.5 text-sm font-semibold whitespace-nowrap transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 ${VARIANTS[variant]} ${className}`}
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
  return <span ref={ref} data-value={value} aria-hidden="true" className={`pill pointer-events-none absolute top-0 left-0 rounded-full transition-[transform,width,opacity] duration-500 ease-(--spring) ${className}`} />
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string; disabled?: boolean }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" className="relative inline-flex rounded-full bg-black/30 p-1">
      <Pill value={value} />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          disabled={o.disabled && o.value !== value}
          onClick={() => onChange(o.value)}
          className={`relative rounded-full px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap transition-colors disabled:opacity-35 ${o.value === value ? 'text-ink' : 'text-muted hover:text-ink'}`}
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
      className="animate-pop m-auto w-full outline-none max-w-2xl rounded-[2rem] glass bg-panel/85! text-ink backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <div className="flex max-h-[84vh] flex-col">
        <header className="flex items-center justify-between py-4 pr-4 pl-6">
          <h2 className="text-lg font-bold">{title}</h2>
          <IconButton label={t('Schließen')} onClick={onClose}><X size={18} /></IconButton>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">{children}</div>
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
    <div className="mx-auto flex h-full max-w-6xl flex-col px-8 pt-3 pb-7">
      <header className="mb-5 flex min-h-11 flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold tracking-[-0.035em]">{title}</h1>
        <div className="flex flex-wrap items-center gap-3">{actions}</div>
      </header>
      {children}
    </div>
  )
}

export const Empty = ({ children }: { children: ReactNode }) => (
  <div className="grid h-full min-h-40 place-items-center p-8 text-center text-sm leading-relaxed text-muted">{children}</div>
)
