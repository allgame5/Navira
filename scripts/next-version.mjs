/**
 * Für die GitHub-Action: bestimmt die nächste Versionsnummer und den Changelog.
 * Die letzte Stelle zählt von selbst hoch. Steht in der package.json eine höhere Version, gilt diese.
 */
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { appendFileSync, readFileSync } from 'node:fs'

const NOTES = 'build/release-notes.md'
const parse = (v) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number)
const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]

export function nextVersion(packageVersion, tags) {
  const own = parse(packageVersion)
  if (!own) throw new Error(`Ungültige Version in der package.json: ${packageVersion}`)
  const last = tags.map(parse).filter(Boolean).sort(compare).at(-1)
  if (!last || compare(own, last) > 0) return own.join('.')
  return [last[0], last[1], last[2] + 1].join('.')
}

/** Ein neu geschriebener Changelog hat Vorrang, sonst zählen die Commit-Nachrichten seit dem letzten Release. */
export function releaseNotes(written, previous, commits) {
  if (written.trim() && written.trim() !== previous.trim()) return written.trim()
  const lines = [...new Set(commits.map((c) => c.trim()).filter((c) => c && !c.startsWith('Merge ')))]
  return lines.slice(0, 20).map((c) => `- ${c}`).join('\n') || '- Kleine Verbesserungen'
}

if (import.meta.main) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' })
  const tags = git('tag', '--list', 'v*').split('\n').filter(parse)
  const last = tags.sort((a, b) => compare(parse(a), parse(b))).at(-1)
  const version = nextVersion(JSON.parse(readFileSync('package.json', 'utf8')).version, tags)
  const previous = last ? git('show', `${last}:${NOTES}`) : ''
  const commits = last ? git('log', '--format=%s', `${last}..HEAD`).split('\n') : []
  const notes = releaseNotes(readFileSync(NOTES, 'utf8').replaceAll('\r', ''), previous.replaceAll('\r', ''), commits)
  console.log(`Letztes Release: ${last ?? 'keins'}\nNächste Version: ${version}\n\n${notes}`)
  if (process.env.GITHUB_OUTPUT) {
    const end = randomUUID()
    appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\nnotes<<${end}\n${notes}\n${end}\n`)
  }
}
