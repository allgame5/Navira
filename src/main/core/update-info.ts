import { t } from '../../shared/i18n.ts'
type Notes = string | { version: string; note: string | null }[] | null | undefined

/** Macht aus Changelog-HTML (GitHub) oder Markdown schlichten Text für die Anzeige. */
export function plainNotes(notes: Notes): string {
  const raw = Array.isArray(notes) ? notes.map((n) => n.note ?? '').join('\n') : (notes ?? '')
  return raw
    .replace(/<li[^>]*>\s*/gi, '\n• ')
    .replace(/<\/(p|h\d|ul|ol|div)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/^#+\s*/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .split('\n').map((l) => l.trim()).filter(Boolean).join('\n')
    .slice(0, 4000)
}

const NO_RELEASE = new Set([
  'ERR_UPDATER_NO_PUBLISHED_VERSIONS', 'ERR_UPDATER_LATEST_VERSION_NOT_FOUND', 'ERR_UPDATER_RELEASE_NOT_FOUND',
  'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND'
])
const OFFLINE = /ERR_(INTERNET|NAME|CONNECTION|NETWORK|ADDRESS|TIMED|PROXY)|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN/

/** Kein Release ist ein normaler Zustand; alles andere wird als kurzer deutscher Text gemeldet. */
export function describeUpdateError(e: unknown): { noRelease: boolean; message: string } {
  const { code = '', message = String(e), statusCode } = (e ?? {}) as { code?: string; message?: string; statusCode?: number }
  if (NO_RELEASE.has(code) || statusCode === 404 || /^404\b|No published versions/.test(message)) {
    return { noRelease: true, message: t('Es gibt noch kein veröffentlichtes Release.') }
  }
  if (OFFLINE.test(`${code} ${message}`)) return { noRelease: false, message: t('Keine Verbindung zum Update-Server.') }
  if (/sha512|checksum/i.test(`${code} ${message}`)) {
    return { noRelease: false, message: t('Die geladene Datei ist beschädigt. Bitte versuche es erneut.') }
  }
  return { noRelease: false, message: t('Update nicht möglich: {0}', message.split('\n')[0]!.slice(0, 160)) }
}
