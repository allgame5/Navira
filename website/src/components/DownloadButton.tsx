import { useState, type MouseEvent } from 'react'
import { LATEST_URL, latestInstaller } from '../download.ts'

export function DownloadButton({ small = false }: { small?: boolean }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function start(e: MouseEvent): Promise<void> {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return
    e.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      const { url, version } = await latestInstaller()
      setMessage(`Version ${version} wird heruntergeladen. Öffne danach die Datei und melde dich an.`)
      location.href = url
    } catch {
      // Ohne Antwort von GitHub führt der Link zur Release-Seite.
      location.href = LATEST_URL
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <a className={small ? 'button small' : 'button'} href={LATEST_URL} aria-busy={busy} onClick={start}>
        {!small && (
          <svg viewBox="0 0 24 24" aria-hidden="true"><path className="arrow" d="M12 3v12m-5-5 5 5 5-5" /><path d="M4 20h16" /></svg>
        )}
        {small ? 'Herunterladen' : 'Für Windows herunterladen'}
      </a>
      {!small && <p className="note status" role="status">{message}</p>}
    </>
  )
}
