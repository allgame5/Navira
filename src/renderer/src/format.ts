import { locale, t } from '../../shared/i18n.ts'
export const formatBytes = (n: number): string => {
  const [value, unit] = n >= 1e9 ? [n / 1e9, 'GB'] : n >= 1e6 ? [n / 1e6, 'MB'] : [n / 1e3, 'KB']
  return `${value.toLocaleString(locale(), { maximumFractionDigits: value < 10 ? 1 : 0 })} ${unit}`
}

export const formatDuration = (sec: number): string => {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  if (h) return t('{0} Std. {1} Min.', h, m)
  return m ? t('{0} Min.', m) : t('{0} Sek.', Math.round(sec))
}

export const formatRam = (mb: number): string =>
  `${(mb / 1024).toLocaleString(locale(), { maximumFractionDigits: 1 })} GB`

export const formatDate = (t: number | string): string =>
  new Date(t).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric' })

export const formatDateTime = (t: number): string =>
  new Date(t).toLocaleString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export const formatCount = (n: number): string =>
  n.toLocaleString(locale(), { notation: 'compact', maximumFractionDigits: 1 })
