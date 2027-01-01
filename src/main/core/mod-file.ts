import { strFromU8, unzipSync } from 'fflate'

export interface FileInfo {
  title: string
  description: string
  version: string
}

/** Farbcodes von Minecraft und Zeilenumbrüche haben in einer Zeile nichts verloren. */
const clean = (value: unknown): string => (typeof value === 'string' ? value.replace(/§./g, '').replace(/\s+/g, ' ').trim() : '')

/** Manche Mods schreiben echte Zeilenumbrüche in ihre Texte, das ist kein gültiges JSON. */
const parse = (text: string): any => JSON.parse(text.replace(/^\uFEFF/, '').replace(/[\u0000-\u001f]/g, ' '))

const toml = (text: string, key: string): string =>
  clean(new RegExp(`^\\s*${key}\\s*=\\s*(?:'''([\\s\\S]*?)'''|"""([\\s\\S]*?)"""|"((?:[^"\\\\\\n]|\\\\.)*)"|'([^'\\n]*)')`, 'm').exec(text)?.slice(1).find((x) => x !== undefined))

/** Text aus einer Textkomponente von Minecraft */
const component = (c: any): string =>
  typeof c === 'string' ? c : Array.isArray(c) ? c.map(component).join('') : c ? `${c.text ?? c.fallback ?? ''}${component(c.extra)}` : ''

const READERS: Record<string, (text: string) => FileInfo> = {
  'fabric.mod.json': (text) => {
    const m = parse(text)
    return { title: clean(m.name ?? m.id), description: clean(m.description), version: clean(m.version) }
  },
  'quilt.mod.json': (text) => {
    const m = parse(text).quilt_loader
    return { title: clean(m.metadata?.name ?? m.id), description: clean(m.metadata?.description), version: clean(m.version) }
  },
  'META-INF/neoforge.mods.toml': (text) => ({ title: toml(text, 'displayName'), description: toml(text, 'description'), version: toml(text, 'version') }),
  'META-INF/mods.toml': (text) => ({ title: toml(text, 'displayName'), description: toml(text, 'description'), version: toml(text, 'version') }),
  'mcmod.info': (text) => {
    const o = parse(text)
    const m = (Array.isArray(o) ? o : o.modList)[0]
    return { title: clean(m.name), description: clean(m.description), version: clean(m.version) }
  },
  'pack.mcmeta': (text) => ({ title: '', description: clean(component(parse(text).pack?.description)), version: '' })
}

/** Liest Name und Beschreibung aus der Datei selbst, für alles, was nicht von Modrinth kommt. */
export function readFileInfo(data: Uint8Array): FileInfo {
  try {
    const files = unzipSync(data, { filter: (f) => f.name in READERS && f.originalSize < 1e6 })
    for (const [name, read] of Object.entries(READERS)) {
      if (!files[name]) continue
      const info = read(strFromU8(files[name]))
      // Platzhalter wie ${file.jarVersion} füllt erst der Loader aus.
      return { ...info, version: info.version.includes('${') ? '' : info.version }
    }
  } catch {
    // Beschädigt oder in einem unbekannten Format: dann bleibt nur der Dateiname.
  }
  return { title: '', description: '', version: '' }
}
