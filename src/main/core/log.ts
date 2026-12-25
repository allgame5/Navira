import type { LogLevel, LogLine } from '../../shared/types.ts'

const MAX_LINES = 5000
const LEVELS = new Set<string>(['DEBUG', 'INFO', 'WARN', 'ERROR', 'FATAL'])

type Entry = Omit<LogLine, 'id' | 'time'> & { time?: number }

let nextId = 1
let lines: LogLine[] = []
let pending: LogLine[] = []
let timer: NodeJS.Timeout | null = null
let sink: (batch: LogLine[]) => void = () => {}
const secrets = new Set<string>()

/** Tokens, die nie in einem Log auftauchen dürfen. */
export function addSecret(value: string): void {
  if (value.length > 8) secrets.add(value)
}

const redact = (text: string): string => {
  for (const s of secrets) text = text.replaceAll(s, '***')
  return text
}

export function setLogSink(fn: (batch: LogLine[]) => void): void {
  sink = fn
}

export function log(entry: Entry): void {
  const line: LogLine = { time: Date.now(), ...entry, id: nextId++, text: redact(entry.text) }
  lines.push(line)
  if (lines.length > MAX_LINES * 1.2) lines = lines.slice(-MAX_LINES)
  pending.push(line)
  // Gebündelt senden: Minecraft kann tausende Zeilen pro Sekunde ausgeben.
  timer ??= setTimeout(() => {
    timer = null
    const batch = pending
    pending = []
    sink(batch)
  }, 100)
}

export const launcherLog = (level: LogLevel, text: string): void =>
  log({ level, text, source: 'Launcher', profileId: null })

export const getLogs = (): LogLine[] => lines
export function clearLogs(): void {
  lines = []
  pending = []
}

const attr = (tag: string, name: string): string | undefined => new RegExp(`${name}="([^"]*)"`).exec(tag)?.[1]

const cdata = (block: string, tag: string): string | undefined => {
  const body = new RegExp(`<log4j:${tag}>([\\s\\S]*?)</log4j:${tag}>`).exec(block)?.[1]
  return body?.trim().replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, '').replaceAll(']]>]]&gt;<![CDATA[', ']]>')
}

/** Wandelt die Ausgabe von Minecraft (Log4j-XML oder reiner Text) in Logzeilen um. */
export function createLogParser(emit: (e: Omit<Entry, 'profileId'>) => void, fallback: LogLevel = 'INFO') {
  let buffer = ''
  let block: string[] | null = null

  const plain = (text: string): void => {
    if (!text.trim()) return
    const level = /[/ [](DEBUG|INFO|WARN|ERROR|FATAL)\]/.exec(text)?.[1] as LogLevel | undefined
    emit({ level: level ?? fallback, source: 'Spiel', text })
  }

  const line = (text: string): void => {
    if (!block && text.trimStart().startsWith('<log4j:Event ')) block = []
    if (!block) return plain(text)
    block.push(text)
    if (!text.includes('</log4j:Event>')) return
    const xml = block.join('\n')
    block = null
    const level = attr(xml, 'level') ?? 'INFO'
    const message = cdata(xml, 'Message') ?? ''
    const throwable = cdata(xml, 'Throwable')
    emit({
      time: Number(attr(xml, 'timestamp')) || Date.now(),
      level: LEVELS.has(level) ? (level as LogLevel) : 'INFO',
      source: attr(xml, 'thread') ?? 'Spiel',
      text: throwable ? `${message}\n${throwable}` : message
    })
  }

  return {
    push(chunk: string): void {
      buffer += chunk
      const parts = buffer.split(/\r?\n/)
      buffer = parts.pop()!
      parts.forEach(line)
    },
    end(): void {
      if (buffer) line(buffer)
      if (block) block.forEach(plain)
      buffer = ''
      block = null
    }
  }
}
