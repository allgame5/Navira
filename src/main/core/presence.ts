import { t } from '../../shared/i18n.ts'
import { LOADER_NAMES, type Profile } from '../../shared/types.ts'

export interface Activity {
  details: string
  state: string
  timestamps?: { start: number }
  assets?: { large_image: string; large_text: string }
}

export interface PlayInfo {
  profile: Pick<Profile, 'name' | 'mcVersion' | 'loader'>
  since: number
}

/** Discord nimmt nur Texte mit 2 bis 128 Zeichen an. */
const fit = (text: string): string => (text.length > 128 ? `${text.slice(0, 127)}…` : text.padEnd(2, '\u200b'))

/** Was im Discord-Status steht: das laufende Spiel, sonst der Launcher mit dem gewählten Profil. */
export function buildActivity(play: PlayInfo | null, selectedProfile: string | null, imageKey: string, imageText: string): Activity {
  const assets = imageKey ? { assets: { large_image: imageKey, large_text: imageText } } : {}
  if (!play) return { details: t('Im {0}', imageText), state: fit(selectedProfile ?? t('Wählt ein Profil aus')), ...assets }
  const { name, mcVersion, loader } = play.profile
  return {
    details: fit(`${t('Spielt')} ${name}`),
    state: fit(`Minecraft ${mcVersion} (${LOADER_NAMES[loader]})`),
    timestamps: { start: play.since },
    ...assets
  }
}
