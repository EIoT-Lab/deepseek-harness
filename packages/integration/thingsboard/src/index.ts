/** ThingsBoard authentication, branded sign-in, and dashboard data owned by one DSH Host. */

import { createHash, randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { credentialKey, credentialRef } from '@deepseek-ai/dsh-credentials'
import type { CredentialRecord } from '@deepseek-ai/dsh-credentials'
import type {} from '@deepseek-ai/dsh-client-connection'
import type { WebRoute } from '@deepseek-ai/dsh-host-webserver'
import { z as wire } from 'zod'
import { LOGIN_PAGE_CSS, LOGIN_PAGE_HTML, LOGIN_PAGE_JAVASCRIPT } from './login-page.ts'

const SESSION_KEY = credentialKey('thingsboard', 'default')
const LOGIN_BODY_LIMIT_BYTES = 8 * 1024
const MAX_PENDING_LOGINS = 16
const BACKGROUND_FILE = new URL('../assets/chemistry-bg.jpg', import.meta.url)
const METRICS = {
  activeDevicesCountHourly: 'AVG',
  storageDataPointsCountHourly: 'SUM',
  transportMsgCountHourly: 'SUM',
} as const

type Metric = keyof typeof METRICS

const entityIdSchema = wire.object({ entityType: wire.string().min(1), id: wire.string().min(1) })
const userSchema = wire.object({
  id: wire.union([entityIdSchema, wire.string().min(1)]),
  authority: wire.enum(['SYS_ADMIN', 'TENANT_ADMIN', 'CUSTOMER_USER']),
  email: wire.string().nullish(),
  firstName: wire.string().nullish(),
  lastName: wire.string().nullish(),
  tenantId: entityIdSchema.nullish(),
  customerId: entityIdSchema.nullish(),
}).loose()
const grantSchema = wire.object({
  version: wire.literal(1),
  instanceId: wire.string().min(1),
  accessToken: wire.string().min(1),
  refreshToken: wire.string().min(1),
  user: userSchema,
})
const tokenPairSchema = wire.object({ token: wire.string().min(1), refreshToken: wire.string().min(1) })
const loginSchema = wire.object({
  username: wire.string().trim().min(1).max(320),
  password: wire.string().min(1).max(4096),
}).strict()
const entityQuerySchema = wire.object({
  data: wire.array(wire.object({ entityId: entityIdSchema }).loose()),
}).loose()
const telemetrySchema = wire.record(wire.string(), wire.array(wire.object({
  ts: wire.number().int().nonnegative(),
  value: wire.union([wire.string(), wire.number()]),
})))
const usageSchema = wire.object({
  devices: wire.number().nonnegative().nullish(),
  assets: wire.number().nonnegative().nullish(),
  users: wire.number().nonnegative().nullish(),
  dashboards: wire.number().nonnegative().nullish(),
  customers: wire.number().nonnegative().nullish(),
  transportMessages: wire.number().nonnegative().nullish(),
  jsExecutions: wire.number().nonnegative().nullish(),
  emails: wire.number().nonnegative().nullish(),
  sms: wire.number().nonnegative().nullish(),
  alarms: wire.number().nonnegative().nullish(),
  maxDevices: wire.number().nonnegative().nullish(),
  maxAssets: wire.number().nonnegative().nullish(),
  maxUsers: wire.number().nonnegative().nullish(),
  maxDashboards: wire.number().nonnegative().nullish(),
  maxCustomers: wire.number().nonnegative().nullish(),
  maxTransportMessages: wire.number().nonnegative().nullish(),
  maxJsExecutions: wire.number().nonnegative().nullish(),
  maxEmails: wire.number().nonnegative().nullish(),
  maxSms: wire.number().nonnegative().nullish(),
  maxAlarms: wire.number().nonnegative().nullish(),
})
const dashboardPageSchema = wire.object({
  data: wire.array(wire.object({
    id: entityIdSchema,
    title: wire.string().min(1),
    createdTime: wire.number().nonnegative().nullish(),
  }).loose()),
  totalElements: wire.number().int().nonnegative(),
}).loose()

/** Host deployment settings for ThingsBoard and the one-time sign-in exchange. */
export interface Config {
  /** ThingsBoard origin, without `/api`. */
  readonly baseUrl: string
  /** Internal endpoint that atomically redeems a browser ticket. */
  readonly ssoExchangeUrl: string
  /** Credential reference holding the API-to-DSH exchange secret. */
  readonly ssoExchangeSecretEnv: string
  /** Immutable ThingsBoard user id assigned to this DSH instance. */
  readonly instanceId: string
  /** Maximum wait for each ThingsBoard authentication request. */
  readonly requestTimeoutMs: number
  /** Lifetime of the one-time browser-session completion token. */
  readonly loginCompletionTtlSeconds: number
}

/** Loader validation for ThingsBoard deployment settings. */
export const Config: z<Config> = z.object({
  baseUrl: z.string().role('url').required(),
  ssoExchangeUrl: z.string().role('url').required(),
  ssoExchangeSecretEnv: z.string().default('SSO_EXCHANGE_SECRET'),
  instanceId: z.string().required(),
  requestTimeoutMs: z.number().min(1000).max(60000).default(10000),
  loginCompletionTtlSeconds: z.number().min(10).max(300).default(60),
})

/** Required Host services for routes, DSH admission, and durable credentials. */
export const inject = ['webServer', 'connection', 'credentials']

function json(value: unknown, status = 200): Response {
  return Response.json(value, { status, headers: { 'cache-control': 'no-store' } })
}

function writeText(response: ServerResponse, status: number, message: string): void {
  response.writeHead(status, {
    'cache-control': 'no-store',
    'content-type': 'text/plain; charset=utf-8',
    'referrer-policy': 'no-referrer',
  })
  response.end(message)
}

function writeJson(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, {
    'cache-control': 'no-store',
    'content-type': 'application/json; charset=utf-8',
    'referrer-policy': 'no-referrer',
  })
  response.end(JSON.stringify(value))
}

function writeRedirect(response: ServerResponse, location: string): void {
  response.writeHead(303, {
    'cache-control': 'no-store',
    location,
    'referrer-policy': 'no-referrer',
  })
  response.end()
}

function staticResponse(body: string | Uint8Array, contentType: string): Response {
  const responseBody = typeof body === 'string' ? body : new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(body)
      controller.close()
    },
  })
  return new Response(responseBody, {
    headers: {
      'cache-control': 'no-cache',
      'content-type': contentType,
      'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
    },
  })
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('base64url')
}

class PendingLogins {
  private readonly grants = new Map<string, { expiresAt: number; grant: wire.infer<typeof grantSchema> }>()

  constructor(private readonly ttlMilliseconds: number) {}

  issue(grant: wire.infer<typeof grantSchema>): string | undefined {
    this.deleteExpired()
    if (this.grants.size >= MAX_PENDING_LOGINS) return undefined
    const token = randomBytes(32).toString('base64url')
    this.grants.set(hashToken(token), { expiresAt: Date.now() + this.ttlMilliseconds, grant })
    return token
  }

  consume(token: string): wire.infer<typeof grantSchema> | undefined {
    const key = hashToken(token)
    const pending = this.grants.get(key)
    this.grants.delete(key)
    if (pending === undefined || pending.expiresAt <= Date.now()) return undefined
    return pending.grant
  }

  private deleteExpired(): void {
    const now = Date.now()
    for (const [key, pending] of this.grants) {
      if (pending.expiresAt <= now) this.grants.delete(key)
    }
  }
}

async function readLogin(request: IncomingMessage): Promise<wire.infer<typeof loginSchema> | undefined> {
  if (request.headers['content-type']?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json') return undefined
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const value of request) {
    const chunk: Uint8Array = Buffer.isBuffer(value) ? value : Buffer.from(String(value))
    size += chunk.byteLength
    if (size > LOGIN_BODY_LIMIT_BYTES) return undefined
    chunks.push(chunk)
  }
  try {
    const parsed = loginSchema.safeParse(JSON.parse(Buffer.concat(chunks).toString('utf8')))
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

function sameOrigin(request: IncomingMessage): boolean {
  const host = request.headers.host
  const origin = request.headers.origin
  if (typeof host !== 'string' || typeof origin !== 'string') return false
  try {
    const parsed = new URL(origin)
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.host === host
  } catch {
    return false
  }
}

function grantFromRecord(record: CredentialRecord | undefined): wire.infer<typeof grantSchema> | undefined {
  if (record?.kind !== 'grant') return undefined
  const parsed = grantSchema.safeParse(record.payload)
  return parsed.success ? parsed.data : undefined
}

function userId(user: wire.infer<typeof userSchema>): string {
  return typeof user.id === 'string' ? user.id : user.id.id
}

function userProjection(user: wire.infer<typeof userSchema>) {
  return {
    id: userId(user),
    authority: user.authority,
    email: user.email ?? '',
    displayName: [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email || userId(user),
    tenantId: user.tenantId?.id,
    customerId: user.customerId?.id,
  }
}

function compactNumbers(value: wire.infer<typeof usageSchema>): Record<string, number> {
  return Object.fromEntries(Object.entries(value).flatMap(([key, item]) =>
    typeof item === 'number' && Number.isFinite(item) ? [[key, item]] : []))
}

class ThingsBoardClient {
  constructor(private readonly ctx: Context, private readonly config: Config) {}

  async session(): Promise<wire.infer<typeof grantSchema> | undefined> {
    return grantFromRecord(await this.ctx.credentials.readRecord(SESSION_KEY))
  }

  async save(grant: wire.infer<typeof grantSchema>): Promise<void> {
    await this.ctx.credentials.modifyRecord(SESSION_KEY, () => Promise.resolve({ kind: 'grant', payload: grant }))
  }

  async request(path: string, init?: RequestInit): Promise<Response> {
    const grant = await this.session()
    if (grant === undefined) return new Response('ThingsBoard sign-in required', { status: 401 })
    const send = (token: string) => {
      const headers = new Headers(init?.headers)
      headers.set('X-Authorization', `Bearer ${token}`)
      return fetch(`${this.config.baseUrl.replace(/\/$/u, '')}/api${path}`, { ...init, headers })
    }
    const first = await send(grant.accessToken)
    if (first.status !== 401) return first
    const refreshed = await fetch(`${this.config.baseUrl.replace(/\/$/u, '')}/api/auth/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: grant.refreshToken }),
    })
    if (!refreshed.ok) return new Response('ThingsBoard sign-in expired', { status: 401 })
    const pair = tokenPairSchema.parse(await refreshed.json())
    const next = { ...grant, accessToken: pair.token, refreshToken: pair.refreshToken }
    await this.save(next)
    return send(next.accessToken)
  }

  async usage(metric: Metric): Promise<Response> {
    const query = await this.request('/entitiesQuery/find', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ entityFilter: { type: 'apiUsageState' }, pageLink: { page: 0, pageSize: 1 } }),
    })
    if (!query.ok) return json({ code: query.status === 401 ? 'not-signed-in' : 'thingsboard-unavailable' }, query.status)
    const entity = entityQuerySchema.parse(await query.json()).data[0]?.entityId
    if (entity === undefined) return json({ code: 'usage-state-missing' }, 404)
    const endTs = Date.now()
    const startTs = endTs - 30 * 86_400_000
    const params = new URLSearchParams({
      keys: metric,
      startTs: String(startTs),
      endTs: String(endTs),
      agg: METRICS[metric],
      interval: String(86_400_000),
      limit: '400',
      orderBy: 'ASC',
    })
    const telemetry = await this.request(
      `/plugins/telemetry/${encodeURIComponent(entity.entityType)}/${encodeURIComponent(entity.id)}/values/timeseries?${params}`,
    )
    if (!telemetry.ok) return json({ code: telemetry.status === 401 ? 'not-signed-in' : 'thingsboard-unavailable' }, telemetry.status)
    const rows = telemetrySchema.parse(await telemetry.json())[metric] ?? []
    return json({
      metric,
      startTs,
      endTs,
      points: rows.flatMap((point) => {
        const value = Number(point.value)
        return Number.isFinite(value) ? [[point.ts, value]] : []
      }),
    })
  }


  async overview(): Promise<Response> {
    const grant = await this.session()
    if (grant === undefined) return json({ code: 'not-signed-in' }, 401)
    const usageRequest = this.request('/usage')
    const customerId = grant.user.customerId?.id
    const dashboardPath = grant.user.authority === 'CUSTOMER_USER' && customerId !== undefined
      ? `/customer/${encodeURIComponent(customerId)}/dashboards`
      : '/tenant/dashboards'
    const dashboardRequest = grant.user.authority === 'SYS_ADMIN'
      ? Promise.resolve(new Response(null, { status: 204 }))
      : this.request(`${dashboardPath}?${new URLSearchParams({
        page: '0', pageSize: '3', sortProperty: 'createdTime', sortOrder: 'DESC',
      }).toString()}`)
    const [usageResponse, dashboardResponse] = await Promise.all([usageRequest, dashboardRequest])
    if (usageResponse.status === 401 || dashboardResponse.status === 401) {
      return json({ code: 'not-signed-in' }, 401)
    }
    let usage: { status: 'error' } | { status: 'ready'; value: Record<string, number> } = { status: 'error' }
    if (usageResponse.ok) {
      const parsed = usageSchema.safeParse(await usageResponse.json())
      if (parsed.success) usage = { status: 'ready', value: compactNumbers(parsed.data) }
    }
    let dashboards: { status: 'error' } | { status: 'ready'; total: number; value: unknown[] } = { status: 'error' }
    if (dashboardResponse.status === 204) dashboards = { status: 'ready', total: 0, value: [] }
    else if (dashboardResponse.ok) {
      const parsed = dashboardPageSchema.safeParse(await dashboardResponse.json())
      if (parsed.success) dashboards = {
        status: 'ready',
        total: parsed.data.totalElements,
        value: parsed.data.data.map(item => ({ id: item.id.id, title: item.title, createdTime: item.createdTime ?? null })),
      }
    }
    return json({ usage, dashboards })
  }
}

async function redeem(
  ctx: Context,
  config: Config,
  ticket: string,
): Promise<wire.infer<typeof grantSchema>> {
  const resolved = await ctx.credentials.resolve(credentialRef(config.ssoExchangeSecretEnv))
  if (resolved === undefined) throw new Error('thingsboard: SSO exchange secret is not configured')
  const response = await fetch(config.ssoExchangeUrl, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'X-SSO-Exchange-Secret': resolved.value,
    },
    body: JSON.stringify({ ticket, instanceId: config.instanceId }),
  })
  if (!response.ok) throw new Error(`thingsboard: SSO ticket exchange failed with ${String(response.status)}`)
  const grant = grantSchema.parse(await response.json())
  if (grant.instanceId !== config.instanceId || userId(grant.user) !== config.instanceId) {
    throw new Error('thingsboard: SSO identity does not match this DSH instance')
  }
  return grant
}

async function authenticate(
  config: Config,
  login: wire.infer<typeof loginSchema>,
): Promise<{ code: 'invalid-credentials' | 'thingsboard-unavailable' } | { grant: wire.infer<typeof grantSchema> }> {
  try {
    const baseUrl = config.baseUrl.replace(/\/$/u, '')
    const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(login),
      signal: AbortSignal.timeout(config.requestTimeoutMs),
    })
    if (loginResponse.status === 401 || loginResponse.status === 403) return { code: 'invalid-credentials' }
    if (!loginResponse.ok) return { code: 'thingsboard-unavailable' }
    const pair = tokenPairSchema.safeParse(await loginResponse.json())
    if (!pair.success) return { code: 'thingsboard-unavailable' }

    const userResponse = await fetch(`${baseUrl}/api/auth/user`, {
      headers: { 'X-Authorization': `Bearer ${pair.data.token}` },
      signal: AbortSignal.timeout(config.requestTimeoutMs),
    })
    if (!userResponse.ok) return { code: 'thingsboard-unavailable' }
    const user = userSchema.safeParse(await userResponse.json())
    if (!user.success || userId(user.data) !== config.instanceId) return { code: 'invalid-credentials' }
    return {
      grant: {
        version: 1,
        instanceId: config.instanceId,
        accessToken: pair.data.token,
        refreshToken: pair.data.refreshToken,
        user: user.data,
      },
    }
  } catch {
    return { code: 'thingsboard-unavailable' }
  }
}

/**
 * Register the branded sign-in flow, one-time callback, and authenticated dashboard endpoints.
 * @param ctx - Host services owning HTTP routes, browser admission, and credentials.
 * @param config - ThingsBoard and SSO deployment settings.
 */
export function apply(ctx: Context, config: Config): void {
  const client = new ThingsBoardClient(ctx, config)
  const pending = new PendingLogins(config.loginCompletionTtlSeconds * 1000)
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/login',
    resource: () => Promise.resolve(staticResponse(LOGIN_PAGE_HTML, 'text/html; charset=utf-8')),
  }), 'thingsboard: login page')
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/auth/thingsboard/login.css',
    resource: () => Promise.resolve(staticResponse(LOGIN_PAGE_CSS, 'text/css; charset=utf-8')),
  }), 'thingsboard: login stylesheet')
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/auth/thingsboard/login.js',
    resource: () => Promise.resolve(staticResponse(LOGIN_PAGE_JAVASCRIPT, 'text/javascript; charset=utf-8')),
  }), 'thingsboard: login script')
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/auth/thingsboard/chemistry-bg.jpg',
    resource: async () => staticResponse(await readFile(BACKGROUND_FILE), 'image/jpeg'),
  }), 'thingsboard: login background')
  const login: WebRoute = {
    kind: 'exact',
    path: '/auth/thingsboard/login',
    handler: async (request, response) => {
      if (request.method !== 'POST' || !sameOrigin(request)) {
        writeJson(response, 403, { code: 'forbidden' })
        return
      }
      const credentials = await readLogin(request)
      if (credentials === undefined) {
        writeJson(response, 400, { code: 'invalid-input' })
        return
      }
      const result = await authenticate(config, credentials)
      if ('code' in result) {
        writeJson(response, result.code === 'invalid-credentials' ? 401 : 502, result)
        return
      }
      const token = pending.issue(result.grant)
      if (token === undefined) {
        writeJson(response, 503, { code: 'login-capacity-reached' })
        return
      }
      writeJson(response, 200, {
        completionUrl: `/auth/thingsboard/complete?${new URLSearchParams({ token }).toString()}`,
      })
    },
  }
  ctx.effect(() => ctx.webServer.register(login), 'thingsboard: credential login')
  const complete: WebRoute = {
    kind: 'exact',
    path: '/auth/thingsboard/complete',
    handler: async (request, response) => {
      const url = new URL(request.url ?? '/', 'http://dsh.invalid')
      const tokens = url.searchParams.getAll('token')
      const token = tokens[0]
      if (request.method !== 'GET' || tokens.length !== 1 || token === undefined || token === '') {
        writeText(response, 400, 'Invalid sign-in completion. Return to login and try again.\n')
        return
      }
      const grant = pending.consume(token)
      if (grant === undefined) {
        writeText(response, 401, 'Sign-in completion expired. Return to login and try again.\n')
        return
      }
      try {
        await client.save(grant)
      } catch (error) {
        ctx.logger('thingsboard').warn(error)
        writeText(response, 500, 'Could not complete sign-in. Return to login and try again.\n')
        return
      }
      ctx.connection.authorizeBrowserSession(request, response, '/')
    },
  }
  ctx.effect(() => ctx.webServer.register(complete), 'thingsboard: login completion')
  const callbackSlash: WebRoute = {
    kind: 'exact',
    path: '/auth/thingsboard/',
    handler: (request, response) => {
      if (request.method !== 'GET') {
        writeText(response, 405, 'Method not allowed.\n')
        return
      }
      const url = new URL(request.url ?? '/', 'http://dsh.invalid')
      writeRedirect(response, url.searchParams.has('ticket') ? `/auth/thingsboard${url.search}` : '/login')
    },
  }
  ctx.effect(() => ctx.webServer.register(callbackSlash), 'thingsboard: callback trailing slash')
  const callback: WebRoute = {
    kind: 'exact',
    path: '/auth/thingsboard',
    handler: async (request: IncomingMessage, response: ServerResponse) => {
      const url = new URL(request.url ?? '/', 'http://dsh.invalid')
      const tickets = url.searchParams.getAll('ticket')
      const ticket = tickets[0]
      if (request.method === 'GET' && tickets.length === 0) {
        writeRedirect(response, '/login')
        return
      }
      if (request.method !== 'GET' || tickets.length !== 1 || ticket === undefined || ticket === '') {
        writeText(response, 400, 'Invalid sign-in link. Return to login and try again.\n')
        return
      }
      try {
        const grant = await redeem(ctx, config, ticket)
        await client.save(grant)
      } catch (error) {
        ctx.logger('thingsboard').warn(error)
        writeText(response, 401, 'Sign-in link expired or could not be verified. Return to login and try again.\n')
        return
      }
      ctx.connection.authorizeBrowserSession(request, response, '/')
    },
  }
  ctx.effect(() => ctx.webServer.register(callback), 'thingsboard: SSO callback')
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/thingsboard/session', methods: ['GET'], requestBody: 'buffered',
    fetch: async () => {
      const grant = await client.session()
      return grant === undefined ? json({ code: 'not-signed-in' }, 401) : json({ user: userProjection(grant.user) })
    },
  }), 'thingsboard: session endpoint')
  const logout: WebRoute = {
    kind: 'exact',
    path: '/auth/thingsboard/logout',
    handler: async (request, response) => {
      if (request.method !== 'POST' || !sameOrigin(request)) {
        writeJson(response, 403, { code: 'forbidden' })
        return
      }
      await ctx.credentials.deleteRecord(SESSION_KEY)
      ctx.connection.clearBrowserSession(request, response, '/login')
    },
  }
  ctx.effect(() => ctx.webServer.register(logout), 'thingsboard: logout endpoint')
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/thingsboard/dashboard/overview', methods: ['GET'], requestBody: 'buffered',
    fetch: () => client.overview(),
  }), 'thingsboard: overview endpoint')
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/thingsboard/dashboard/usage', methods: ['GET'], requestBody: 'buffered',
    fetch: (request) => {
      const value = new URL(request.url).searchParams.get('metric')
      if (value === null || !Object.hasOwn(METRICS, value)) return Promise.resolve(json({ code: 'invalid-metric' }, 400))
      return client.usage(value as Metric)
    },
  }), 'thingsboard: usage endpoint')
}
