import { JsonStore } from '../core/store.ts'
import { fetchJson } from '../core/http.ts'
import { launcherLog } from '../core/log.ts'
import type { NewsItem } from '../../shared/types.ts'
import { mergeNews, minecraftNews, patchNotes, releaseNews, type GithubRelease, type MojangNews, type PatchNotes } from '../core/news-parse.ts'
import { t } from '../../shared/i18n.ts'

const MAX_AGE_MS = 30 * 60_000
const MOJANG = 'https://launchercontent.mojang.com/v2/'
/** Repositories, deren Releases als Neuigkeit erscheinen */
const PROJECTS: [repo: string, name: string][] = [
  ['Navira', 'Navira Launcher'], ['Navira_Client', 'Navira Client'], ['NaviraMENUS', 'Navira Menus'], ['NaviraSOCIALS', 'NaviraSocials']
]

interface Cache { at: number; items: NewsItem[] }
const store = new JsonStore<Cache>('news.json', () => ({ at: 0, items: [] }))
let loading: Promise<NewsItem[]> | null = null

/** Neuigkeiten von Navira und Minecraft. Ohne Internet bleiben die zuletzt geladenen. */
export function listNews(refresh = false): Promise<NewsItem[]> {
  const cached = store.get()
  if (!refresh && cached.items.length && Date.now() - cached.at < MAX_AGE_MS) return Promise.resolve(cached.items)
  return (loading ??= load(cached.items).finally(() => (loading = null)))
}

async function load(old: NewsItem[]): Promise<NewsItem[]> {
  const sources: [prefix: string, work: () => Promise<NewsItem[]>][] = [
    ['news:', async () => minecraftNews(await fetchJson<MojangNews>(`${MOJANG}news.json`))],
    ['patch:', async () => patchNotes(await fetchJson<PatchNotes>(`${MOJANG}javaPatchNotes.json`))],
    ...PROJECTS.map(([repo, name]): [string, () => Promise<NewsItem[]>] => [
      `${repo}:`,
      async () => releaseNews(repo, name, await fetchJson<GithubRelease[]>(`https://api.github.com/repos/allgame5/${repo}/releases?per_page=6`))
    ])
  ]
  let failed = 0
  const lists = await Promise.all(sources.map(async ([prefix, work]) => {
    try {
      return await work()
    } catch (e) {
      failed++
      launcherLog('INFO', t('News nicht geladen: {0}', (e as Error).message))
      return old.filter((n) => n.id.startsWith(prefix))
    }
  }))
  const items = mergeNews(lists)
  if (!items.length) throw new Error(t('Keine Verbindung zu den News. Prüfe deine Internetverbindung.'))
  store.set({ at: failed === sources.length ? 0 : Date.now(), items })
  return items
}
