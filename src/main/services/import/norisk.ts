import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { cleanArgs, found, isDir, isGameDir, loaderOf, readDatabase, readJson, time, type Found, type Json } from './common.ts'

const LAUNCHER = 'NoRisk Client'

const jars = (dir: string): string[] => {
  try {
    return readdirSync(dir).filter((f) => /\.jar(\.disabled)?$/i.test(f)).map((f) => join(dir, f))
  } catch {
    return []
  }
}

const isOld = (mc: string): boolean => /^1\.(\d+)/.test(mc) && Number(/^1\.(\d+)/.exec(mc)![1]) < 13

/** Profile in einer Gruppe teilen sich auf Wunsch einen Ordner, die von NoRisk selbst immer „new“ oder „legacy“. */
function folderOf(profiles: string, p: Json): string {
  const group = String(p.group_name ?? p.group ?? '').toLowerCase()
  if (!p.use_shared_minecraft_folder || !group || group === 'server' || group === 'modpacks') return join(profiles, ...String(p.path).split('/').filter((x) => x && x !== '..'))
  return ['nrc', 'noriskclient', 'norisk client'].includes(group) ? join(profiles, 'noriskclient', isOld(p.game_version) ? 'legacy' : 'new') : join(profiles, 'groups', group.replace(/[\\/:*?"<>|]/g, ''))
}

/**
 * Beim Start legt NoRisk alle Mods in einen Ordner je Profil, auch seine eigenen. Die laufen nur mit dem NoRisk Launcher.
 * Mitgenommen werden deshalb nur die, die der Nutzer selbst eingetragen oder abgelegt hat.
 */
function modsOf(dir: string, p: Json, own: ReadonlySet<string>): string[] {
  const loader = loaderOf(String(p.loader))
  if (loader === 'vanilla') return []
  const id = String(p.id).replaceAll('-', '')
  const folder = `nrc-${p.game_version}-${loader}`
  const started = [`${folder}-${id.slice(0, 2)}${id.slice(-2)}`, folder].map((f) => join(dir, 'mods', f)).find(isDir)
  const chosen = started ? jars(started).filter((f) => own.has(f.slice(started.length + 1).replace(/\.disabled$/, '').toLowerCase())) : []
  const all = [...jars(join(dir, 'mods')), ...jars(join(dir, 'custom_mods')), ...chosen]
  return [...new Map(all.map((f) => [f.slice(Math.max(f.lastIndexOf('/'), f.lastIndexOf('\\')) + 1).toLowerCase(), f])).values()]
}

function toFound(profiles: string, p: Json, own: ReadonlySet<string>): Found[] {
  if (typeof p.game_version !== 'string') return []
  const dir = folderOf(profiles, p)
  if (!isGameDir(dir)) return []
  const settings = (typeof p.settings === 'string' ? JSON.parse(p.settings) : p.settings) as Json | null
  const loader = loaderOf(String(p.loader))
  return [found(LAUNCHER, { name: p.name || p.game_version, dir, mcVersion: p.game_version, loader, loaderVersion: loader === 'vanilla' ? null : (p.loader_version ?? null) }, {
    modFiles: modsOf(dir, p, own), ramMb: Number(settings?.memory?.max) || null, jvmArgs: cleanArgs(settings?.custom_jvm_args), lastPlayed: time(p.last_played), playTimeSec: Number(p.playtime_seconds) || 0
  })]
}

/** Die mitgelieferten Versionen führt NoRisk nicht als Profil. Der Ordner mit ihren Mods verrät, womit gespielt wurde. */
function builtIn(profiles: string, known: Found[]): Found[] {
  return ['new', 'legacy'].map((f) => join(profiles, 'noriskclient', f)).filter(isGameDir).flatMap((dir) => {
    let folders: string[] = []
    try {
      folders = readdirSync(join(dir, 'mods'))
    } catch { /* noch nie gestartet */ }
    const versions = new Map(folders.flatMap((f) => { const m = /^nrc-(.+?)-(fabric|forge|neoforge)(-\w{4})?$/.exec(f); return m ? [[`${m[1]} ${m[2]}`, m] as const] : [] }))
    return [...versions.values()].filter((m) => !known.some((k) => k.dir === dir && k.mcVersion === m[1] && k.loader === m[2])).map((m) =>
      found(LAUNCHER, { name: `NoRisk ${m[1]}`, dir, mcVersion: m[1]!, loader: loaderOf(m[2]!), loaderVersion: null }, { modFiles: jars(join(dir, 'mods')) }))
  })
}

const nameOf = (m: Json): string => String(m.file_name_override || m.file_name || m.source?.file_name || '').toLowerCase()

/** root = Ordner „NoRiskClientV3“ */
export async function norisk(root: string): Promise<Found[]> {
  const custom = readJson(root, 'launcher_config.json')?.custom_game_directory as string | undefined
  const profiles = [custom && join(custom, 'profiles'), join(root, 'data', 'profiles'), join(root, 'profiles')].find((d): d is string => !!d && isDir(d))
  if (!profiles) return []
  // Seit 2026 liegen die Profile in einer Datenbank, vorher in einer JSON-Datei.
  const file = [join(root, 'meta', 'app.db'), ...(custom ? [join(custom, 'app.db')] : [])].find(existsSync)
  const listed = (file && await readDatabase(file, (db) => !db.has('profiles') ? [] : db.rows('SELECT * FROM profiles').flatMap((p) =>
    toFound(profiles, p, new Set(db.rows('SELECT file_name, file_name_override FROM profile_mods WHERE profile_id = ?', String(p.id)).map(nameOf)))))) ||
    [root, join(root, 'data')].flatMap((d) => { const o = readJson(d, 'profiles.json'); return (Array.isArray(o) ? o : ((o?.profiles as Json[] | undefined) ?? [])) as Json[] })
      .flatMap((p) => toFound(profiles, p, new Set(((p.mods as Json[] | undefined) ?? []).map(nameOf))))
  return [...listed, ...builtIn(profiles, listed)]
}
