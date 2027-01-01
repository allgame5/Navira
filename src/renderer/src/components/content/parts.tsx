import { Package } from 'lucide-react'
import { useState } from 'react'
import Markdown from 'react-markdown'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize from 'rehype-sanitize'
import remarkGfm from 'remark-gfm'
import { t } from '../../../../shared/i18n.ts'
import type { VersionType } from '../../../../shared/types.ts'
import { api } from '../../store.ts'
import { CATEGORY_LABELS, VERSION_LABELS } from './labels.ts'

export function ProjectIcon({ url, className = 'size-14' }: { url: string | null; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null)
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden rounded-lg bg-white/8 text-muted ${className}`}>
      {url && broken !== url ? <img src={url} alt="" loading="lazy" className="size-full object-cover" onError={() => setBroken(url)} /> : <Package size={22} />}
    </span>
  )
}

/** Kategorien ohne Namen sind Loader oder neu bei Modrinth und bleiben weg. */
export const Tags = ({ categories, max = 3 }: { categories: string[]; max?: number }) => (
  <>
    {categories.filter((c) => CATEGORY_LABELS[c]).slice(0, max).map((c) => (
      <span key={c} className="rounded-md bg-white/8 px-1.5 py-0.5 text-xs whitespace-nowrap text-ink/80">{t(CATEGORY_LABELS[c]!)}</span>
    ))}
  </>
)

export const VersionBadge = ({ type }: { type: VersionType }) =>
  type === 'release' ? null : <span className="rounded-md bg-warn/15 px-1.5 py-0.5 text-xs font-semibold text-warn">{t(VERSION_LABELS[type])}</span>

const isHttps = (url: string | undefined): url is string => !!url && URL.canParse(url) && new URL(url).protocol === 'https:'

/** Texte von Modrinth. HTML darin wird bereinigt, Bilder kommen nur von Modrinth, Links öffnen sich im Browser. */
export function RichText({ text }: { text: string }) {
  return (
    <div className="rich select-text">
      <Markdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw, rehypeSanitize]}
        components={{
          a: ({ href, children }) => isHttps(href)
            ? <a href={href} onClick={(e) => { e.preventDefault(); void api.openExternal(href) }}>{children}</a>
            : <span>{children}</span>,
          img: ({ src, alt }) => typeof src === 'string' && isHttps(src) && new URL(src).host === 'cdn.modrinth.com'
            ? <img src={src} alt={alt ?? ''} loading="lazy" />
            : <span>{alt}</span>
        }}
      >
        {text}
      </Markdown>
    </div>
  )
}
