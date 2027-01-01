import { join } from 'node:path'
import { rmSync } from 'node:fs'
import { APP_NAME } from '../../shared/brand.ts'
import { connectDiscord, type DiscordConnection } from '../core/discord-ipc.ts'
import { launcherLog } from '../core/log.ts'
import { buildActivity, type Activity } from '../core/presence.ts'
import { DISCORD_APP_ID, DISCORD_LARGE_IMAGE } from './discord-config.ts'
import { currentPlay } from './game.ts'
import { listProfiles } from './profiles.ts'
import { replaceFile, sharedDir } from '../naviracore/shared-folder.ts'
import type { Settings } from '../../shared/types.ts'
import { getSettings, updateSettings } from './settings.ts'
import { t } from '../../shared/i18n.ts'

const RETRY_MS = 20_000
/** Fasst schnelle Wechsel zusammen, denn Discord nimmt nur wenige Änderungen pro Minute an. */
const SETTLE_MS = 1000

let connection: DiscordConnection | null = null
let connecting = false
let retry: NodeJS.Timeout | null = null
let settle: NodeJS.Timeout | null = null
let sent = ''

function currentActivity(): Activity {
  const { activeProfileId } = getSettings()
  const profile = listProfiles().find((p) => p.id === activeProfileId)
  return buildActivity(currentPlay(), profile?.name ?? null, DISCORD_LARGE_IMAGE, APP_NAME)
}

/** Bringt den Discord-Status auf den aktuellen Stand. Darf jederzeit und beliebig oft aufgerufen werden. */
export function syncDiscord(): void {
  if (!getSettings().discordPresence) return disconnect()
  if (!connection) return void connect()
  settle ??= setTimeout(() => {
    settle = null
    push()
  }, SETTLE_MS)
}

function push(): void {
  const activity = currentActivity()
  const key = JSON.stringify(activity)
  if (!connection || key === sent) return
  sent = key
  connection.setActivity(activity)
}

async function connect(): Promise<void> {
  if (connecting || retry) return
  connecting = true
  const next = await connectDiscord(DISCORD_APP_ID, () => {
    connection = null
    scheduleRetry()
  })
  connecting = false
  if (!getSettings().discordPresence) return next?.close()
  if (!next) return scheduleRetry()
  connection = next
  // Name und Bild können sich in Discord geändert haben.
  if (next.user && next.user.id === getSettings().discordUser?.id) remember(next.user)
  sent = ''
  launcherLog('INFO', t('Mit Discord verbunden'))
  push()
}

/** Steht auch im gemeinsamen Ordner, damit die Mods es im Spiel zeigen können. */
function remember(discordUser: Settings['discordUser']): Settings {
  const file = join(sharedDir(), 'discord.json')
  if (discordUser) replaceFile(file, JSON.stringify(discordUser))
  else rmSync(file, { force: true })
  return updateSettings({ discordUser })
}

/** Verknüpft das Konto, das in Discord auf diesem PC angemeldet ist. */
export async function linkDiscord(): Promise<Settings> {
  if (connection?.user) return remember(connection.user)
  const probe = await connectDiscord(DISCORD_APP_ID, () => {})
  const user = probe?.user
  probe?.close()
  if (!user) throw new Error(t('Discord läuft nicht oder du bist dort nicht angemeldet. Öffne Discord auf diesem PC und versuche es noch einmal.'))
  return remember(user)
}

export const unlinkDiscord = (): Settings => remember(null)

/** Discord ist nicht da oder wurde beendet: später still erneut versuchen. */
function scheduleRetry(): void {
  if (!getSettings().discordPresence) return
  retry ??= setTimeout(() => {
    retry = null
    void connect()
  }, RETRY_MS)
}

function disconnect(): void {
  if (retry) clearTimeout(retry)
  if (settle) clearTimeout(settle)
  retry = settle = null
  connection?.setActivity(null)
  connection?.close()
  connection = null
}
