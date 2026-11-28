/** ThingsBoard password sign-in and one-time DSH session completion. */

import { EventEmitter } from 'node:events'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { Context } from '@deepseek-ai/cordis'
import { Peer, type PeerScope, type Principal } from '@deepseek-ai/dsh-client-connection'
import type { CredentialRecord } from '@deepseek-ai/dsh-credentials'
import type { WebResourceRoute, WebRoute, WebServer } from '@deepseek-ai/dsh-host-webserver'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apply, Config } from '../src/index.ts'

type RegisteredRoute = WebRoute | WebResourceRoute
interface RegisteredFetchRoute {
  readonly path: string
  readonly fetch: (request: Request, peer?: PeerScope) => Promise<Response>
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Minimal node response recorder for plugin-owned routes. */
function response(): {
  value: ServerResponse
  state: { status?: number; headers?: Record<string, string>; body: string }
} {
  const state: { status?: number; headers?: Record<string, string>; body: string } = { body: '' }
  const value = Object.assign(new EventEmitter(), {
    writeHead(status: number, headers?: Record<string, string>) {
      state.status = status
      if (headers !== undefined) state.headers = headers
      return this
    },
    end(body?: string) {
      if (body !== undefined) state.body += body
      return this
    },
  }) as unknown as ServerResponse
  return { value, state }
}

/** JSON request carrying browser Origin and Host headers. */
function loginRequest(body: unknown, origin = 'http://dsh.local'): IncomingMessage {
  return Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), {
    method: 'POST',
    url: '/auth/thingsboard/login',
    headers: { host: 'dsh.local', origin, 'content-type': 'application/json' },
  }) as IncomingMessage
}

/** Bodyless route request. */
function getRequest(url: string): IncomingMessage {
  return Object.assign(Readable.from([]), {
    method: 'GET',
    url,
    headers: { host: 'dsh.local' },
  }) as IncomingMessage
}

/** Same-origin POST used by the account menu sign-out action. */
function logoutRequest(): IncomingMessage {
  return Object.assign(Readable.from([]), {
    method: 'POST',
    url: '/auth/thingsboard/logout',
    headers: { host: 'dsh.local', origin: 'http://dsh.local' },
  }) as IncomingMessage
}

/** Mount the function plugin with in-memory route and credential providers. */
function mounted(pilot?: Pick<Config, 'r01DeviceId' | 'r01TemperatureKey' | 'sharedBrowser'>): {
  ctx: Context
  routes: RegisteredRoute[]
  fetchRoutes: RegisteredFetchRoute[]
  readRecord: () => CredentialRecord | undefined
  peers: PeerScope[]
} {
  const ctx = new Context()
  const routes: RegisteredRoute[] = []
  const fetchRoutes: RegisteredFetchRoute[] = []
  const peers: PeerScope[] = []
  let record: CredentialRecord | undefined
  ctx.provide('webServer', {
    protocol: 'http:',
    register(route: RegisteredRoute) {
      routes.push(route)
      return () => { routes.splice(routes.indexOf(route), 1) }
    },
  } as WebServer)
  ctx.provide('credentials', {
    readRecord: () => Promise.resolve(record),
    modifyRecord: async (_key: string, mutate: (current: CredentialRecord | undefined) => Promise<CredentialRecord | undefined>) => {
      const next = await mutate(record)
      if (next !== undefined) record = next
      return record
    },
    deleteRecord: () => { record = undefined; return Promise.resolve() },
    resolve: () => Promise.resolve(undefined),
  } as never)
  ctx.provide('connection', {
    authorizeBrowserSession(_request: IncomingMessage, output: ServerResponse, location: string, principal?: Principal, initialize?: (peer: PeerScope) => void) {
      if (principal !== undefined) {
        const peer = new Peer(ctx, { principal })
        initialize?.(peer)
        peers.push(peer)
      }
      output.writeHead(303, { location, 'set-cookie': 'dsh-auth=test; HttpOnly; SameSite=Strict' })
      output.end()
      return true
    },
    clearBrowserSession(_request: IncomingMessage, output: ServerResponse, location: string) {
      output.writeHead(303, { location, 'set-cookie': 'dsh-auth=; Max-Age=0; HttpOnly; SameSite=Strict' })
      output.end()
      return true
    },
    fetch: { register: (route: RegisteredFetchRoute) => {
      fetchRoutes.push(route)
      return () => { fetchRoutes.splice(fetchRoutes.indexOf(route), 1); return Promise.resolve() }
    } },
  } as never)
  apply(ctx, new Config({
    baseUrl: 'http://10.88.0.2:18080',
    ssoExchangeUrl: 'http://api.internal/api/sso/exchange',
    ssoExchangeSecretEnv: 'SSO_EXCHANGE_SECRET',
    instanceId: 'user-1',
    requestTimeoutMs: 10_000,
    loginCompletionTtlSeconds: 60,
    ...pilot,
  }))
  return { ctx, routes, fetchRoutes, readRecord: () => record, peers }
}

function exactRoute(routes: RegisteredRoute[], path: string): RegisteredRoute {
  const route = routes.find(candidate => candidate.kind === 'exact' && candidate.path === path)
  if (route === undefined) throw new Error(`missing test route ${path}`)
  return route
}

function exactFetchRoute(routes: RegisteredFetchRoute[], path: string): RegisteredFetchRoute {
  const route = routes.find(candidate => candidate.path === path)
  if (route === undefined) throw new Error(`missing test Fetch route ${path}`)
  return route
}

describe('ThingsBoard sign-in', () => {
  it('keeps each authenticated user grant in its own browser Peer', async () => {
    const host = mounted({
      sharedBrowser: true, r01DeviceId: '12b0ab98-8eff-4792-9f18-dabd25f9588a', r01TemperatureKey: 'temperature',
    })
    const remote = vi.fn()
    for (const id of ['alice', 'bob']) {
      remote.mockResolvedValueOnce(Response.json({ token: id, refreshToken: `${id}-refresh` }))
      remote.mockResolvedValueOnce(Response.json({ id, authority: 'CUSTOMER_USER' }))
    }
    vi.stubGlobal('fetch', remote)
    try {
      const login = exactRoute(host.routes, '/auth/thingsboard/login')
      const complete = exactRoute(host.routes, '/auth/thingsboard/complete')
      if (!('handler' in login) || !('handler' in complete)) throw new Error('Missing login handlers')
      for (const username of ['alice', 'bob']) {
        const issued = response()
        await login.handler(loginRequest({ username, password: 'test' }), issued.value)
        const { completionUrl } = JSON.parse(issued.state.body)
        await complete.handler(getRequest(completionUrl), response().value)
      }
      expect(host.readRecord()).toBeUndefined()
      const route = exactFetchRoute(host.fetchRoutes, '/api/thingsboard/session')
      const req = new Request('http://dsh.local/api/thingsboard/session')
      const [alice, bob] = host.peers
      if (alice === undefined || bob === undefined) throw new Error('Missing restricted browser Peers')
      expect(await (await route.fetch(req, alice)).json()).toMatchObject({ user: { id: 'alice' } })
      expect(await (await route.fetch(req, bob)).json()).toMatchObject({ user: { id: 'bob' } })
      const temperature = exactFetchRoute(host.fetchRoutes, '/api/thingsboard/eiot/r01/temperature')
      remote.mockResolvedValueOnce(new Response(null, { status: 401 }))
        .mockResolvedValueOnce(Response.json({ token: 'alice-new', refreshToken: 'alice-new-refresh' }))
        .mockResolvedValueOnce(Response.json({ temperature: [] }))
        .mockResolvedValueOnce(Response.json({ temperature: [] }))
      expect((await temperature.fetch(req, alice)).status).toBe(200)
      expect((await temperature.fetch(req, bob)).status).toBe(200)
      const [, refresh] = remote.mock.calls[5] ?? []
      expect(JSON.parse(refresh.body)).toEqual({ refreshToken: 'alice-refresh' })
      for (const [index, token] of [[6, 'alice-new'], [7, 'bob']] as const) {
        const [, options] = remote.mock.calls[index] ?? []
        expect(new Headers(options.headers).get('x-authorization')).toBe(`Bearer ${token}`)
      }
      await alice.dispose()
      expect((await route.fetch(req, alice)).status).toBe(401)
      expect((await route.fetch(req, bob)).status).toBe(200)
    } finally {
      await host.ctx.fiber.dispose()
    }
  })
  it('queries hourly temperatures only for the configured R-01 device', async () => {
    const deviceId = '12b0ab98-8eff-4792-9f18-dabd25f9588a'
    const host = mounted({ r01DeviceId: deviceId, r01TemperatureKey: 'temperature' })
    const path = '/api/thingsboard/eiot/r01/temperature'
    const route = exactFetchRoute(host.fetchRoutes, path)
    const request = new Request(`http://dsh.local${path}?key=pressure&deviceId=other`)
    const now = Date.now()
    const remote = vi.fn()
      .mockResolvedValueOnce(Response.json({ token: 'access', refreshToken: 'refresh' }))
      .mockResolvedValueOnce(Response.json({ id: { entityType: 'USER', id: 'user-1' }, authority: 'TENANT_ADMIN' }))
      .mockResolvedValueOnce(Response.json({ temperature: [
        { ts: now - 1000, value: '86.1' },
        { ts: now - 2000, value: ' ' },
        { ts: 0, value: '99' },
      ] }))
    vi.stubGlobal('fetch', remote)
    try {
      expect((await route.fetch(request)).status).toBe(401)
      expect(remote).not.toHaveBeenCalled()
      const login = exactRoute(host.routes, '/auth/thingsboard/login')
      const complete = exactRoute(host.routes, '/auth/thingsboard/complete')
      if (!('handler' in login) || !('handler' in complete)) throw new Error('sign-in route used a resource')
      const issued = response()
      await login.handler(loginRequest({ username: 'operator', password: 'secret' }), issued.value)
      const { completionUrl } = JSON.parse(issued.state.body)
      await complete.handler(getRequest(completionUrl), response().value)
      const result = await route.fetch(request)
      expect(result.status).toBe(200)
      expect(await result.json()).toMatchObject({ points: [{ ts: now - 1000, value: 86.1 }] })
      const [upstream, options] = remote.mock.calls[2] ?? []
      const url = new URL(upstream)
      expect(url.pathname).toBe(`/api/plugins/telemetry/DEVICE/${deviceId}/values/timeseries`)
      expect(url.searchParams.get('keys')).toBe('temperature')
      expect(url.searchParams.get('agg')).toBe('AVG')
      expect(url.searchParams.get('interval')).toBe('3600000')
      expect(new Headers(options.headers).get('x-authorization')).toBe('Bearer access')
    } finally {
      await host.ctx.fiber.dispose()
    }
  })
  it('sends direct callback visits to login and canonicalizes a trailing-slash ticket', async () => {
    const host = mounted()
    const callback = exactRoute(host.routes, '/auth/thingsboard')
    const callbackSlash = exactRoute(host.routes, '/auth/thingsboard/')
    if (!('handler' in callback) || !('handler' in callbackSlash)) throw new Error('callback route used a resource')

    const direct = response()
    await callback.handler(getRequest('/auth/thingsboard'), direct.value)
    expect(direct.state.status).toBe(303)
    expect(direct.state.headers?.location).toBe('/login')

    const slash = response()
    await callbackSlash.handler(getRequest('/auth/thingsboard/?ticket=one-time'), slash.value)
    expect(slash.state.status).toBe(303)
    expect(slash.state.headers?.location).toBe('/auth/thingsboard?ticket=one-time')
    await host.ctx.fiber.dispose()
  })

  it('serves the branded page and bundled background without authentication', async () => {
    const host = mounted()
    const page = exactRoute(host.routes, '/login')
    const background = exactRoute(host.routes, '/auth/thingsboard/chemistry-bg.jpg')
    if (!('resource' in page) || !('resource' in background)) throw new Error('static route used a handler')
    const html = await page.resource(new Request('http://dsh.local/login'))
    const image = await background.resource(new Request('http://dsh.local/auth/thingsboard/chemistry-bg.jpg'))
    expect(html.headers.get('content-security-policy')).toContain("default-src 'none'")
    expect(await html.text()).toContain('登录智能工作台')
    expect(image.headers.get('content-type')).toBe('image/jpeg')
    expect((await image.arrayBuffer()).byteLength).toBeGreaterThan(1_000_000)
    await host.ctx.fiber.dispose()
  })

  it('authenticates with ThingsBoard and consumes the completion exactly once', async () => {
    const host = mounted()
    const remote = vi.fn()
      .mockResolvedValueOnce(Response.json({ token: 'access', refreshToken: 'refresh' }))
      .mockResolvedValueOnce(Response.json({
        id: { entityType: 'USER', id: 'user-1' },
        authority: 'TENANT_ADMIN',
        email: 'operator@example.com',
      }))
    vi.stubGlobal('fetch', remote)
    const login = exactRoute(host.routes, '/auth/thingsboard/login')
    if (!('handler' in login)) throw new Error('login route used a resource')
    const issued = response()
    await login.handler(loginRequest({ username: 'operator@example.com', password: 'secret' }), issued.value)
    expect(issued.state.status).toBe(200)
    expect(remote).toHaveBeenNthCalledWith(1, 'http://10.88.0.2:18080/api/auth/login', expect.objectContaining({ method: 'POST' }))
    expect(remote).toHaveBeenNthCalledWith(2, 'http://10.88.0.2:18080/api/auth/user', expect.objectContaining({
      headers: { 'X-Authorization': 'Bearer access' },
    }))
    const completionUrl = (JSON.parse(issued.state.body) as { completionUrl: string }).completionUrl
    expect(completionUrl).toMatch(/^\/auth\/thingsboard\/complete\?token=/u)
    expect(host.readRecord()).toBeUndefined()

    const complete = exactRoute(host.routes, '/auth/thingsboard/complete')
    if (!('handler' in complete)) throw new Error('completion route used a resource')
    const completed = response()
    await complete.handler(getRequest(completionUrl), completed.value)
    expect(completed.state.status).toBe(303)
    expect(completed.state.headers?.location).toBe('/')
    expect(completed.state.headers?.['set-cookie']).toContain('HttpOnly')
    expect(host.readRecord()).toMatchObject({
      kind: 'grant',
      payload: { instanceId: 'user-1', accessToken: 'access', refreshToken: 'refresh' },
    })

    const logout = exactRoute(host.routes, '/auth/thingsboard/logout')
    if (!('handler' in logout)) throw new Error('logout route used a resource')
    const signedOut = response()
    await logout.handler(logoutRequest(), signedOut.value)
    expect(signedOut.state.status).toBe(303)
    expect(signedOut.state.headers?.location).toBe('/login')
    expect(signedOut.state.headers?.['set-cookie']).toContain('Max-Age=0')
    expect(host.readRecord()).toBeUndefined()

    const replayed = response()
    await complete.handler(getRequest(completionUrl), replayed.value)
    expect(replayed.state.status).toBe(401)
    await host.ctx.fiber.dispose()
  })

  it('rejects cross-origin requests and identities assigned to another Host', async () => {
    const host = mounted()
    const remote = vi.fn()
      .mockResolvedValueOnce(Response.json({ token: 'access', refreshToken: 'refresh' }))
      .mockResolvedValueOnce(Response.json({
        id: { entityType: 'USER', id: 'user-2' },
        authority: 'TENANT_ADMIN',
      }))
    vi.stubGlobal('fetch', remote)
    const login = exactRoute(host.routes, '/auth/thingsboard/login')
    if (!('handler' in login)) throw new Error('login route used a resource')

    const forbidden = response()
    await login.handler(loginRequest({ username: 'operator', password: 'secret' }, 'http://attacker.invalid'), forbidden.value)
    expect(forbidden.state.status).toBe(403)
    expect(remote).not.toHaveBeenCalled()

    const mismatch = response()
    await login.handler(loginRequest({ username: 'operator', password: 'secret' }), mismatch.value)
    expect(mismatch.state.status).toBe(401)
    expect(JSON.parse(mismatch.state.body)).toEqual({ code: 'invalid-credentials' })
    expect(host.readRecord()).toBeUndefined()
    await host.ctx.fiber.dispose()
  })

  it('proxies a sanitized tenant overview without exposing the ThingsBoard grant', async () => {
    const host = mounted()
    const remote = vi.fn()
      .mockResolvedValueOnce(Response.json({ token: 'access', refreshToken: 'refresh' }))
      .mockResolvedValueOnce(Response.json({
        id: { entityType: 'USER', id: 'user-1' },
        authority: 'TENANT_ADMIN',
        email: 'operator@example.com',
      }))
      .mockResolvedValueOnce(Response.json({ devices: 12, maxDevices: 100, alarms: 2, ignored: 42 }))
      .mockResolvedValueOnce(Response.json({
        totalElements: 4,
        data: [{
          id: { entityType: 'DASHBOARD', id: 'dashboard-1' },
          title: 'Production overview',
          createdTime: 1234,
          configuration: { hidden: true },
        }],
      }))
    vi.stubGlobal('fetch', remote)
    const login = exactRoute(host.routes, '/auth/thingsboard/login')
    if (!('handler' in login)) throw new Error('login route used a resource')
    const issued = response()
    await login.handler(loginRequest({ username: 'operator@example.com', password: 'secret' }), issued.value)
    const completionUrl = (JSON.parse(issued.state.body) as { completionUrl: string }).completionUrl
    const complete = exactRoute(host.routes, '/auth/thingsboard/complete')
    if (!('handler' in complete)) throw new Error('completion route used a resource')
    await complete.handler(getRequest(completionUrl), response().value)

    const overview = exactFetchRoute(host.fetchRoutes, '/api/thingsboard/dashboard/overview')
    const result = await overview.fetch(new Request('http://dsh.local/api/thingsboard/dashboard/overview'))
    expect(result.status).toBe(200)
    expect(await result.json()).toEqual({
      usage: { status: 'ready', value: { devices: 12, maxDevices: 100, alarms: 2 } },
      dashboards: {
        status: 'ready', total: 4,
        value: [{ id: 'dashboard-1', title: 'Production overview', createdTime: 1234 }],
      },
    })
    expect(remote.mock.calls[2]?.[0]).toBe('http://10.88.0.2:18080/api/usage')
    expect(remote.mock.calls[3]?.[0]).toEqual(expect.stringContaining('/api/tenant/dashboards?'))
    await host.ctx.fiber.dispose()
  })
})
