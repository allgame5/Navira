import { saveSettings, useStore } from '../store.ts'
import { Segmented } from './ui.tsx'

export function LanguagePicker() {
  const language = useStore((s) => s.settings?.language ?? 'de')
  return <Segmented value={language} onChange={(next) => saveSettings({ language: next })} options={[{ value: 'de', label: 'Deutsch' }, { value: 'en', label: 'English' }]} />
}
