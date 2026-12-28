import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { CrashReport, Profile } from '../../shared/types.ts'
import { gameDirOf, listProfiles } from './profiles.ts'
import { t } from '../../shared/i18n.ts'

async function crashesOf(profile: Profile): Promise<CrashReport[]> {
  const dir = gameDirOf(profile)
  const reports = join(dir, 'crash-reports')
  const files = [
    ...(await readdir(reports).catch(() => [])).filter((f) => f.endsWith('.txt')).map((f) => join(reports, f)),
    ...(await readdir(dir).catch(() => [])).filter((f) => /^hs_err_pid\d+\.log$/.test(f)).map((f) => join(dir, f))
  ]
  return Promise.all(
    files.map(async (path) => {
      const [info, text] = await Promise.all([stat(path), readFile(path, 'utf8')])
      return {
        path,
        file: path.split(/[\\/]/).pop()!,
        profileId: profile.id,
        profileName: profile.name,
        time: info.mtimeMs,
        title:
          /^Description: (.+)$/m.exec(text)?.[1]?.trim() ??
          (path.endsWith('.log') ? t('Java ist abgestürzt (JVM-Fehlerbericht)') : t('Absturzbericht'))
      }
    })
  )
}

export const listCrashes = async (): Promise<CrashReport[]> =>
  (await Promise.all(listProfiles().map(crashesOf))).flat().sort((a, b) => b.time - a.time)

export async function readCrash(path: string): Promise<string> {
  // Nur Dateien ausliefern, die auch in der Liste stehen, sonst könnte das UI beliebige Dateien lesen.
  if (!(await listCrashes()).some((c) => c.path === path)) throw new Error(t('Diesen Bericht gibt es nicht mehr.'))
  return readFile(path, 'utf8')
}
