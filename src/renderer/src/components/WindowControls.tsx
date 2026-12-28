import { Copy, Minus, Square, X } from 'lucide-react'
import { api, useStore } from '../store.ts'
import { IconButton } from './ui.tsx'
import { t } from '../../../shared/i18n.ts'

export function WindowControls() {
  const maximized = useStore((s) => s.maximized)
  return (
    <>
      <IconButton label={t('Minimieren')} onClick={() => api.windowMinimize()}><Minus size={17} /></IconButton>
      <IconButton label={maximized ? t('Verkleinern') : t('Maximieren')} onClick={() => api.windowToggleMaximize()}>
        {maximized ? <Copy size={14} className="-scale-x-100" /> : <Square size={13} />}
      </IconButton>
      <IconButton label={t('Schließen')} className="hover:bg-[#d93a3a]! hover:text-white!" onClick={() => api.windowClose()}><X size={18} /></IconButton>
    </>
  )
}
