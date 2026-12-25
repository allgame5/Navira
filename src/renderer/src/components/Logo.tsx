import { LOGO_SHAPES, LOGO_VIEWBOX } from '../../../shared/brand.ts'

export const Logo = ({ className = 'size-8' }: { className?: string }) => (
  <svg viewBox={LOGO_VIEWBOX} className={className} aria-hidden="true">
    {LOGO_SHAPES.map((s) => <path key={s.d} {...s} />)}
  </svg>
)
