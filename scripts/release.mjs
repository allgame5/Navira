/**
 * Baut den Installer und veröffentlicht ihn als GitHub-Release.
 * Die Dateien landen zuerst in einem Entwurf, damit Launcher nie ein halb hochgeladenes Update finden.
 */
import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { version } = require('../package.json')
const { publish } = require('../electron-builder.config.cjs')
const fail = (message) => {
  console.error(`\nAbgebrochen: ${message}`)
  process.exit(1)
}
if (!publish) fail('In der package.json fehlt "repository".')

function findToken() {
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN
  try {
    return execSync('gh auth token', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return fail('Kein Zugang zu GitHub. Melde dich mit "gh auth login" an oder setze GH_TOKEN.')
  }
}

const token = findToken()
const api = `https://api.github.com/repos/${publish.owner}/${publish.repo}`
async function github(url, method = 'GET', body, type = 'application/json') {
  const res = await fetch(url, {
    method,
    body,
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'release-script', ...(body && { 'content-type': type }) }
  })
  if (!res.ok) throw new Error(`GitHub antwortet mit ${res.status}: ${(await res.text()).slice(0, 300)}`)
  return res.status === 204 ? null : res.json()
}

const tag = `v${version}`
const installer = `Navira-Launcher-Setup-${version}.exe`
// latest.yml zuletzt: Erst sie macht das Update für Launcher auffindbar.
const names = [installer, `${installer}.blockmap`, 'latest.yml']

try {
  const git = (command) => execSync(`git ${command}`).toString().trim()
  if (git('status --porcelain')) fail('Es gibt Änderungen, die noch nicht committet sind.')
  const commit = git('rev-parse HEAD')
  await github(`${api}/commits/${commit}`).catch(() => fail('Der aktuelle Commit ist noch nicht auf GitHub. Führe zuerst "git push" aus.'))

  let release = (await github(`${api}/releases?per_page=100`)).find((r) => r.tag_name === tag)
  if (release && !release.draft && names.every((n) => release.assets.some((a) => a.name === n))) {
    fail(`${tag} ist schon veröffentlicht. Erhöhe zuerst die Version.`)
  }

  execSync('npm run dist', { stdio: 'inherit' })
  const files = names.map((name) => ({ name, data: readFileSync(new URL(`../release/${name}`, import.meta.url)) }))
  const sha512 = createHash('sha512').update(files[0].data).digest('base64')
  if (!files[2].data.toString().includes(sha512)) fail('latest.yml passt nicht zum Installer.')

  const notes = readFileSync(new URL('../build/release-notes.md', import.meta.url), 'utf8')
  const meta = { tag_name: tag, name: version, body: notes, target_commitish: commit }
  release = release
    ? await github(`${api}/releases/${release.id}`, 'PATCH', JSON.stringify({ ...meta, draft: true }))
    : await github(`${api}/releases`, 'POST', JSON.stringify({ ...meta, draft: true }))

  // Reste eines abgebrochenen Versuchs ersetzen
  for (const old of release.assets) if (names.includes(old.name)) await github(old.url, 'DELETE')
  for (const { name, data } of files) {
    console.log(`Lade ${name} hoch (${(data.length / 1e6).toFixed(1)} MB) …`)
    const asset = await github(`${release.upload_url.split('{')[0]}?name=${encodeURIComponent(name)}`, 'POST', data, 'application/octet-stream')
    if (asset.size !== data.length) throw new Error(`${name} kam unvollständig an.`)
  }
  const done = await github(`${api}/releases/${release.id}`, 'PATCH', JSON.stringify({ draft: false, make_latest: 'true' }))
  console.log(`\nVeröffentlicht: ${done.html_url}`)
} catch (e) {
  fail(e.message)
}
