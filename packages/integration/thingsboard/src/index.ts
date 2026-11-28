/** ThingsBoard authentication, branded sign-in, and dashboard data owned by one DSH Host. */

import { createHash, randomBytes } from 'node:crypto'
import { openAsBlob } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { credentialKey, credentialRef } from '@deepseek-ai/dsh-credentials'
import type { CredentialRecord } from '@deepseek-ai/dsh-credentials'
import type {} from '@deepseek-ai/dsh-client-connection'
import type { PeerScope } from '@deepseek-ai/dsh-typert-protocol'
import { PersonalWorkspaces } from './personal-workspaces.ts'
import type { WebRoute } from '@deepseek-ai/dsh-host-webserver'
import { z as wire } from 'zod'
import { LOGIN_PAGE_CSS, LOGIN_PAGE_HTML, LOGIN_PAGE_JAVASCRIPT } from './login-page.ts'

const SESSION_KEY = credentialKey('thingsboard', 'default')

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface PrincipalMap {
    /** User verified by the configured ThingsBoard instance. */
    thingsboard: { readonly kind: 'thingsboard'; readonly userId: string }
  }
}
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
  readonly instanceId?: string
  /** Issue restricted browser Peers and retain each grant in its login scope. */
  readonly sharedBrowser?: boolean
  /** Host directory for personal chat workspaces in the shared browser profile. */
  readonly sharedWorkspaceRoot?: string
  /** Maximum wait for each ThingsBoard authentication request. */
  readonly requestTimeoutMs: number
  /** Lifetime of the one-time browser-session completion token. */
  readonly loginCompletionTtlSeconds: number
  /** ThingsBoard device UUID for the R-01 pilot. */
  readonly r01DeviceId?: string
  /** Temperature telemetry key whose values are in degrees Celsius. */
  readonly r01TemperatureKey?: string
  /** Use the EIoT navigation and header in browser builds. */
  readonly eiotShell?: boolean
  /** Directory containing the chem_vis manifest and factory GLB. */
  readonly chemVisModelsDir?: string
}

/** Loader validation for ThingsBoard deployment settings. */
export const Config: z<Config> = z.object({
  baseUrl: z.string().role('url').required(),
  ssoExchangeUrl: z.string().role('url').required(),
  ssoExchangeSecretEnv: z.string().default('SSO_EXCHANGE_SECRET'),
  instanceId: z.string(),
  sharedBrowser: z.boolean().default(false),
  sharedWorkspaceRoot: z.string(),
  requestTimeoutMs: z.number().min(1000).max(60000).default(10000),
  loginCompletionTtlSeconds: z.number().min(10).max(300).default(60),
  r01DeviceId: z.string(),
  r01TemperatureKey: z.string(),
  eiotShell: z.boolean().default(false),
  chemVisModelsDir: z.string(),
})

const plantManifest = wire.object({
  provenance: wire.object({ mode: wire.literal('concept_only') }),
  units: wire.array(wire.object({
    id: wire.string(), name: wire.string(), center: wire.tuple([wire.number(), wire.number()]),
  })),
  equipment: wire.array(wire.object({
    id: wire.string(), name: wire.string(), unit_id: wire.string(),
  })),
})

function registerPlantModel(ctx: Context, directory: string | undefined, allowPeer: (peer: PeerScope) => boolean): void {
  const options = { methods: ['GET'] as const, requestBody: 'buffered' as const, allowPeer }
  ctx.effect(() => ctx.connection.fetch.register({
    ...options,
    path: '/api/thingsboard/eiot/plant/manifest',
    fetch: async () => {
      if (directory === undefined) return json({ code: 'model-not-configured' }, 404)
      try {
        return json(plantManifest.parse(JSON.parse(await readFile(join(directory, 'factory.manifest.json'), 'utf8'))))
      } catch (error) {
        ctx.logger('thingsboard').warn(error)
        return json({ code: 'model-unavailable' }, 503)
      }
    },
  }), 'thingsboard: plant manifest')
  ctx.effect(() => ctx.connection.fetch.register({
    ...options,
    path: '/api/thingsboard/eiot/plant/model.glb',
    fetch: async () => {
      if (directory === undefined) return json({ code: 'model-not-configured' }, 404)
      try {
        const model = await openAsBlob(join(directory, 'factory-concept.glb'), { type: 'model/gltf-binary' })
        return new Response(model, {
          headers: { 'content-length': String(model.size), 'cache-control': 'private, no-store, no-transform' },
        })
      } catch (error) {
        ctx.logger('thingsboard').warn(error)
        return json({ code: 'model-unavailable' }, 503)
      }
    },
  }), 'thingsboard: plant model')
}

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
  private refreshPending: Promise<wire.infer<typeof grantSchema> | undefined> | undefined

  constructor(
    private readonly ctx: Context,
    private readonly config: Config,
    private readonly scoped?: { grant: wire.infer<typeof grantSchema>; signal: AbortSignal },
  ) {}

  async session(): Promise<wire.infer<typeof grantSchema> | undefined> {
    if (this.scoped !== undefined) return this.scoped.signal.aborted ? undefined : this.scoped.grant
    return grantFromRecord(await this.ctx.credentials.readRecord(SESSION_KEY))
  }

  async save(grant: wire.infer<typeof grantSchema>): Promise<void> {
    if (this.scoped !== undefined) {
      if (!this.scoped.signal.aborted) this.scoped.grant = grant
      return
    }
    await this.ctx.credentials.modifyRecord(SESSION_KEY, () => Promise.resolve({ kind: 'grant', payload: grant }))
  }

  async request(path: string, init?: RequestInit): Promise<Response> {
    const grant = await this.session()
    if (grant === undefined) return new Response('ThingsBoard sign-in required', { status: 401 })
    const send = (token: string) => {
      const headers = new Headers(init?.headers)
      headers.set('X-Authorization', `Bearer ${token}`)
      const timeout = AbortSignal.timeout(this.config.requestTimeoutMs)
      const signals = [timeout, init?.signal, this.scoped?.signal].filter(signal => signal != null)
      return fetch(`${this.config.baseUrl.replace(/\/$/u, '')}/api${path}`, { ...init, headers, signal: AbortSignal.any(signals) })
    }
    const first = await send(grant.accessToken)
    if (first.status !== 401) return first
    await first.body?.cancel()
    if (this.scoped !== undefined) {
      const next = await this.refreshScoped(grant)
      return next === undefined ? new Response('ThingsBoard sign-in expired', { status: 401 }) : send(next.accessToken)
    }
    const next = await this.refreshGrant(grant)
    return next === undefined ? new Response('ThingsBoard sign-in expired', { status: 401 }) : send(next.accessToken)
  }

  private async refreshScoped(grant: wire.infer<typeof grantSchema>): Promise<wire.infer<typeof grantSchema> | undefined> {
    const current = await this.session()
    if (current !== grant) return current
    this.refreshPending ??= this.refreshGrant(grant).finally(() => { this.refreshPending = undefined })
    return this.refreshPending
  }

  private async refreshGrant(grant: wire.infer<typeof grantSchema>): Promise<wire.infer<typeof grantSchema> | undefined> {
    const timeout = AbortSignal.timeout(this.config.requestTimeoutMs)
    const refreshed = await fetch(`${this.config.baseUrl.replace(/\/$/u, '')}/api/auth/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: grant.refreshToken }),
      signal: this.scoped === undefined ? timeout : AbortSignal.any([timeout, this.scoped.signal]),
    })
    if (!refreshed.ok) return undefined
    const pair = tokenPairSchema.parse(await refreshed.json())
    const next = { ...grant, accessToken: pair.token, refreshToken: pair.refreshToken }
    await this.save(next)
    return this.scoped?.signal.aborted ? undefined : next
  }

  async r01Temperature(deviceId: string, key: string): Promise<Response> {
    const endTs = Date.now()
    const startTs = endTs - 86_400_000
    const params = new URLSearchParams({
      keys: key, startTs: String(startTs), endTs: String(endTs),
      agg: 'AVG', interval: '3600000', limit: '24', orderBy: 'ASC',
    })
    const upstream = await this.request(`/plugins/telemetry/DEVICE/${deviceId}/values/timeseries?${params}`)
    if (!upstream.ok) {
      const status = upstream.status === 401 || upstream.status === 403 ? upstream.status : 502
      return json({ code: 'telemetry-unavailable' }, status)
    }
    const rows = telemetrySchema.parse(await upstream.json())[key] ?? []
    const points = rows.flatMap(({ ts, value }) => {
      const numeric = typeof value === 'string' && value.trim() === '' ? NaN : Number(value)
      return Number.isFinite(numeric) && ts >= startTs && ts <= endTs ? [{ ts, value: numeric }] : []
    }).sort((a, b) => a.ts - b.ts).slice(0, 24)
    return json({ startTs, endTs, points })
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
    body: JSON.stringify(config.sharedBrowser ? { ticket } : { ticket, instanceId: config.instanceId }),
    signal: AbortSignal.timeout(config.requestTimeoutMs),
  })
  if (!response.ok) throw new Error(`thingsboard: SSO ticket exchange failed with ${String(response.status)}`)
  const payload: unknown = await response.json()
  if (config.sharedBrowser) {
    const pair = grantSchema.pick({ accessToken: true, refreshToken: true }).parse(payload)
    const user = await authenticatedUser(config, pair.accessToken)
    return { version: 1, instanceId: userId(user), ...pair, user }
  }
  const grant = grantSchema.parse(payload)
  if (grant.instanceId !== config.instanceId || userId(grant.user) !== config.instanceId) {
    throw new Error('thingsboard: SSO identity does not match this DSH instance')
  }
  return grant
}

async function authenticatedUser(config: Config, accessToken: string): Promise<wire.infer<typeof userSchema>> {
  const response = await fetch(`${config.baseUrl.replace(/\/$/u, '')}/api/auth/user`, {
    headers: { 'X-Authorization': `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(config.requestTimeoutMs),
  })
  if (!response.ok) throw new Error('thingsboard: could not verify authenticated user')
  return userSchema.parse(await response.json())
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

    const user = await authenticatedUser(config, pair.data.token)
    const identity = userId(user)
    if (!config.sharedBrowser && identity !== config.instanceId) return { code: 'invalid-credentials' }
    return {
      grant: {
        version: 1,
        instanceId: identity,
        accessToken: pair.data.token,
        refreshToken: pair.data.refreshToken,
        user,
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
  if (!config.sharedBrowser && !config.instanceId) throw new Error('Configure the ThingsBoard instance user ID for legacy sign-in')
  const { r01DeviceId, r01TemperatureKey } = config
  if (r01DeviceId !== undefined || r01TemperatureKey !== undefined) {
    if (r01DeviceId === undefined || !wire.uuid().safeParse(r01DeviceId).success
      || r01TemperatureKey === undefined || !/^[\w.-]{1,128}$/.test(r01TemperatureKey)
      || Object.hasOwn(Object.prototype, r01TemperatureKey)) {
      throw new Error('Configure r01DeviceId as a device UUID and r01TemperatureKey as one telemetry key')
    }
  }
  const client = new ThingsBoardClient(ctx, config)
  const workspaceRoot = config.sharedWorkspaceRoot
  let personalWorkspaces: PersonalWorkspaces | undefined
  if (config.sharedBrowser && workspaceRoot !== undefined) {
    ctx.inject(['remoteAccess', 'workspaceRegistry', 'agentPresets'], (scope) => {
      personalWorkspaces = new PersonalWorkspaces(scope, workspaceRoot)
      scope.effect(() => () => { personalWorkspaces = undefined }, 'thingsboard: personal workspace provisioning')
    })
  }
  const browserClients = new WeakMap<PeerScope, ThingsBoardClient>()
  const allowPeer = (peer: PeerScope): boolean => browserClients.has(peer)
  const servingClient = (peer: PeerScope): ThingsBoardClient | undefined => config.sharedBrowser ? browserClients.get(peer) : client
  const notSignedIn = () => json({ code: 'not-signed-in' }, 401)
  const issueSession = async (request: IncomingMessage, response: ServerResponse, grant: wire.infer<typeof grantSchema>): Promise<void> => {
    if (config.sharedBrowser) {
      if (workspaceRoot !== undefined) {
        if (personalWorkspaces === undefined) throw new Error('ThingsBoard personal workspace service is unavailable')
        await personalWorkspaces.prepare(userId(grant.user))
      }
      ctx.connection.authorizeBrowserSession(request, response, '/', {
        kind: 'thingsboard', userId: userId(grant.user),
      }, (peer) => {
        browserClients.set(peer, new ThingsBoardClient(ctx, config, { grant, signal: peer.signal }))
        peer.signal.addEventListener('abort', () => { browserClients.delete(peer) }, { once: true })
      })
      return
    }
    await client.save(grant)
    ctx.connection.authorizeBrowserSession(request, response, '/')
  }
  registerPlantModel(ctx, config.chemVisModelsDir, allowPeer)
  if (config.eiotShell === true) {
    ctx.on('webserver/index-inject', (table) => {
      table.push({ kind: 'global', name: '__DSH_EIOT_SHELL__', value: true })
    })
  }
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/thingsboard/eiot/r01/temperature', methods: ['GET'], requestBody: 'buffered',
    allowPeer,
    fetch: async (_request, peer) => {
      if (r01DeviceId === undefined || r01TemperatureKey === undefined) return json({ code: 'not-configured' }, 404)
      try {
        return await (servingClient(peer)?.r01Temperature(r01DeviceId, r01TemperatureKey) ?? notSignedIn())
      } catch (error) {
        ctx.logger('thingsboard').warn(error)
        return json({ code: 'telemetry-unavailable' }, 502)
      }
    },
  }), 'thingsboard: R-01 temperature endpoint')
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
        await issueSession(request, response, grant)
      } catch (error) {
        ctx.logger('thingsboard').warn(error)
        writeText(response, 500, 'Could not complete sign-in. Return to login and try again.\n')
        return
      }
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
        await issueSession(request, response, grant)
      } catch (error) {
        ctx.logger('thingsboard').warn(error)
        writeText(response, 401, 'Sign-in link expired or could not be verified. Return to login and try again.\n')
        return
      }
    },
  }
  ctx.effect(() => ctx.webServer.register(callback), 'thingsboard: SSO callback')
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/thingsboard/session', methods: ['GET'], requestBody: 'buffered',
    allowPeer,
    fetch: async (_request, peer) => {
      const grant = await servingClient(peer)?.session()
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
      if (!config.sharedBrowser) await ctx.credentials.deleteRecord(SESSION_KEY)
      ctx.connection.clearBrowserSession(request, response, '/login')
    },
  }
  ctx.effect(() => ctx.webServer.register(logout), 'thingsboard: logout endpoint')
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/thingsboard/dashboard/overview', methods: ['GET'], requestBody: 'buffered',
    allowPeer,
    fetch: async (_request, peer) => servingClient(peer)?.overview() ?? notSignedIn(),
  }), 'thingsboard: overview endpoint')
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/thingsboard/dashboard/usage', methods: ['GET'], requestBody: 'buffered',
    allowPeer,
    fetch: async (request, peer) => {
      const value = new URL(request.url).searchParams.get('metric')
      if (value === null || !Object.hasOwn(METRICS, value)) return Promise.resolve(json({ code: 'invalid-metric' }, 400))
      return servingClient(peer)?.usage(value as Metric) ?? notSignedIn()
    },
  }), 'thingsboard: usage endpoint')
}
