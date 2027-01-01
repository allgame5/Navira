import type { NewsItem } from '../../shared/types.ts'

const IMAGES = 'https://launchercontent.mojang.com'
const MAX_ITEMS = 60

export interface MojangNews {
  entries: { id: string; title: string; category: string; date: string; text: string; newsPageImage?: { url: string }; playPageImage?: { url: string }; readMoreLink?: string }[]
}
export interface PatchNotes {
  entries: { id: string; title: string; type: string; date: string; shortText?: string; image?: { url: string } }[]
}
export interface GithubRelease { id: number; name: string | null; tag_name: string; body: string | null; html_url: string; published_at: string | null; draft: boolean; prerelease: boolean }

const image = (path: string | undefined): string | null => (path ? new URL(path, IMAGES).href : null)
const httpsOnly = (url: string | undefined): string | null => (url?.startsWith('https://') ? url : null)

/** Nur, was die Java Edition betrifft. Der Rest ist Werbung für andere Ausgaben. */
export const minecraftNews = ({ entries }: MojangNews): NewsItem[] =>
  entries
    .filter((e) => /java/i.test(e.category))
    .map((e) => ({
      id: `news:${e.id}`, source: 'minecraft', label: 'Minecraft', title: e.title, text: e.text ?? '', date: new Date(e.date).toISOString(),
      image: image(e.newsPageImage?.url ?? e.playPageImage?.url), url: httpsOnly(e.readMoreLink)
    }))

export const patchNotes = ({ entries }: PatchNotes): NewsItem[] =>
  entries.slice(0, 25).map((e) => ({
    id: `patch:${e.id}`, source: e.type === 'release' ? 'minecraft' : 'snapshot', label: e.type === 'release' ? 'Minecraft' : 'Snapshot',
    title: e.title, text: plain(e.shortText ?? ''), date: new Date(e.date).toISOString(), image: image(e.image?.url),
    url: 'https://www.minecraft.net/en-us/article'
  }))

export const releaseNews = (repo: string, name: string, releases: GithubRelease[]): NewsItem[] =>
  releases
    .filter((r) => !r.draft && !r.prerelease && r.published_at)
    .map((r) => ({
      id: `${repo}:${r.id}`, source: 'navira', label: 'Navira', title: `${name} ${r.tag_name.replace(/^v/, '')}`, text: plain(r.body ?? ''),
      date: r.published_at!, image: null, url: r.html_url
    }))

/** Aus Markdown oder HTML werden ein paar Sätze für die Karte. */
export function plain(text: string): string {
  const clean = text
    .replace(/```[\s\S]*?```/g, ' ').replace(/<[^>]*>/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+.*$/gm, ' ').replace(/^\s*[-*]\s+/gm, '• ').replace(/[*_`]{1,3}/g, '').replace(/&amp;/g, '&').replace(/&(nbsp|#160);/g, ' ')
    .replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim()
  return clean.length > 420 ? `${clean.slice(0, 419).trimEnd()}…` : clean
}

export const mergeNews = (lists: NewsItem[][]): NewsItem[] =>
  lists.flat().filter((n) => !Number.isNaN(Date.parse(n.date))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, MAX_ITEMS)
