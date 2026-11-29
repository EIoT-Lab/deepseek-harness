/** Live EIoT PostgreSQL + ThingsBoard REST API bridge routes for the V4 Web shell. */
import { randomUUID } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import { HarnessError } from '@deepseek-ai/dsh-llm'
import { z as wire } from 'zod'
import { EiotPgClient, type PgRow } from './eiot-pg.ts'

/** One child sensor reading belonging to a ThingsBoard equipment asset. */
export interface EquipmentSensorReading {
  readonly id: string
  readonly name: string
  readonly label: string
  readonly type: string
  readonly unit: string
  readonly telemetryKey: string
  readonly value: string
  readonly rawValue: number | null
  readonly ts: number | null
  readonly quality: 'good' | 'bad' | 'empty'
}

/** Aggregated historical telemetry for one sensor belonging to a bound equipment asset. */
export interface SensorTimeseriesResult {
  readonly deviceId: string
  readonly sensorCode: string
  readonly sensorLabel: string
  readonly unit: string
  readonly key: string
  readonly hours: number
  readonly startTs: number
  readonly endTs: number
  readonly points: readonly { readonly ts: number; readonly value: number }[]
}

/** Host service provided on `ctx.thingsboard` for strictly-scoped ThingsBoard queries and run logging. */
export interface ThingsBoardRuntimeService {
  /** List child sensor devices and latest readings belonging to one equipment asset. */
  listEquipmentSensors(assetId: string): Promise<readonly EquipmentSensorReading[]>
  /**
   * Query historical timeseries strictly for one sensor that belongs to `assetId`.
   * Rejects any sensor outside `assetId`'s `Contains -> DEVICE` relation set with `EIOT_SCOPE_DENIED`.
   */
  queryEquipmentSensorTimeseries(
    assetId: string,
    sensor: string,
    key: string | undefined,
    hours: number,
  ): Promise<SensorTimeseriesResult>
  /** Record an `eiot.agent_runs` row linked to a live DSH `sessionId` when the `eiot` DB is configured. */
  recordRunForSession(input: {
    readonly agentId: string
    readonly targetId: string
    readonly sessionId: string
    readonly triggerKind: 'manual' | 'alarm' | 'scheduled' | 'continue_chat'
    readonly summary?: string
  }): Promise<boolean>
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    thingsboard: ThingsBoardRuntimeService
  }
}

/** Minimal authenticated ThingsBoard client contract needed by EIoT API routes. */
export interface ThingsBoardApiBridge {
  /** Read the current signed-in ThingsBoard grant, including tenant and user ids. */
  session(): Promise<{
    readonly user: {
      readonly id: string | { readonly id: string }
      readonly authority: 'SYS_ADMIN' | 'TENANT_ADMIN' | 'CUSTOMER_USER'
      readonly tenantId?: { readonly id: string } | null | undefined
      readonly customerId?: { readonly id: string } | null | undefined
    }
  } | undefined>
  /** Send an authenticated request to a ThingsBoard `/api/...` path. */
  request(path: string, init?: RequestInit): Promise<Response>
}

interface HierarchyAsset {
  readonly id: string
  readonly name: string
  readonly type: string
  readonly label: string
}

interface HierarchyEquipment {
  readonly id: string
  readonly name: string
  readonly label: string
  readonly processId: string
  readonly processName: string
  readonly deviceCount: number
}

interface HierarchyProcess {
  readonly id: string
  readonly name: string
  readonly label: string
  readonly lineId: string | null
  readonly lineName: string
  readonly deviceCount: number
  readonly equipment: readonly HierarchyEquipment[]
}

interface HierarchyLine {
  readonly id: string
  readonly name: string
  readonly label: string
  readonly processCount: number
  readonly equipmentCount: number
  readonly deviceCount: number
}

interface HierarchyPayload {
  readonly plant: HierarchyAsset | null
  readonly line: HierarchyAsset | null
  readonly lines: readonly HierarchyLine[]
  readonly processes: readonly HierarchyProcess[]
  readonly totalEquipment: number
  readonly totalDevices: number
  readonly fetchedAt: number
}

const MAX_JSON_BODY_BYTES = 16 * 1024
const HIERARCHY_TTL_MS = 60_000
const TELEMETRY_KEY_PRIORITY = ['PV.CV', 'AI1/PV.CV', 'PV_D.CV', 'AV', 'OUT.CV'] as const

const assetPageSchema = wire.object({
  data: wire.array(wire.object({
    id: wire.object({ id: wire.string().min(1) }),
    name: wire.string().min(1),
    type: wire.string().min(1),
    label: wire.string().nullish(),
  }).loose()),
}).loose()

const relationSchema = wire.array(wire.object({
  from: wire.object({ entityType: wire.string(), id: wire.string() }),
  to: wire.object({ entityType: wire.string(), id: wire.string() }),
  type: wire.string(),
  toName: wire.string().nullish(),
}).loose())

const deviceListSchema = wire.array(wire.object({
  id: wire.object({ id: wire.string().min(1) }),
  name: wire.string().min(1),
  type: wire.string().min(1),
  label: wire.string().nullish(),
}).loose())

const telemetryRecordSchema = wire.record(wire.string(), wire.array(wire.object({
  ts: wire.number().int().nonnegative(),
  value: wire.union([wire.string(), wire.number(), wire.boolean(), wire.null()]),
})))

const alarmPageSchema = wire.object({
  data: wire.array(wire.object({
    id: wire.object({ id: wire.string().min(1) }),
    type: wire.string(),
    severity: wire.string(),
    status: wire.string().nullish(),
    cleared: wire.boolean().nullish(),
    acknowledged: wire.boolean().nullish(),
    originator: wire.object({ entityType: wire.string(), id: wire.string() }),
    originatorName: wire.string().nullish(),
    createdTime: wire.number().int().nonnegative(),
    details: wire.record(wire.string(), wire.unknown()).nullish(),
  }).loose()),
}).loose()

const patchAgentSchema = wire.object({
  agentId: wire.uuid(),
  enabled: wire.boolean().optional(),
  presetVersionId: wire.uuid().optional(),
}).strict()

const createAgentSchema = wire.object({
  plantAssetId: wire.uuid(),
  name: wire.string().trim().min(1).max(160),
  scopeKind: wire.enum(['line', 'process', 'equipment']),
  responsibility: wire.string().trim().min(1).max(1000),
  presetVersionId: wire.uuid().optional(),
  targetAssetIds: wire.array(wire.uuid()).min(1).max(100),
}).strict()

const createRunSchema = wire.object({
  agentId: wire.uuid(),
  targetId: wire.uuid().optional(),
  triggerKind: wire.enum(['manual', 'alarm', 'scheduled', 'continue_chat']).default('manual'),
  summary: wire.string().max(2000).optional(),
}).strict()

function json(value: unknown, status = 200): Response {
  return Response.json(value, { status, headers: { 'cache-control': 'no-store' } })
}

function userUuid(id: string | { readonly id: string }): string {
  return typeof id === 'string' ? id : id.id
}

async function readJsonBody(request: Request): Promise<unknown> {
  const text = await request.text()
  if (Buffer.byteLength(text, 'utf8') > MAX_JSON_BODY_BYTES) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function parseJsonObject(raw: string | null | undefined): Record<string, unknown> {
  if (raw === null || raw === undefined || raw === '') return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

function stringList(value: unknown): readonly string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function inferUnit(label: string, deviceType: string): string {
  const slashIdx = label.lastIndexOf('/')
  if (slashIdx >= 0 && slashIdx < label.length - 1) {
    const tail = label.slice(slashIdx + 1).trim()
    if (tail.length > 0 && tail.length <= 12) return tail.replaceAll('℃', '°C')
  }
  const byType: Readonly<Record<string, string>> = {
    温度: '°C',
    压力: 'kPa',
    液位: '%',
    流量: 'kg/h',
    频率: 'Hz',
    电流: 'A',
    成分分析: '%',
    酸碱度: 'pH',
  }
  return byType[deviceType] ?? ''
}

function formatNumeric(value: number): string {
  if (!Number.isFinite(value)) return '—'
  const abs = Math.abs(value)
  if (abs >= 1000) return value.toFixed(1)
  if (abs >= 10) return value.toFixed(2)
  return Number.isInteger(value) ? String(value) : value.toFixed(3)
}

function extractPrimaryTelemetry(
  record: Readonly<Record<string, readonly { readonly ts: number; readonly value: string | number | boolean | null }[]>>,
): { readonly key: string; readonly rawValue: number | null; readonly text: string; readonly ts: number | null; readonly bad: boolean } {
  const entries = Object.entries(record)
  for (const preferred of TELEMETRY_KEY_PRIORITY) {
    const list = record[preferred]
    const head = list?.[0]
    if (head !== undefined && head.value !== null) {
      const numeric = Number(head.value)
      if (Number.isFinite(numeric)) {
        const bad = Math.abs(numeric) >= 1_000_000
        return { key: preferred, rawValue: numeric, text: bad ? 'BAD' : formatNumeric(numeric), ts: head.ts, bad }
      }
      return { key: preferred, rawValue: null, text: String(head.value), ts: head.ts, bad: false }
    }
  }
  for (const [key, list] of entries) {
    if (key === 'quality' || key === 'sourceTime') continue
    const head = list[0]
    if (head === undefined || head.value === null) continue
    const numeric = Number(head.value)
    if (Number.isFinite(numeric)) {
      const bad = Math.abs(numeric) >= 1_000_000
      return { key, rawValue: numeric, text: bad ? 'BAD' : formatNumeric(numeric), ts: head.ts, bad }
    }
    return { key, rawValue: null, text: String(head.value), ts: head.ts, bad: false }
  }
  return { key: '', rawValue: null, text: '—', ts: null, bad: false }
}

function parsePgTextArray(raw: string | null | undefined): readonly string[] {
  if (raw === null || raw === undefined || raw === '' || raw === '{}') return []
  const inner = raw.startsWith('{') && raw.endsWith('}') ? raw.slice(1, -1) : raw
  if (inner === '') return []
  return inner.split(',').map(item => item.replace(/^"|"$/gu, '')).filter(Boolean)
}

async function fetchAssetsByType(
  bridge: ThingsBoardApiBridge,
  authority: 'SYS_ADMIN' | 'TENANT_ADMIN' | 'CUSTOMER_USER',
  customerId: string | undefined,
  assetType: string,
): Promise<readonly HierarchyAsset[]> {
  const base = authority === 'CUSTOMER_USER' && customerId !== undefined
    ? `/customer/${encodeURIComponent(customerId)}/assets`
    : '/tenant/assets'
  const params = new URLSearchParams({ pageSize: '200', page: '0', type: assetType })
  const response = await bridge.request(`${base}?${params.toString()}`)
  if (!response.ok) return []
  const parsed = assetPageSchema.safeParse(await response.json())
  if (!parsed.success) return []
  return parsed.data.data.map(item => ({
    id: item.id.id,
    name: item.name,
    type: item.type,
    label: (item.label ?? '').trim() || item.name,
  }))
}

async function fetchContainsRelations(
  bridge: ThingsBoardApiBridge,
  fromId: string,
): Promise<readonly { readonly toType: string; readonly toId: string; readonly toName: string }[]> {
  const params = new URLSearchParams({ fromId, fromType: 'ASSET', relationType: 'Contains' })
  const response = await bridge.request(`/relations/info?${params.toString()}`)
  if (!response.ok) return []
  const parsed = relationSchema.safeParse(await response.json())
  if (!parsed.success) return []
  return parsed.data.map(rel => ({
    toType: rel.to.entityType,
    toId: rel.to.id,
    toName: (rel.toName ?? '').trim(),
  }))
}

async function mapPool<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array<R>(items.length)
  let nextIndex = 0
  const worker = async (): Promise<void> => {
    while (nextIndex < items.length) {
      const idx = nextIndex++
      const item = items[idx]
      if (item !== undefined) results[idx] = await fn(item)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

function projectPresetRow(row: PgRow) {
  const def = parseJsonObject(row.definition)
  return {
    id: row.id ?? '',
    presetKey: row.preset_key ?? '',
    displayName: row.display_name ?? '',
    versionLabel: row.version_label ?? '',
    runtimePresetId: row.runtime_preset_id ?? 'standard',
    publishedAt: row.published_at ?? '',
    agentCount: Number(row.agent_count ?? '0'),
    model: typeof def.model === 'string' ? def.model : 'Qwen3-8B',
    persona: typeof def.persona === 'string' ? def.persona : '',
    description: typeof def.description === 'string' ? def.description : '',
    evalScore: typeof def.evalScore === 'string' ? def.evalScore : '—',
    skills: stringList(def.skills),
    tools: stringList(def.tools),
    knowledge: stringList(def.knowledge),
  }
}

function projectAgentRow(row: PgRow) {
  const def = parseJsonObject(row.preset_definition)
  const targetIds = parsePgTextArray(row.target_ids)
  return {
    id: row.id ?? '',
    plantAssetId: row.plant_asset_id ?? '',
    name: row.name ?? '',
    scopeKind: (row.scope_kind ?? 'equipment') as 'line' | 'process' | 'equipment',
    responsibility: row.responsibility ?? '',
    presetVersionId: row.preset_version_id ?? '',
    presetKey: row.preset_key ?? '',
    presetVersionLabel: row.version_label ?? '',
    presetDisplayName: row.preset_display_name ?? '',
    enabled: row.enabled === 't' || row.enabled === 'true',
    revision: Number(row.revision ?? '1'),
    targetIds,
    targetCount: targetIds.length,
    runCount: Number(row.run_count ?? '0'),
    latestSummary: row.latest_summary ?? '',
    updatedAt: row.updated_at ?? '',
    skills: stringList(def.skills),
    tools: stringList(def.tools),
    knowledge: stringList(def.knowledge),
  }
}

function projectRunRow(row: PgRow) {
  return {
    id: row.id ?? '',
    agentId: row.agent_id ?? '',
    agentName: row.agent_name ?? '',
    presetVersionId: row.preset_version_id ?? '',
    presetKey: row.preset_key ?? '',
    presetVersionLabel: row.version_label ?? '',
    targetType: row.target_type ?? 'ASSET',
    targetId: row.target_id ?? '',
    triggerKind: row.trigger_kind ?? 'manual',
    status: row.status ?? 'running',
    failureCode: row.failure_code ?? null,
    summary: row.summary ?? '',
    dshSessionId: row.dsh_session_id ?? null,
    createdAt: row.created_at ?? '',
    startedAt: row.started_at ?? null,
    finishedAt: row.finished_at ?? null,
  }
}

/**
 * Register live EIoT PostgreSQL and ThingsBoard REST bridge routes on the DSH Host.
 * @param ctx - Host Cordis context with connection fetch registry and logger.
 * @param bridge - Authenticated ThingsBoard HTTP bridge for the current Host user.
 * @param eiotDatabaseUrl - Optional PostgreSQL URL for the standalone `eiot` database.
 * @returns Runtime service for strictly-scoped equipment queries and run recording.
 */
export function registerEiotRoutes(
  ctx: Context,
  bridge: ThingsBoardApiBridge,
  eiotDatabaseUrl: string | undefined,
): ThingsBoardRuntimeService {
  const pg = eiotDatabaseUrl !== undefined && eiotDatabaseUrl.trim() !== ''
    ? new EiotPgClient(eiotDatabaseUrl.trim(), 5000)
    : undefined
  const hierarchyCache = new Map<string, HierarchyPayload>()

  const listEquipmentSensors = async (assetId: string): Promise<readonly EquipmentSensorReading[]> => {
    const rels = await fetchContainsRelations(bridge, assetId)
    const deviceRels = rels.filter(r => r.toType === 'DEVICE').slice(0, 60)
    if (deviceRels.length === 0) return []

    const deviceMeta = new Map<string, { readonly name: string; readonly label: string; readonly type: string }>()
    const idsParam = deviceRels.map(r => r.toId).join(',')
    const metaResp = await bridge.request(`/devices?deviceIds=${encodeURIComponent(idsParam)}`)
    if (metaResp.ok) {
      const parsed = deviceListSchema.safeParse(await metaResp.json())
      if (parsed.success) {
        for (const dev of parsed.data) {
          deviceMeta.set(dev.id.id, {
            name: dev.name,
            label: (dev.label ?? '').trim() || dev.name,
            type: dev.type,
          })
        }
      }
    }

    const devices = await mapPool(deviceRels, 8, async (rel): Promise<EquipmentSensorReading> => {
      const meta = deviceMeta.get(rel.toId) ?? { name: rel.toName || rel.toId, label: rel.toName || rel.toId, type: 'sensor' }
      let primary = { key: '', rawValue: null as number | null, text: '—', ts: null as number | null, bad: false }
      const resp = await bridge.request(`/plugins/telemetry/DEVICE/${encodeURIComponent(rel.toId)}/values/timeseries`)
      if (resp.ok) {
        const parsed = telemetryRecordSchema.safeParse(await resp.json())
        if (parsed.success) primary = extractPrimaryTelemetry(parsed.data)
      }
      return {
        id: rel.toId,
        name: meta.name,
        label: meta.label,
        type: meta.type,
        unit: inferUnit(meta.label, meta.type),
        telemetryKey: primary.key,
        value: primary.text,
        rawValue: primary.rawValue,
        ts: primary.ts,
        quality: primary.bad ? 'bad' : (primary.ts === null ? 'empty' : 'good'),
      }
    })
    devices.sort((a, b) => {
      const aHas = a.ts === null ? 1 : 0
      const bHas = b.ts === null ? 1 : 0
      return aHas - bHas || a.name.localeCompare(b.name)
    })
    return devices
  }

  const queryEquipmentSensorTimeseries = async (
    assetId: string,
    sensor: string,
    keyOverride: string | undefined,
    rawHours: number,
  ): Promise<SensorTimeseriesResult> => {
    const sensors = await listEquipmentSensors(assetId)
    const needle = sensor.trim().toLocaleLowerCase()
    const matched = sensors.find(s => s.id.toLocaleLowerCase() === needle || s.name.toLocaleLowerCase() === needle)
    if (matched === undefined) {
      throw new HarnessError(
        `Sensor "${sensor}" does not belong to bound equipment asset ${assetId}. Only sensors directly attached to this equipment may be queried.`,
        'EIOT_SCOPE_DENIED',
      )
    }
    const key = keyOverride !== undefined && keyOverride.trim() !== '' ? keyOverride.trim() : matched.telemetryKey
    if (key === '' || !/^[\w./-]{1,128}$/.test(key)) {
      throw new HarnessError(`Sensor "${matched.name}" has no queryable telemetry key.`, 'EIOT_NO_TELEMETRY_KEY')
    }
    const hours = Number.isFinite(rawHours) ? Math.min(168, Math.max(1, Math.round(rawHours))) : 24
    const endTs = Date.now()
    const startTs = endTs - hours * 3_600_000
    const interval = Math.max(60_000, Math.floor((hours * 3_600_000) / 24))
    const params = new URLSearchParams({
      keys: key,
      startTs: String(startTs),
      endTs: String(endTs),
      agg: 'AVG',
      interval: String(interval),
      limit: '48',
      orderBy: 'ASC',
    })
    const upstream = await bridge.request(`/plugins/telemetry/DEVICE/${encodeURIComponent(matched.id)}/values/timeseries?${params}`)
    if (!upstream.ok) {
      throw new HarnessError(`ThingsBoard telemetry query failed with status ${String(upstream.status)}`, 'TB_TELEMETRY_UNAVAILABLE')
    }
    const parsed = telemetryRecordSchema.safeParse(await upstream.json())
    const rows = parsed.success ? (parsed.data[key] ?? []) : []
    const points = rows.flatMap(({ ts, value }) => {
      const numeric = value === null ? NaN : Number(value)
      return Number.isFinite(numeric) && Math.abs(numeric) < 1_000_000 && ts >= startTs && ts <= endTs
        ? [{ ts, value: numeric }]
        : []
    }).sort((a, b) => a.ts - b.ts)
    return {
      deviceId: matched.id,
      sensorCode: matched.name,
      sensorLabel: matched.label,
      unit: matched.unit,
      key,
      hours,
      startTs,
      endTs,
      points,
    }
  }

  const resolveTenant = async () => {
    const grant = await bridge.session()
    if (grant === undefined) return { error: json({ code: 'not-signed-in' }, 401) }
    const tenantId = grant.user.tenantId?.id
    if (tenantId === undefined || tenantId === '13814000-1dd2-11b2-8080-808080808080') {
      return { error: json({ code: 'tenant-missing' }, 403) }
    }
    return {
      tenantId,
      userId: userUuid(grant.user.id),
      authority: grant.user.authority,
      customerId: grant.user.customerId?.id,
    }
  }

  // 1. GET /api/thingsboard/eiot/state — live presets, agents, runs from PostgreSQL `eiot`
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/thingsboard/eiot/state',
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async () => {
      const auth = await resolveTenant()
      if ('error' in auth) return auth.error
      if (pg === undefined) {
        return json({ status: 'unconfigured', tenantId: auth.tenantId, presets: [], agents: [], runs: [] })
      }
      try {
        const [presetRows, agentRows, runRows] = await Promise.all([
          pg.query(
            `SELECT pv.id, pv.preset_key, pv.display_name, pv.version_label, pv.runtime_preset_id,
                    pv.definition::text AS definition, pv.published_at::text AS published_at,
                    (SELECT count(*) FROM eiot.agents a WHERE a.tenant_id = pv.tenant_id AND a.preset_version_id = pv.id) AS agent_count
             FROM eiot.preset_versions pv
             WHERE pv.tenant_id = $1::uuid
             ORDER BY pv.published_at DESC, pv.preset_key ASC`,
            [auth.tenantId],
          ),
          pg.query(
            `SELECT a.id, a.plant_asset_id, a.name, a.scope_kind, a.responsibility,
                    a.preset_version_id, a.enabled, a.revision, a.updated_at::text AS updated_at,
                    pv.preset_key, pv.version_label, pv.display_name AS preset_display_name,
                    pv.definition::text AS preset_definition,
                    COALESCE((SELECT array_agg(t.tb_entity_id::text ORDER BY t.created_at)
                              FROM eiot.agent_targets t
                              WHERE t.tenant_id = a.tenant_id AND t.agent_id = a.id), ARRAY[]::text[])::text AS target_ids,
                    (SELECT count(*) FROM eiot.agent_runs r WHERE r.tenant_id = a.tenant_id AND r.agent_id = a.id) AS run_count,
                    (SELECT r.summary FROM eiot.agent_runs r
                     WHERE r.tenant_id = a.tenant_id AND r.agent_id = a.id AND r.summary IS NOT NULL
                     ORDER BY r.created_at DESC LIMIT 1) AS latest_summary
             FROM eiot.agents a
             JOIN eiot.preset_versions pv ON pv.tenant_id = a.tenant_id AND pv.id = a.preset_version_id
             WHERE a.tenant_id = $1::uuid
             ORDER BY CASE a.scope_kind WHEN 'line' THEN 1 WHEN 'process' THEN 2 ELSE 3 END, a.name ASC`,
            [auth.tenantId],
          ),
          pg.query(
            `SELECT r.id, r.agent_id, a.name AS agent_name, r.preset_version_id,
                    pv.preset_key, pv.version_label, r.target_type, r.target_id,
                    r.trigger_kind, r.status, r.failure_code, r.summary, r.dsh_session_id,
                    r.created_at::text AS created_at, r.started_at::text AS started_at, r.finished_at::text AS finished_at
             FROM eiot.agent_runs r
             JOIN eiot.agents a ON a.tenant_id = r.tenant_id AND a.id = r.agent_id
             JOIN eiot.preset_versions pv ON pv.tenant_id = r.tenant_id AND pv.id = r.preset_version_id
             WHERE r.tenant_id = $1::uuid
             ORDER BY r.created_at DESC
             LIMIT 50`,
            [auth.tenantId],
          ),
        ])
        return json({
          status: 'ready',
          tenantId: auth.tenantId,
          presets: presetRows.map(projectPresetRow),
          agents: agentRows.map(projectAgentRow),
          runs: runRows.map(projectRunRow),
        })
      } catch (error) {
        ctx.logger('thingsboard').warn(error)
        return json({ status: 'error', code: 'eiot-db-unavailable', presets: [], agents: [], runs: [] }, 502)
      }
    },
  }), 'thingsboard: eiot state endpoint')

  // 2. POST /api/thingsboard/eiot/agents/update — persist enabled / preset_version_id changes
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/thingsboard/eiot/agents/update',
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const auth = await resolveTenant()
      if ('error' in auth) return auth.error
      if (pg === undefined) return json({ code: 'eiot-db-not-configured' }, 503)
      const parsed = patchAgentSchema.safeParse(await readJsonBody(request))
      if (!parsed.success) return json({ code: 'invalid-agent-patch' }, 400)
      const { agentId, enabled, presetVersionId } = parsed.data
      if (enabled === undefined && presetVersionId === undefined) return json({ code: 'empty-patch' }, 400)
      try {
        const rows = await pg.query(
          `UPDATE eiot.agents
           SET enabled = COALESCE($3::boolean, enabled),
               preset_version_id = COALESCE($4::uuid, preset_version_id),
               revision = revision + 1,
               updated_by = $2::uuid,
               updated_at = now()
           WHERE tenant_id = $1::uuid AND id = $5::uuid
           RETURNING id, enabled, preset_version_id, revision, updated_at::text AS updated_at`,
          [auth.tenantId, auth.userId, enabled ?? null, presetVersionId ?? null, agentId],
        )
        const updated = rows[0]
        if (updated === undefined) return json({ code: 'agent-not-found' }, 404)
        return json({
          agent: {
            id: updated.id ?? agentId,
            enabled: updated.enabled === 't' || updated.enabled === 'true',
            presetVersionId: updated.preset_version_id ?? '',
            revision: Number(updated.revision ?? '1'),
            updatedAt: updated.updated_at ?? '',
          },
        })
      } catch (error) {
        ctx.logger('thingsboard').warn(error)
        return json({ code: 'eiot-db-write-failed' }, 502)
      }
    },
  }), 'thingsboard: eiot agent patch endpoint')

  // 2b. POST /api/thingsboard/eiot/agents — deploy a new Agent bound to real ThingsBoard asset UUIDs
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/thingsboard/eiot/agents',
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const auth = await resolveTenant()
      if ('error' in auth) return auth.error
      if (pg === undefined) return json({ code: 'eiot-db-not-configured' }, 503)
      const parsed = createAgentSchema.safeParse(await readJsonBody(request))
      if (!parsed.success) return json({ code: 'invalid-agent-create' }, 400)
      const { plantAssetId, name, scopeKind, responsibility, presetVersionId, targetAssetIds } = parsed.data
      try {
        let resolvedPresetId = presetVersionId
        if (resolvedPresetId === undefined) {
          const fallbackPreset = await pg.query(
            `SELECT id FROM eiot.preset_versions
             WHERE tenant_id = $1::uuid
             ORDER BY CASE preset_key WHEN 'equipment-diagnosis-preset' THEN 1 ELSE 2 END, published_at DESC
             LIMIT 1`,
            [auth.tenantId],
          )
          resolvedPresetId = fallbackPreset[0]?.id ?? undefined
        }
        if (resolvedPresetId === undefined) return json({ code: 'preset-missing' }, 409)
        const agentId = randomUUID()
        const created = await pg.query(
          `INSERT INTO eiot.agents
             (id, tenant_id, plant_asset_id, name, scope_kind, responsibility, preset_version_id,
              enabled, revision, created_by, updated_by)
           VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7::uuid, true, 1, $8::uuid, $8::uuid)
           ON CONFLICT (tenant_id, plant_asset_id, name) DO UPDATE
             SET enabled = true, updated_by = EXCLUDED.updated_by, updated_at = now()
           RETURNING id, name, scope_kind, preset_version_id, enabled, revision`,
          [agentId, auth.tenantId, plantAssetId, name, scopeKind, responsibility, resolvedPresetId, auth.userId],
        )
        const effectiveId = created[0]?.id ?? agentId
        for (const targetId of targetAssetIds) {
          await pg.query(
            `INSERT INTO eiot.agent_targets (tenant_id, agent_id, tb_entity_type, tb_entity_id)
             VALUES ($1::uuid, $2::uuid, 'ASSET', $3::uuid)
             ON CONFLICT DO NOTHING`,
            [auth.tenantId, effectiveId, targetId],
          )
        }
        return json({ agent: created[0] ?? { id: effectiveId, name, scope_kind: scopeKind } }, 201)
      } catch (error) {
        ctx.logger('thingsboard').warn(error)
        return json({ code: 'eiot-agent-create-failed' }, 502)
      }
    },
  }), 'thingsboard: eiot agent create endpoint')

  // 3. POST /api/thingsboard/eiot/runs — record a live run when triggered from UI
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/thingsboard/eiot/runs',
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const auth = await resolveTenant()
      if ('error' in auth) return auth.error
      if (pg === undefined) return json({ code: 'eiot-db-not-configured' }, 503)
      const parsed = createRunSchema.safeParse(await readJsonBody(request))
      if (!parsed.success) return json({ code: 'invalid-run-request' }, 400)
      const { agentId, targetId, triggerKind, summary } = parsed.data
      try {
        const existingHost = await pg.query(
          'SELECT id FROM eiot.user_hosts WHERE tenant_id = $1::uuid AND tb_user_id = $2::uuid LIMIT 1',
          [auth.tenantId, auth.userId],
        )
        let hostId = existingHost[0]?.id ?? undefined
        if (hostId === undefined) {
          hostId = randomUUID()
          await pg.query(
            `INSERT INTO eiot.user_hosts (id, tenant_id, tb_user_id)
             VALUES ($1::uuid, $2::uuid, $3::uuid)
             ON CONFLICT (tb_user_id) DO NOTHING`,
            [hostId, auth.tenantId, auth.userId],
          )
          const reread = await pg.query(
            'SELECT id FROM eiot.user_hosts WHERE tenant_id = $1::uuid AND tb_user_id = $2::uuid LIMIT 1',
            [auth.tenantId, auth.userId],
          )
          hostId = reread[0]?.id ?? hostId
        }
        const agentInfo = await pg.query(
          `SELECT a.preset_version_id,
                  (SELECT t.tb_entity_id::text FROM eiot.agent_targets t
                   WHERE t.tenant_id = a.tenant_id AND t.agent_id = a.id
                   ORDER BY t.created_at ASC LIMIT 1) AS primary_target_id
           FROM eiot.agents a
           WHERE a.tenant_id = $1::uuid AND a.id = $2::uuid
           LIMIT 1`,
          [auth.tenantId, agentId],
        )
        const agentRow = agentInfo[0]
        if (agentRow === undefined) return json({ code: 'agent-not-found' }, 404)
        const resolvedTargetId = targetId ?? agentRow.primary_target_id ?? undefined
        if (resolvedTargetId === undefined) return json({ code: 'agent-target-missing' }, 409)
        const runId = randomUUID()
        const requestKey = randomUUID()
        const inserted = await pg.query(
          `INSERT INTO eiot.agent_runs
             (id, tenant_id, host_id, agent_id, preset_version_id, target_type, target_id,
              trigger_kind, request_key, status, summary, created_at, started_at)
           VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, 'ASSET', $6::uuid,
                   $7, $8::uuid, 'running', $9, now(), now())
           RETURNING id, agent_id, preset_version_id, target_type, target_id, trigger_kind, status,
                     summary, created_at::text AS created_at, started_at::text AS started_at`,
          [runId, auth.tenantId, hostId, agentId, agentRow.preset_version_id ?? '', resolvedTargetId, triggerKind, requestKey, summary ?? null],
        )
        return json({ run: inserted[0] ?? { id: runId, status: 'running' } }, 201)
      } catch (error) {
        ctx.logger('thingsboard').warn(error)
        return json({ code: 'eiot-run-create-failed' }, 502)
      }
    },
  }), 'thingsboard: eiot run create endpoint')

  // 4. GET /api/thingsboard/eiot/tb/hierarchy — live Plant -> Line -> Process -> Equipment tree
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/thingsboard/eiot/tb/hierarchy',
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const auth = await resolveTenant()
      if ('error' in auth) return auth.error
      const force = new URL(request.url).searchParams.get('refresh') === '1'
      const cached = hierarchyCache.get(auth.tenantId)
      if (!force && cached !== undefined && Date.now() - cached.fetchedAt < HIERARCHY_TTL_MS) {
        return json(cached)
      }
      try {
        const [plants, lines, allProcesses, allEquipment] = await Promise.all([
          fetchAssetsByType(bridge, auth.authority, auth.customerId, '工厂'),
          fetchAssetsByType(bridge, auth.authority, auth.customerId, '产线'),
          fetchAssetsByType(bridge, auth.authority, auth.customerId, '工序'),
          fetchAssetsByType(bridge, auth.authority, auth.customerId, '设备'),
        ])
        const plant = plants[0] ?? null
        const primaryLine = lines.find(item => item.name.includes('双甘膦')) ?? lines[0] ?? null
        const processMap = new Map(allProcesses.map(item => [item.id, item]))
        const equipmentMap = new Map(allEquipment.map(item => [item.id, item]))

        const lineProcessMap = new Map<string, readonly HierarchyAsset[]>()
        await mapPool(lines, 4, async (ln) => {
          const rels = await fetchContainsRelations(bridge, ln.id)
          const resolved = rels
            .filter(r => r.toType === 'ASSET')
            .flatMap((r) => {
              const found = processMap.get(r.toId)
              return found === undefined ? [] : [found]
            })
          lineProcessMap.set(ln.id, resolved)
        })

        const primaryProcesses = primaryLine !== null && (lineProcessMap.get(primaryLine.id)?.length ?? 0) > 0
          ? (lineProcessMap.get(primaryLine.id) ?? [])
          : allProcesses

        const processes = await mapPool(primaryProcesses, 6, async (proc): Promise<HierarchyProcess> => {
          const rels = await fetchContainsRelations(bridge, proc.id)
          const eqAssets = rels
            .filter(r => r.toType === 'ASSET')
            .flatMap((r) => {
              const eq = equipmentMap.get(r.toId)
              return eq === undefined ? [] : [eq]
            })
            .sort((a, b) => a.name.localeCompare(b.name))
          const equipment = await mapPool(eqAssets, 10, async (eq): Promise<HierarchyEquipment> => {
            const devRels = await fetchContainsRelations(bridge, eq.id)
            const deviceCount = devRels.filter(r => r.toType === 'DEVICE').length
            return {
              id: eq.id,
              name: eq.name,
              label: eq.label,
              processId: proc.id,
              processName: proc.name,
              deviceCount,
            }
          })
          return {
            id: proc.id,
            name: proc.name,
            label: proc.label,
            lineId: primaryLine?.id ?? null,
            lineName: primaryLine?.name ?? '',
            deviceCount: equipment.reduce((sum, eq) => sum + eq.deviceCount, 0),
            equipment,
          }
        })

        const totalEquipment = processes.reduce((sum, proc) => sum + proc.equipment.length, 0)
        const totalDevices = processes.reduce((sum, proc) => sum + proc.deviceCount, 0)

        const enrichedLines: readonly HierarchyLine[] = lines
          .map((ln): HierarchyLine => {
            const isPrimary = primaryLine !== null && ln.id === primaryLine.id
            const procList = lineProcessMap.get(ln.id) ?? []
            return {
              id: ln.id,
              name: ln.name,
              label: ln.label,
              processCount: isPrimary ? processes.length : procList.length,
              equipmentCount: isPrimary ? totalEquipment : 0,
              deviceCount: isPrimary ? totalDevices : 0,
            }
          })
          .sort((a, b) => b.equipmentCount - a.equipmentCount || a.name.localeCompare(b.name))

        const payload: HierarchyPayload = {
          plant,
          line: primaryLine,
          lines: enrichedLines,
          processes,
          totalEquipment,
          totalDevices,
          fetchedAt: Date.now(),
        }
        hierarchyCache.set(auth.tenantId, payload)
        return json(payload)
      } catch (error) {
        ctx.logger('thingsboard').warn(error)
        return json({ code: 'tb-hierarchy-unavailable' }, 502)
      }
    },
  }), 'thingsboard: eiot hierarchy endpoint')

  // 5. GET /api/thingsboard/eiot/tb/equipment-telemetry?assetId=<uuid> — live child devices + latest telemetry
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/thingsboard/eiot/tb/equipment-telemetry',
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const auth = await resolveTenant()
      if ('error' in auth) return auth.error
      const assetId = new URL(request.url).searchParams.get('assetId')
      if (assetId === null || !wire.uuid().safeParse(assetId).success) {
        return json({ code: 'invalid-asset-id' }, 400)
      }
      try {
        const devices = await listEquipmentSensors(assetId)
        return json({ assetId, devices, fetchedAt: Date.now() })
      } catch (error) {
        ctx.logger('thingsboard').warn(error)
        return json({ code: 'tb-equipment-telemetry-unavailable' }, 502)
      }
    },
  }), 'thingsboard: eiot equipment telemetry endpoint')

  // 6. GET /api/thingsboard/eiot/tb/timeseries?deviceId=<uuid>&key=<key>&hours=24
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/thingsboard/eiot/tb/timeseries',
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const auth = await resolveTenant()
      if ('error' in auth) return auth.error
      const url = new URL(request.url)
      const deviceId = url.searchParams.get('deviceId')
      const key = url.searchParams.get('key')
      const hoursRaw = Number(url.searchParams.get('hours') ?? '24')
      const hours = Number.isFinite(hoursRaw) ? Math.min(168, Math.max(1, Math.round(hoursRaw))) : 24
      if (deviceId === null || !wire.uuid().safeParse(deviceId).success
        || key === null || !/^[\w./-]{1,128}$/.test(key)) {
        return json({ code: 'invalid-timeseries-query' }, 400)
      }
      try {
        const endTs = Date.now()
        const startTs = endTs - hours * 3_600_000
        const interval = Math.max(60_000, Math.floor((hours * 3_600_000) / 24))
        const params = new URLSearchParams({
          keys: key,
          startTs: String(startTs),
          endTs: String(endTs),
          agg: 'AVG',
          interval: String(interval),
          limit: '48',
          orderBy: 'ASC',
        })
        const upstream = await bridge.request(`/plugins/telemetry/DEVICE/${encodeURIComponent(deviceId)}/values/timeseries?${params}`)
        if (!upstream.ok) return json({ code: 'telemetry-unavailable' }, upstream.status === 401 ? 401 : 502)
        const parsed = telemetryRecordSchema.safeParse(await upstream.json())
        const rows = parsed.success ? (parsed.data[key] ?? []) : []
        const points = rows.flatMap(({ ts, value }) => {
          const numeric = value === null ? NaN : Number(value)
          return Number.isFinite(numeric) && Math.abs(numeric) < 1_000_000 && ts >= startTs && ts <= endTs
            ? [{ ts, value: numeric }]
            : []
        }).sort((a, b) => a.ts - b.ts)
        return json({ deviceId, key, startTs, endTs, points })
      } catch (error) {
        ctx.logger('thingsboard').warn(error)
        return json({ code: 'telemetry-unavailable' }, 502)
      }
    },
  }), 'thingsboard: eiot timeseries endpoint')

  // 7. GET /api/thingsboard/eiot/tb/alarms — live ThingsBoard industrial alarms
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/thingsboard/eiot/tb/alarms',
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async () => {
      const auth = await resolveTenant()
      if ('error' in auth) return auth.error
      try {
        const params = new URLSearchParams({
          pageSize: '30', page: '0', sortProperty: 'createdTime', sortOrder: 'DESC',
        })
        const response = await bridge.request(`/alarms?${params.toString()}`)
        if (!response.ok) return json({ alarms: [], status: 'error' }, response.status === 401 ? 401 : 502)
        const parsed = alarmPageSchema.safeParse(await response.json())
        if (!parsed.success) return json({ alarms: [], status: 'ready' })
        return json({
          status: 'ready',
          alarms: parsed.data.data.map(item => ({
            id: item.id.id,
            type: item.type,
            severity: item.severity,
            status: item.status ?? (item.cleared ? 'CLEARED' : 'ACTIVE'),
            originatorId: item.originator.id,
            originatorType: item.originator.entityType,
            originatorName: (item.originatorName ?? '').trim() || item.originator.id,
            createdTime: item.createdTime,
            details: item.details ?? {},
          })),
        })
      } catch (error) {
        ctx.logger('thingsboard').warn(error)
        return json({ alarms: [], status: 'error' }, 502)
      }
    },
  }), 'thingsboard: eiot alarms endpoint')

  const recordRunForSession: ThingsBoardRuntimeService['recordRunForSession'] = async (input) => {
    if (pg === undefined) return false
    const auth = await resolveTenant()
    if ('error' in auth) return false
    try {
      const existingHost = await pg.query(
        'SELECT id FROM eiot.user_hosts WHERE tenant_id = $1::uuid AND tb_user_id = $2::uuid LIMIT 1',
        [auth.tenantId, auth.userId],
      )
      let hostId = existingHost[0]?.id ?? undefined
      if (hostId === undefined) {
        hostId = randomUUID()
        await pg.query(
          `INSERT INTO eiot.user_hosts (id, tenant_id, tb_user_id)
           VALUES ($1::uuid, $2::uuid, $3::uuid)
           ON CONFLICT (tb_user_id) DO NOTHING`,
          [hostId, auth.tenantId, auth.userId],
        )
        const reread = await pg.query(
          'SELECT id FROM eiot.user_hosts WHERE tenant_id = $1::uuid AND tb_user_id = $2::uuid LIMIT 1',
          [auth.tenantId, auth.userId],
        )
        hostId = reread[0]?.id ?? hostId
      }
      const agentInfo = await pg.query(
        'SELECT preset_version_id FROM eiot.agents WHERE tenant_id = $1::uuid AND id = $2::uuid LIMIT 1',
        [auth.tenantId, input.agentId],
      )
      const presetVersionId = agentInfo[0]?.preset_version_id ?? undefined
      if (presetVersionId === undefined) return false
      await pg.query(
        `INSERT INTO eiot.agent_runs
           (id, tenant_id, host_id, agent_id, preset_version_id, target_type, target_id,
            trigger_kind, request_key, status, summary, dsh_session_id, created_at, started_at)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, 'ASSET', $6::uuid,
                 $7, $8::uuid, 'running', $9, $10, now(), now())`,
        [
          randomUUID(), auth.tenantId, hostId, input.agentId, presetVersionId, input.targetId,
          input.triggerKind, randomUUID(), input.summary ?? null, input.sessionId,
        ],
      )
      return true
    } catch (error) {
      ctx.logger('thingsboard').warn(error)
      return false
    }
  }

  return {
    listEquipmentSensors,
    queryEquipmentSensorTimeseries,
    recordRunForSession,
  }
}
