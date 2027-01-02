/** Was ein Player gerade spielt, so wie es das System meldet. cover: Bilddaten als Base64 oder eine Adresse */
export interface RawMedia {
  title: string
  artist: string
  app: string
  playing: boolean
  position: number
  duration: number
  seek: boolean
  cover: string | null
}

const NAMES: [RegExp, string][] = [
  [/spotify/i, 'Spotify'], [/deezer/i, 'Deezer'], [/tidal/i, 'TIDAL'], [/apple.?music|AppleInc/i, 'Apple Music'], [/youtube/i, 'YouTube'], [/amazon.*music/i, 'Amazon Music'],
  [/chrome|chromium/i, 'Chrome'], [/edge/i, 'Edge'], [/firefox|308046B0AF4A39CB/i, 'Firefox'], [/opera/i, 'Opera'], [/brave/i, 'Brave'], [/vivaldi/i, 'Vivaldi'],
  [/vlc/i, 'VLC'], [/zune/i, 'Windows Media Player'], [/foobar/i, 'foobar2000'], [/musicbee/i, 'MusicBee'], [/discord/i, 'Discord']
]

/** Aus „SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify“ oder „org.mpris.MediaPlayer2.spotify“ wird „Spotify“. */
export function appName(id: string): string {
  const known = NAMES.find(([pattern]) => pattern.test(id))
  if (known) return known[1]
  const plain = id.replace(/^org\.mpris\.MediaPlayer2\./, '').split('!').at(-1)!.replace(/\.exe$/i, '').split(/[._]/)[0]!
  return plain ? plain[0]!.toUpperCase() + plain.slice(1) : ''
}

/** Eine Zeile aus dem Windows-Skript. undefined = unbrauchbar, null = es läuft nichts */
export function parseLine(line: string): RawMedia | null | undefined {
  try {
    const o = JSON.parse(line) as Partial<RawMedia> | null
    if (o === null) return null
    if (typeof o.title !== 'string' || !o.title) return undefined
    return {
      title: o.title, artist: String(o.artist ?? ''), app: appName(String(o.app ?? '')), playing: o.playing === true,
      position: Number(o.position) || 0, duration: Number(o.duration) || 0, seek: o.seek === true, cover: typeof o.cover === 'string' ? o.cover : null
    }
  } catch {
    return undefined
  }
}

/** Antwort von „busctl --json=short get-property … PlaybackStatus Position Metadata“, je Wert eine Zeile */
export function parseMpris(name: string, output: string): RawMedia | null {
  try {
    const [status, position, metadata] = output.trim().split('\n').map((l) => (JSON.parse(l) as { data: any }).data)
    const value = (key: string): any => metadata?.[key]?.data
    const title = value('xesam:title')
    if (!title || status === 'Stopped') return null
    const artist = value('xesam:artist')
    return {
      title: String(title), artist: Array.isArray(artist) ? artist.join(', ') : String(artist ?? ''), app: appName(name), playing: status === 'Playing',
      position: Math.round(Number(position) / 1e6) || 0, duration: Math.round(Number(value('mpris:length') ?? 0) / 1e6) || 0, seek: Number(value('mpris:length') ?? 0) > 0, cover: value('mpris:artUrl') ?? null
    }
  } catch {
    return null
  }
}
