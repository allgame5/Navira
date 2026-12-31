import { existsSync, readFileSync } from 'node:fs'
import { copyFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join } from 'node:path'
import type { Loader } from '../../../shared/types.ts'
import { cleanArgs, found, installedVersion, isDir, loaderOf, parseVersionId, readIni, readJson, subfolders, time, type Found, type Json } from './common.ts'

// ---------------------------------------------------------------- Prism, PolyMC und MultiMC

const COMPONENTS: Record<string, Loader> = {
  'net.fabricmc.fabric-loader': 'fabric', 'org.quiltmc.quilt-loader': 'quilt', 'net.minecraftforge': 'forge', 'net.neoforged': 'neoforge', 'net.neoforged.neoforge': 'neoforge'
}

export function prism(dir: string, launcher = 'Prism Launcher'): Found | null {
  const components = readJson(dir, 'mmc-pack.json')?.components as Json[] | undefined
  const mcVersion = components?.find((c) => c.uid === 'net.minecraft')?.version
  if (!components || !mcVersion) return null
  const mod = components.find((c) => c.uid in COMPONENTS)
  let cfg: Record<string, string> = {}
  try {
    cfg = readIni(readFileSync(join(dir, 'instance.cfg'), 'utf8'))
  } catch { /* der Name kommt dann vom Ordner */ }
  const gameDir = [join(dir, 'minecraft'), join(dir, '.minecraft')].find(isDir)
  if (!gameDir) return null
  return found(launcher, {
    name: cfg.name || basename(dir), dir: gameDir, mcVersion, loader: mod ? COMPONENTS[mod.uid]! : 'vanilla', loaderVersion: mod?.version ?? null
  }, {
    ramMb: cfg.OverrideMemory === 'true' ? Number(cfg.MaxMemAlloc) || null : null,
    jvmArgs: cfg.OverrideJavaArgs === 'true' ? cleanArgs(cfg.JvmArgs) : '',
    lastPlayed: time(cfg.lastLaunchTime),
    playTimeSec: Number(cfg.totalTimePlayed) || 0
  })
}

export function prismRoot(root: string, launcher: string): Found[] {
  const cfg = ['prismlauncher.cfg', 'polymc.cfg', 'multimc.cfg'].map((f) => join(root, f)).find(existsSync)
  const custom = cfg ? readIni(readFileSync(cfg, 'utf8')).InstanceDir : undefined
  const dir = custom ? (isAbsolute(custom) ? custom : join(root, custom)) : join(root, 'instances')
  return subfolders(dir).flatMap((d) => prism(d, launcher) ?? [])
}

// ---------------------------------------------------------------- CurseForge

export function curseforge(dir: string): Found | null {
  const o = readJson(dir, 'minecraftinstance.json')
  const mcVersion = o?.gameVersion || o?.baseModLoader?.minecraftVersion
  if (!o || !mcVersion) return null
  const id = String(o.baseModLoader?.name ?? '')
  const loader = loaderOf(id)
  // „forge-47.2.0“, „neoforge-21.1.95“, „fabric-0.16.9-1.21.4“
  const version = id.replace(/^[a-z]+-/i, '').replace(`-${mcVersion}`, '')
  return found('CurseForge', { name: o.name || basename(dir), dir, mcVersion, loader, loaderVersion: loader === 'vanilla' ? null : version || null }, {
    ramMb: o.isMemoryOverride ? Number(o.allocatedMemory) || null : null, lastPlayed: time(o.lastPlayed)
  })
}

// ---------------------------------------------------------------- ATLauncher

export function atlauncher(dir: string): Found | null {
  const o = readJson(dir, 'instance.json')
  if (!o?.launcher || typeof o.id !== 'string') return null
  const { name, loaderVersion: l, maximumMemory, javaArguments } = o.launcher as Json
  const loader = loaderOf(String(l?.type ?? ''))
  return found('ATLauncher', { name: name || basename(dir), dir, mcVersion: o.id, loader, loaderVersion: loader === 'vanilla' ? null : (l?.version ?? null) }, {
    ramMb: Number(maximumMemory) || null, jvmArgs: cleanArgs(javaArguments), lastPlayed: time(o.launcher.lastPlayed)
  })
}

// ---------------------------------------------------------------- Modrinth App

/** Die App speichert ihre Instanzen in einer SQLite-Datenbank. Gelesen wird eine Kopie, denn die App kann gerade offen sein. */
export async function modrinth(root: string): Promise<Found[]> {
  const db = join(root, 'app.db')
  const sqlite = process.getBuiltinModule('node:sqlite')
  if (!existsSync(db) || !sqlite) return []
  const temp = await mkdtemp(join(tmpdir(), 'navira-import-'))
  try {
    for (const end of ['', '-wal']) if (existsSync(db + end)) await copyFile(db + end, join(temp, `app.db${end}`))
    const data = new sqlite.DatabaseSync(join(temp, 'app.db'))
    try {
      const has = (table: string): boolean => !!data.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table)
      // Seit Ende 2026 stehen Version und Loader in einer eigenen Tabelle.
      const sql = has('instances')
        ? `SELECT i.path, i.name, s.game_version AS mc, s.loader, s.loader_version AS version, i.last_played AS last, i.submitted_time_played + i.recent_time_played AS played
           FROM instances i JOIN instance_content_sets s ON s.id = i.applied_content_set_id`
        : `SELECT path, name, game_version AS mc, mod_loader AS loader, mod_loader_version AS version, last_played AS last, submitted_time_played + recent_time_played AS played FROM profiles`
      let home = root
      try {
        home = String((data.prepare('SELECT custom_dir FROM settings').get() as Json | undefined)?.custom_dir || root)
      } catch { /* ältere Versionen kennen keinen eigenen Ordner */ }
      return (data.prepare(sql).all() as Json[]).flatMap((r) => {
        const dir = join(home, 'profiles', r.path)
        if (!isDir(dir)) return []
        const loader = loaderOf(String(r.loader))
        return found('Modrinth App', { name: r.name, dir, mcVersion: r.mc, loader, loaderVersion: loader === 'vanilla' ? null : r.version }, { lastPlayed: time(r.last), playTimeSec: Number(r.played) || 0 })
      })
    } finally {
      data.close()
    }
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}

// ---------------------------------------------------------------- Minecraft Launcher von Mojang

const NAMES: Record<string, string> = { 'latest-release': 'Latest Release', 'latest-snapshot': 'Latest Snapshot' }

/** Auch SKLauncher, PojavLauncher und andere führen ihre Installationen in dieser Datei. */
export function official(root: string, latest: string | null, launcher = 'Minecraft Launcher'): Found[] {
  const files = ['launcher_profiles.json', 'launcher_profiles_microsoft_store.json'].map((f) => readJson(root, f)?.profiles as Record<string, Json> | undefined)
  const profiles = Object.assign({}, ...files) as Record<string, Json>
  return Object.values(profiles).flatMap((p) => {
    const lastPlayed = time(p.lastUsed)
    // Die Standardprofile gibt es immer, auch wenn nie jemand damit gespielt hat.
    if (!lastPlayed && String(p.type).startsWith('latest')) return []
    const id = String(p.lastVersionId ?? '')
    const version = id === 'latest-release' ? (latest ? parseVersionId(latest) : null) : installedVersion(root, id)
    const own = String(p.gameDir ?? '').replace(/^pojav:\/\//, './')
    // PojavLauncher zählt vom Ordner über .minecraft.
    const dir = !own ? root : isAbsolute(own) ? own : join(dirname(root), own)
    return version && isDir(dir) ? found(launcher, { name: p.name || NAMES[p.type] || id, dir, ...version }, { lastPlayed }) : []
  })
}
