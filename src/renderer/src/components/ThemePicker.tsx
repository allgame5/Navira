import { THEMES, type Theme } from '../../../shared/brand.ts'
import { t } from '../../../shared/i18n.ts'
import { chooseTheme, useStore } from '../store.ts'

const THEME_NAMES: Record<Theme, () => string> = {
  winter: () => t('Winter'), autumn: () => t('Herbst'), bamboo: () => t('Bambus'), coral: () => t('Koralle'), city: () => t('Tiefe Stadt')
}

export function ThemePicker() {
  const current = useStore((s) => s.theme)
  return (
    <div>
      <span className="mb-2.5 block text-sm font-semibold">{t('Design')}</span>
      <div role="group" aria-label={t('Design')} className="flex gap-3">
        {(Object.keys(THEMES) as Theme[]).map((a) => (
          <button
            key={a}
            type="button"
            aria-label={THEME_NAMES[a]()}
            aria-pressed={a === current}
            title={THEME_NAMES[a]()}
            onClick={() => chooseTheme(a)}
            className={`size-8 rounded-full transition ${a === current ? 'ring-2 ring-ink ring-offset-2 ring-offset-panel' : 'opacity-75 hover:opacity-100'}`}
            style={{ background: THEMES[a][0] }}
          />
        ))}
      </div>
      <p className="mt-2.5 text-xs text-muted">{t('Gilt auch für NaviraMENUS und NaviraSOCIALS in jeder Instanz.')}</p>
    </div>
  )
}
