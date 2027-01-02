import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { chmod, mkdir, open, rename, rm, stat } from 'node:fs/promises'
import { dirname } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { APP_VERSION } from './version.ts'
import { t } from '../../shared/i18n.ts'

const HEADERS = { 'User-Agent': `navira-launcher/${APP_VERSION}` }
const RETRIES = 4
const STALL_MS = 30_000

export interface DownloadTask {
  url: string
  path: string
  sha1?: string
  sha256?: string
  size?: number
  executable?: boolean
  /** Vorhandene Dateien nur anhand der Größe prüfen (schnell bei tausenden Assets). */
  quickCheck?: boolean
}

export interface DownloadProgress {
  doneBytes: number
  totalBytes: number
}

export class HttpError extends Error {
  status: number
  constructor(status: number, url: string) {
    super(t('Server antwortete mit {0} ({1})', status, new URL(url).host))
    this.status = status
  }
}

/** Mit body wird daraus eine POST-Anfrage mit JSON. */
export async function fetchText(url: string, signal?: AbortSignal, body?: unknown): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      const timeout = AbortSignal.timeout(STALL_MS)
      const res = await fetch(url, {
        ...(body === undefined ? { headers: HEADERS } : { method: 'POST', headers: { ...HEADERS, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout
      })
      if (!res.ok) throw new HttpError(res.status, url)
      return await res.text()
    } catch (e) {
      signal?.throwIfAborted()
      const permanent = e instanceof HttpError && e.status < 500 && e.status !== 429
      if (permanent) throw e
      if (attempt >= RETRIES) {
        throw e instanceof HttpError ? e : new Error(t('Keine Verbindung zu {0}', new URL(url).host), { cause: e })
      }
      await delay(400 * 2 ** attempt)
    }
  }
}

export const fetchJson = async <T>(url: string, signal?: AbortSignal, body?: unknown): Promise<T> =>
  JSON.parse(await fetchText(url, signal, body)) as T

export const delay = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

export const sha1Of = (data: string | Uint8Array): string => createHash('sha1').update(data).digest('hex')

export const hashFile = async (path: string, algorithm: string): Promise<string> => {
  const hash = createHash(algorithm)
  await pipeline(createReadStream(path), hash)
  return hash.digest('hex')
}

export const sha1File = (path: string): Promise<string> => hashFile(path, 'sha1')

export async function isIntact(task: DownloadTask): Promise<boolean> {
  const info = await stat(task.path).catch(() => null)
  if (!info?.isFile()) return false
  if (task.size !== undefined && info.size !== task.size) return false
  if (task.quickCheck && task.size !== undefined) return true
  if (task.sha256) return (await hashFile(task.path, 'sha256')) === task.sha256
  return task.sha1 ? (await sha1File(task.path)) === task.sha1 : true
}

async function downloadOnce(task: DownloadTask, signal: AbortSignal | undefined, onBytes: (n: number) => void): Promise<void> {
  const stall = new AbortController()
  let timer = setTimeout(() => stall.abort(), STALL_MS)
  const temp = `${task.path}.part`
  try {
    const res = await fetch(task.url, {
      headers: HEADERS,
      signal: signal ? AbortSignal.any([signal, stall.signal]) : stall.signal
    })
    if (!res.ok || !res.body) throw new HttpError(res.status, task.url)
    await mkdir(dirname(task.path), { recursive: true })
    const hash = createHash(task.sha256 ? 'sha256' : 'sha1')
    const file = await open(temp, 'w')
    try {
      let received = 0
      for await (const chunk of res.body) {
        // Mehr als angekündigt: falsche Datei. Abbrechen, bevor sie die Festplatte füllt.
        if (task.size !== undefined && (received += chunk.byteLength) > task.size) throw new Error(t('Prüfsumme stimmt nicht: {0}', task.url))
        clearTimeout(timer)
        timer = setTimeout(() => stall.abort(), STALL_MS)
        hash.update(chunk)
        await file.writeFile(chunk)
        onBytes(chunk.byteLength)
      }
    } finally {
      await file.close()
    }
    const expected = task.sha256 ?? task.sha1
    if (expected && hash.digest('hex') !== expected) throw new Error(t('Prüfsumme stimmt nicht: {0}', task.url))
    if (task.executable && process.platform !== 'win32') await chmod(temp, 0o755)
    await rename(temp, task.path)
  } finally {
    clearTimeout(timer)
    await rm(temp, { force: true })
  }
}

async function downloadWithRetry(task: DownloadTask, signal: AbortSignal | undefined, onBytes: (n: number) => void): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    let received = 0
    try {
      return await downloadOnce(task, signal, (n) => {
        received += n
        onBytes(n)
      })
    } catch (e) {
      onBytes(-received)
      signal?.throwIfAborted()
      if (attempt >= RETRIES || (e instanceof HttpError && e.status === 404)) {
        const reason = e instanceof Error ? e.message : String(e)
        throw new Error(t('Download fehlgeschlagen: {0} ({1})', task.url, reason), { cause: e })
      }
      await delay(400 * 2 ** attempt)
    }
  }
}

/** Führt fn für alle Elemente mit begrenzter Parallelität aus; der erste Fehler stoppt weitere Starts. */
export async function parallel<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0
  let failed = false
  const worker = async (): Promise<void> => {
    while (!failed && next < items.length) {
      const item = items[next++]!
      try {
        await fn(item)
      } catch (e) {
        failed = true
        throw e
      }
    }
  }
  const results = await Promise.allSettled(Array.from({ length: Math.min(limit, items.length) }, worker))
  const error = results.find((r) => r.status === 'rejected')
  if (error) throw error.reason
}

/** Prüft alle Dateien und lädt nur fehlende oder beschädigte neu. Gibt die Zahl geladener Dateien zurück. */
export async function downloadAll(
  tasks: DownloadTask[],
  opts: { signal?: AbortSignal; concurrency?: number; onProgress?: (p: DownloadProgress) => void } = {}
): Promise<number> {
  const unique = [...new Map(tasks.map((t) => [t.path, t])).values()]
  const missing: DownloadTask[] = []
  await parallel(unique, 32, async (task) => {
    opts.signal?.throwIfAborted()
    if (!(await isIntact(task))) missing.push(task)
  })
  const progress = { doneBytes: 0, totalBytes: missing.reduce((sum, t) => sum + (t.size ?? 0), 0) }
  opts.onProgress?.({ ...progress })
  await parallel(missing, opts.concurrency ?? 16, (task) =>
    downloadWithRetry(task, opts.signal, (n) => {
      progress.doneBytes += n
      opts.onProgress?.({ ...progress })
    })
  )
  return missing.length
}
