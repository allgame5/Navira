import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { afterEach, test } from 'node:test'
import { loginInteractive, ReauthRequired, refreshAccount } from '../src/main/services/auth.ts'

const realFetch = globalThis.fetch
afterEach(() => void (globalThis.fetch = realFetch))

const jwt = `a.${Buffer.from(JSON.stringify({ xuid: '42' })).toString('base64url')}.c`
type Reply = { status?: number; body: unknown }

/** Ersetzt Microsoft-, Xbox- und Minecraft-Server; localhost geht weiter an den echten Rücksprung-Server. */
function mockServers(overrides: Record<string, Reply> = {}) {
  const calls: { host: string; body: string }[] = []
  const replies: Record<string, Reply> = {
    'login.microsoftonline.com': { body: { access_token: 'ms', refresh_token: 'refresh-neu' } },
    'user.auth.xboxlive.com': { body: { Token: 'xbl' } },
    'xsts.auth.xboxlive.com': { body: { Token: 'xsts', DisplayClaims: { xui: [{ uhs: 'uhs' }] } } },
    '/authentication/login_with_xbox': { body: { access_token: jwt, expires_in: 86400 } },
    '/minecraft/profile': { body: { id: 'uuid', name: 'Alex', skins: [{ state: 'ACTIVE', url: 'http://textures.minecraft.net/x' }] } },
    ...overrides
  }
  globalThis.fetch = (async (input: string, init?: RequestInit) => {
    const url = new URL(input)
    if (url.hostname === 'localhost') return realFetch(input, init)
    calls.push({ host: url.host, body: String(init?.body ?? '') })
    const r = replies[url.host] ?? replies[url.pathname]!
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 })
  }) as typeof fetch
  return calls
}

/** Spielt den Browser: liest die Login-URL und ruft den Rücksprung auf. */
const browser = (answer: (q: URLSearchParams) => Record<string, string>, seen: { q?: URLSearchParams } = {}) => async (url: string) => {
  const q = new URL(url).searchParams
  seen.q = q
  await realFetch(`${q.get('redirect_uri')}?${new URLSearchParams(answer(q))}`).catch(() => {})
}
const never = new AbortController().signal

test('Login: PKCE passt zusammen und liefert den Account', async () => {
  const calls = mockServers()
  const seen: { q?: URLSearchParams } = {}
  const account = await loginInteractive('client', browser((q) => ({ code: 'c', state: q.get('state')! }), seen), never)
  assert.equal(seen.q!.get('redirect_uri'), 'http://localhost:3000/callback')
  assert.equal(account.name, 'Alex')
  assert.equal(account.xuid, '42')
  assert.equal(account.refreshToken, 'refresh-neu')
  assert.equal(account.skinUrl, 'https://textures.minecraft.net/x')
  const sent = new URLSearchParams(calls[0]!.body)
  assert.equal(createHash('sha256').update(sent.get('code_verifier')!).digest('base64url'), seen.q!.get('code_challenge'))
  assert.equal(sent.get('redirect_uri'), 'http://localhost:3000/callback')
  assert.equal(sent.has('client_secret'), false)
  assert.match(calls[3]!.body, /XBL3\.0 x=uhs;xsts/)
})

test('Login: falscher state wird ignoriert, Abbruch beendet das Warten', async () => {
  const calls = mockServers()
  const abort = new AbortController()
  const open = async (url: string) => {
    await browser(() => ({ code: 'c', state: 'falsch' }))(url)
    abort.abort()
  }
  await assert.rejects(loginInteractive('client', open, abort.signal), /abgebrochen/)
  assert.equal(calls.length, 0)
})

test('Login: verständliche Fehler ohne Spiel, ohne Xbox-Profil und ohne API-Freigabe', async () => {
  const go = () => loginInteractive('client', browser((q) => ({ code: 'c', state: q.get('state')! })), never)
  mockServers({ '/minecraft/profile': { status: 404, body: {} } })
  await assert.rejects(go(), /besitzt Minecraft: Java Edition nicht/)
  mockServers({ 'xsts.auth.xboxlive.com': { status: 401, body: { XErr: 2148916233 } } })
  await assert.rejects(go(), /kein Xbox-Profil/)
  mockServers({ '/authentication/login_with_xbox': { status: 403, body: {} } })
  await assert.rejects(go(), /freigeschaltet/)
})

test('Token-Erneuerung: neues Refresh-Token, abgelaufene Anmeldung wird erkannt', async () => {
  const old = { uuid: 'uuid', name: 'Alt', skinUrl: null, xuid: '', clientId: 'client', refreshToken: 'alt', accessToken: 'x', expiresAt: 0 }
  const calls = mockServers()
  const fresh = await refreshAccount(old)
  assert.equal(new URLSearchParams(calls[0]!.body).get('refresh_token'), 'alt')
  assert.equal(fresh.refreshToken, 'refresh-neu')
  assert.ok(fresh.expiresAt > Date.now())
  mockServers({ 'login.microsoftonline.com': { status: 400, body: { error: 'invalid_grant' } } })
  await assert.rejects(refreshAccount(old), ReauthRequired)
})

test('Login: belegter Port 3000 wird verständlich gemeldet', async () => {
  const blocker = createServer()
  await new Promise<void>((r) => blocker.listen(3000, '127.0.0.1', r))
  try {
    await assert.rejects(loginInteractive('client', () => assert.fail('Browser darf nicht öffnen'), never), /Port 3000 ist belegt/)
  } finally {
    blocker.close()
  }
})
