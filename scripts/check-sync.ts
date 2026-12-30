import { SyncServer } from '../src/main/naviracore/index.ts'
import { CORE_SERVER } from '../src/main/services/sync-config.ts'

/** Prüft mit dem Code des Launchers, ob der Sync-Server erreichbar ist und den erwarteten Schlüssel hat. */
const server = new SyncServer(CORE_SERVER)
const health = await server.request('GET', '/health')
const login = await server.request('POST', '/login')
const { nonce } = JSON.parse(login.body.toString()) as { nonce?: string }
if (health.status !== 200 || login.status !== 200 || !nonce) throw new Error(`Unerwartete Antwort: ${health.status}, ${login.status}`)
console.log('Sync-Server erreichbar, Schlüssel stimmt, Anmeldung bereit')
