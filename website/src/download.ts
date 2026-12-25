const REPO = 'allgame5/Navira'
export const REPO_URL = `https://github.com/${REPO}`
export const RELEASES_URL = `${REPO_URL}/releases`
export const LATEST_URL = `${RELEASES_URL}/latest`

interface Release { tag_name: string; assets: { name: string; browser_download_url: string }[] }

/** Fragt GitHub erst beim Klick nach dem neuesten Installer. */
export async function latestInstaller(): Promise<{ url: string; version: string }> {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { signal: AbortSignal.timeout(5000) })
  if (!res.ok) throw new Error(`GitHub antwortet mit ${res.status}`)
  const release = (await res.json()) as Release
  const installer = release.assets.find((a) => a.name.endsWith('.exe'))
  if (!installer) throw new Error('Kein Installer im Release')
  return { url: installer.browser_download_url, version: release.tag_name.replace(/^v/, '') }
}
