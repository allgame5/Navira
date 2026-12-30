import { createHash, randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { MS_AUTHORITY, MS_REDIRECT_URI } from './auth-config.ts'
import { getLanguage, t } from '../../shared/i18n.ts'

const SCOPE = 'XboxLive.signin offline_access'
const LOGIN_TIMEOUT_MS = 5 * 60_000

export interface StoredAccount {
  uuid: string
  name: string
  skinUrl: string | null
  xuid: string
  clientId: string
  refreshToken: string
  accessToken: string
  expiresAt: number
  loginError?: string | null
}

/** Mit diesem Konto geht es ohne neue Anmeldung nicht weiter (im Gegensatz zu Netz- und Serverfehlern). */
export class ReauthRequired extends Error {}

interface MsTokens {
  access_token: string
  refresh_token: string
}

async function request(url: string, init: RequestInit): Promise<{ status: number; body: any }> {
  let res: Response
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) })
  } catch (e) {
    throw new Error(t('Keine Verbindung zu {0}. Prüfe deine Internetverbindung.', new URL(url).host), { cause: e })
  }
  return { status: res.status, body: await res.json().catch(() => ({})) }
}

const post = (url: string, body: unknown) =>
  request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body)
  })

async function msToken(params: Record<string, string>): Promise<MsTokens> {
  const { status, body } = await request(`${MS_AUTHORITY}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params)
  })
  if (status === 200) return body as MsTokens
  if (body.error === 'invalid_grant') throw new ReauthRequired(t('Die Microsoft-Anmeldung ist abgelaufen. Bitte melde dich neu an.'))
  const text = t('Microsoft-Anmeldung fehlgeschlagen: {0}', String(body.error_description ?? body.error ?? status).split(/\r?\n/)[0])
  throw status >= 400 && status < 500 && status !== 429 ? new ReauthRequired(text) : new Error(text)
}

/** Als Funktion, weil die Sprache beim Laden der Datei noch nicht feststeht. */
const xstsErrors = (): Record<string, string> => ({
  2148916227: t('Dieser Account ist bei Xbox gesperrt.'),
  2148916233: t('Zu diesem Microsoft-Konto gehört noch kein Xbox-Profil. Lege es einmal auf xbox.com an.'),
  2148916235: t('Xbox Live ist in deinem Land nicht verfügbar.'),
  2148916236: t('Für dieses Konto ist eine Altersbestätigung auf xbox.com nötig.'),
  2148916237: t('Für dieses Konto ist eine Altersbestätigung auf xbox.com nötig.'),
  2148916238: t('Das ist ein Kinderkonto. Ein Erwachsener muss es zuerst einer Familie hinzufügen.')
})

/** Microsoft-Token → Xbox Live → XSTS → Minecraft → Profil (nur mit gekauftem Spiel vorhanden) */
async function minecraftAccount(ms: MsTokens, clientId: string): Promise<StoredAccount> {
  const xbl = await post('https://user.auth.xboxlive.com/user/authenticate', {
    Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: `d=${ms.access_token}` },
    RelyingParty: 'http://auth.xboxlive.com',
    TokenType: 'JWT'
  })
  if (xbl.status !== 200) throw new Error(t('Xbox-Live-Anmeldung fehlgeschlagen ({0}).', xbl.status))

  const xsts = await post('https://xsts.auth.xboxlive.com/xsts/authorize', {
    Properties: { SandboxId: 'RETAIL', UserTokens: [xbl.body.Token] },
    RelyingParty: 'rp://api.minecraftservices.com/',
    TokenType: 'JWT'
  })
  if (xsts.status !== 200) {
    const known = xstsErrors()[String(xsts.body.XErr)]
    throw known ? new ReauthRequired(known) : new Error(t('Xbox-Freigabe fehlgeschlagen ({0}).', xsts.body.XErr ?? xsts.status))
  }

  const mc = await post('https://api.minecraftservices.com/authentication/login_with_xbox', {
    identityToken: `XBL3.0 x=${xsts.body.DisplayClaims.xui[0].uhs};${xsts.body.Token}`
  })
  if (mc.status === 403) {
    throw new Error(t('Die Client-ID ist für die Minecraft-API noch nicht freigeschaltet. Beantrage die Freigabe unter aka.ms/mce-reviewappid.'))
  }
  if (mc.status !== 200) throw new Error(t('Minecraft-Anmeldung fehlgeschlagen ({0}).', mc.status))

  const accessToken = mc.body.access_token as string
  const profile = await request('https://api.minecraftservices.com/minecraft/profile', {
    headers: { Authorization: `Bearer ${accessToken}` }
  })
  if (profile.status === 404) {
    throw new ReauthRequired(t('Dieses Konto besitzt Minecraft: Java Edition nicht oder hat noch keinen Spielernamen. Wähle ein anderes Konto oder richte es auf minecraft.net ein.'))
  }
  if (profile.status !== 200) throw new Error(t('Minecraft-Profil konnte nicht geladen werden ({0}).', profile.status))

  const skin = profile.body.skins?.find((s: any) => s.state === 'ACTIVE')?.url as string | undefined
  return {
    uuid: profile.body.id,
    name: profile.body.name,
    skinUrl: skin?.replace(/^http:/, 'https:') ?? null,
    xuid: xuidFrom(accessToken),
    clientId,
    refreshToken: ms.refresh_token,
    accessToken,
    expiresAt: Date.now() + mc.body.expires_in * 1000
  }
}

function xuidFrom(jwt: string): string {
  try {
    return JSON.parse(Buffer.from(jwt.split('.')[1]!, 'base64url').toString()).xuid ?? ''
  } catch {
    return ''
  }
}

const page = (title: string, text: string): string => `<!doctype html><html lang="${getLanguage()}"><meta charset="utf-8"><title>${title}</title>
<body style="margin:0;height:100vh;display:grid;place-content:center;text-align:center;background:#0b0e14;color:#e8ecf4;font:16px system-ui">
<h1 style="font-size:24px;margin:0 0 8px">${title}</h1><p style="margin:0;color:#98a2b8">${text}</p></body></html>`

/**
 * Wartet auf dem Port der Redirect-URI. "localhost" ist je nach System und Browser IPv4 oder IPv6,
 * deshalb lauschen beide. Von außen ist der Port nicht erreichbar.
 */
async function openCallbackServers(): Promise<Server[]> {
  const port = Number(new URL(MS_REDIRECT_URI).port)
  const servers: Server[] = []
  for (const host of ['127.0.0.1', '::1']) {
    const server = createServer()
    try {
      await new Promise<void>((res, rej) => server.once('error', rej).listen(port, host, res))
      servers.push(server)
    } catch (e) {
      const { code } = e as NodeJS.ErrnoException
      // Systeme ohne IPv6 kommen mit IPv4 allein aus.
      if (host === '::1' && (code === 'EADDRNOTAVAIL' || code === 'EAFNOSUPPORT')) continue
      servers.forEach((s) => s.close())
      if (code !== 'EADDRINUSE' && code !== 'EACCES') throw e
      throw new Error(t('Port {0} ist belegt, wird aber für die Anmeldung gebraucht. Schließe das andere Programm und versuche es erneut.', port), { cause: e })
    }
  }
  return servers
}

/** Öffnet die Microsoft-Anmeldung im Systembrowser (Authorization Code + PKCE) und wartet auf den Rücksprung. */
export async function loginInteractive(
  clientId: string,
  openUrl: (url: string) => unknown,
  signal: AbortSignal,
  onCode: () => void = () => {}
): Promise<StoredAccount> {
  const verifier = randomBytes(48).toString('base64url')
  const state = randomBytes(16).toString('hex')
  const servers = await openCallbackServers()

  try {
    const code = await new Promise<string>((resolve, reject) => {
      const stop = AbortSignal.any([signal, AbortSignal.timeout(LOGIN_TIMEOUT_MS)])
      stop.addEventListener('abort', () =>
        reject(new Error(signal.aborted ? t('Anmeldung abgebrochen.') : t('Zeitüberschreitung bei der Anmeldung.')))
      )
      const onRequest = (req: IncomingMessage, res: ServerResponse): void => {
        const url = new URL(req.url ?? '/', MS_REDIRECT_URI)
        const query = url.searchParams
        const valid = url.pathname === new URL(MS_REDIRECT_URI).pathname && query.get('state') === state
        const answer = valid ? query.get('code') : null
        if (!valid) {
          res.writeHead(404).end()
          return
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' })
        if (answer) {
          res.end(page(t('Anmeldung erfolgreich'), t('Du kannst dieses Fenster schließen und zum Launcher zurückkehren.')))
          resolve(answer)
        } else {
          res.end(page(t('Anmeldung abgebrochen'), t('Du kannst dieses Fenster schließen.')))
          reject(new Error(query.get('error') === 'access_denied' ? 'Anmeldung abgebrochen.' : (query.get('error_description') ?? t('Anmeldung fehlgeschlagen.'))))
        }
      }
      servers.forEach((s) => s.on('request', onRequest))
      const query = new URLSearchParams({
        client_id: clientId,
        response_type: 'code',
        redirect_uri: MS_REDIRECT_URI,
        scope: SCOPE,
        state,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256',
        prompt: 'select_account'
      })
      openUrl(`${MS_AUTHORITY}/authorize?${query}`)
    })
    onCode()
    const ms = await msToken({
      client_id: clientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: MS_REDIRECT_URI,
      code_verifier: verifier,
      scope: SCOPE
    })
    const account = await minecraftAccount(ms, clientId)
    // Abbrechen gilt auch dann noch, wenn Microsoft schon geantwortet hat.
    if (signal.aborted) throw new Error(t('Anmeldung abgebrochen.'))
    return account
  } finally {
    servers.forEach((s) => s.close())
  }
}

export async function refreshAccount(account: StoredAccount): Promise<StoredAccount> {
  const ms = await msToken({
    client_id: account.clientId,
    grant_type: 'refresh_token',
    refresh_token: account.refreshToken,
    scope: SCOPE
  })
  return minecraftAccount({ ...ms, refresh_token: ms.refresh_token ?? account.refreshToken }, account.clientId)
}
