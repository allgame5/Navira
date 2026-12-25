import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// "Local State" enthält den Schlüssel für die verschlüsselten Accounts. "config" kommt zuletzt:
// Erst danach gilt der Umzug als erledigt, ein abgebrochener wird also beim nächsten Start fortgesetzt.
const ENTRIES = ['minecraft', 'instances', 'images', 'cache', 'Local State', 'config']

/** Übernimmt die Daten aus dem Ordner eines früheren Launcher-Namens. */
export function migrateData(oldDir: string, newDir: string): boolean {
  if (!existsSync(join(oldDir, 'config')) || existsSync(join(newDir, 'config'))) return false
  mkdirSync(newDir, { recursive: true })
  // Gespeicherte Pfade (z. B. zur Java-Laufzeit) zeigen noch auf den alten Ordner.
  const escaped = (dir: string): string => JSON.stringify(dir).slice(1, -1)
  for (const name of ['settings.json', 'profiles.json']) {
    const file = join(oldDir, 'config', name)
    if (existsSync(file)) writeFileSync(file, readFileSync(file, 'utf8').replaceAll(escaped(oldDir), escaped(newDir)))
  }
  for (const entry of ENTRIES) {
    if (existsSync(join(oldDir, entry))) renameSync(join(oldDir, entry), join(newDir, entry))
  }
  return true
}
