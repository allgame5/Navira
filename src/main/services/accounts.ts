import { safeStorage, shell } from 'electron'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Account, LoginPhase } from '../../shared/types.ts'
import { paths } from '../core/paths.ts'
import { addSecret, launcherLog } from '../core/log.ts'
import { loginInteractive, ReauthRequired, refreshAccount, type StoredAccount } from './auth.ts'
import { t } from '../../shared/i18n.ts'

const REFRESH_BEFORE_MS = 10 * 60_000

interface Vault {
  active: string | null
  accounts: StoredAccount[]
}

let vault: Vault | null = null
let loginAbort: AbortController | null = null
let onChange: (accounts: Account[]) => void = () => {}
const refreshing = new Map<string, Promise<StoredAccount>>()

export const setAccountListener = (fn: typeof onChange): void => void (onChange = fn)

const file = (): string => join(paths.config, 'accounts.bin')

/** Verschlüsselt über das Betriebssystem (Windows: DPAPI, macOS: Schlüsselbund). */
function load(): Vault {
  if (vault) return vault
  try {
    vault = JSON.parse(safeStorage.decryptString(readFileSync(file()))) as Vault
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
      launcherLog('WARN', t('Gespeicherte Anmeldung ist nicht lesbar. Bitte melde dich neu an.'))
    }
    vault = { active: null, accounts: [] }
  }
  vault.accounts.forEach(protect)
  return vault
}

const protect = (a: StoredAccount): void => {
  addSecret(a.accessToken)
  addSecret(a.refreshToken)
}

function save(next: Vault): void {
  vault = next
  next.accounts.forEach(protect)
  if (safeStorage.isEncryptionAvailable()) {
    writeFileSync(`${file()}.tmp`, safeStorage.encryptString(JSON.stringify(next)))
    renameSync(`${file()}.tmp`, file())
  } else {
    launcherLog('WARN', t('Kein sicherer Schlüsselspeicher vorhanden: Die Anmeldung gilt nur bis zum Beenden.'))
  }
  onChange(listAccounts())
}

export function listAccounts(): Account[] {
  const { active, accounts } = load()
  return accounts.map(({ uuid, name, skinUrl, loginError = null }) => ({ uuid, name, skinUrl, loginError, active: uuid === active }))
}

export async function login(clientId: string, onPhase: (p: LoginPhase) => void): Promise<Account> {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(clientId)) {
    throw new Error(t('Es fehlt eine gültige Microsoft-Client-ID. Trage sie unter „Client-ID einrichten“ ein.'))
  }
  loginAbort?.abort()
  const abort = (loginAbort = new AbortController())
  onPhase('browser')
  const account = await loginInteractive(clientId, (url) => shell.openExternal(url), abort.signal, () => onPhase('finishing'))
  save({ active: account.uuid, accounts: [...load().accounts.filter((a) => a.uuid !== account.uuid), account] })
  launcherLog('INFO', t('Angemeldet als {0}', account.name))
  return listAccounts().find((a) => a.uuid === account.uuid)!
}

export const cancelLogin = (): void => loginAbort?.abort()

export function selectAccount(uuid: string): void {
  const v = load()
  if (v.accounts.some((a) => a.uuid === uuid)) save({ ...v, active: uuid })
}

/** Meldet ab und löscht die Tokens. War es der aktive Account, führt das zurück zum Login-Screen. */
export function removeAccount(uuid: string): void {
  const v = load()
  save({ accounts: v.accounts.filter((a) => a.uuid !== uuid), active: v.active === uuid ? null : v.active })
}

/** Nach einem Wechsel in der Garderobe zeigt der Launcher gleich den neuen Kopf. */
export function setSkin(uuid: string, skinUrl: string): void {
  const v = load()
  save({ ...v, accounts: v.accounts.map((a) => (a.uuid === uuid ? { ...a, skinUrl } : a)) })
}

function refresh(account: StoredAccount): Promise<StoredAccount> {
  // Refresh-Tokens sind einmalig gültig, daher nie zweimal gleichzeitig erneuern.
  let job = refreshing.get(account.uuid)
  if (!job) {
    job = refreshAccount(account)
      .then((fresh) => {
        const v = load()
        if (v.accounts.some((a) => a.uuid === account.uuid)) {
          save({ ...v, accounts: v.accounts.map((a) => (a.uuid === account.uuid ? fresh : a)) })
        }
        return fresh
      })
      .catch((e: Error) => {
        const v = load()
        if (e instanceof ReauthRequired && v.accounts.some((a) => a.uuid === account.uuid)) {
          save({ ...v, accounts: v.accounts.map((a) => (a.uuid === account.uuid ? { ...a, loginError: e.message } : a)) })
        }
        throw e
      })
      .finally(() => refreshing.delete(account.uuid))
    refreshing.set(account.uuid, job)
  }
  return job
}

const isFresh = (a: StoredAccount): boolean => a.expiresAt - Date.now() > REFRESH_BEFORE_MS

/** Gültige Sitzung des aktiven Accounts. Ohne echten Account gibt es keinen Spielstart. */
export async function activeSession(): Promise<StoredAccount> {
  const { active, accounts } = load()
  const account = accounts.find((a) => a.uuid === active)
  if (!account) throw new Error(t('Bitte melde dich zuerst mit deinem Microsoft-Konto an.'))
  if (account.loginError) throw new Error(account.loginError)
  return isFresh(account) ? account : refresh(account)
}

/** Erneuert ablaufende Tokens im Hintergrund. */
export async function refreshExpiring(): Promise<void> {
  for (const account of load().accounts.filter((a) => !a.loginError && !isFresh(a))) {
    try {
      await refresh(account)
    } catch (e) {
      const level = e instanceof ReauthRequired ? 'WARN' : 'INFO'
      launcherLog(level, t('Token für {0} nicht erneuert: {1}', account.name, (e as Error).message))
    }
  }
}
