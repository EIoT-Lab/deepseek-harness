/** Unit tests for `eiotTarget` Session projection, `target-context`, and strictly-scoped `tool-equipment`. */
import { Context } from '@deepseek-ai/cordis'
import type { Agent, AgentRegistry } from '@deepseek-ai/dsh-agent'
import { brandString } from '@deepseek-ai/dsh-brand'
import { HarnessError } from '@deepseek-ai/dsh-llm'
import { SessionStore, type Session, type SessionEvent, type SessionId } from '@deepseek-ai/dsh-session'
import { SessionProjectionRegistry } from '@deepseek-ai/dsh-session-projection'
import type { AssembleContext, PromptContext } from '@deepseek-ai/dsh-system-prompt'
import type { ToolDefinition, ToolRunContext } from '@deepseek-ai/dsh-tools'
import { describe, expect, it, vi } from 'vitest'
import { registerEiotRoutes, type ThingsBoardApiBridge, type ThingsBoardRuntimeService } from '../src/eiot-api.ts'
import EiotTargetService, { type EiotTargetBinding } from '../src/eiot-target.ts'
import { apply as applyTargetContext } from '../src/target-context.ts'
import { apply as applyEquipmentTools } from '../src/tool-equipment.ts'

const R01_ASSET_ID = '24392cd0-eb94-11f1-889b-879a3a42aaa5'
const R01_TEMP_DEVICE_ID = '952c6340-7771-11f1-aed8-2b3e7af0720a'
const OTHER_EQUIP_SENSOR_ID = '9409b530-7771-11f1-aed8-2b3e7af0720a'
const AGENT_ID = '8bd831e1-99bb-452b-a99e-3dc26a0ec6cd'

const R01_BINDING: EiotTargetBinding = {
  scopeKind: 'equipment',
  tbEntityType: 'ASSET',
  tbEntityId: R01_ASSET_ID,
  code: '0701-R-01',
  label: '水合反应釜',
  processName: '水合精馏',
  agentId: AGENT_ID,
}

async function createHarness(options: {
  readonly lastTurn?: number
  readonly thingsboard?: ThingsBoardRuntimeService
} = {}) {
  const ctx = new Context()
  await ctx.plugin(SessionStore).await()
  await ctx.plugin(SessionProjectionRegistry).await()

  const registeredRoutes = new Map<string, (request: Request) => Promise<Response>>()
  const registeredTools = new Map<string, ToolDefinition>()
  const registeredContexts: PromptContext[] = []
  const liveAgents = new Map<SessionId, Agent>()

  const connection = {
    fetch: {
      register: (spec: { readonly path: string; readonly fetch: (request: Request) => Promise<Response> }) => {
        registeredRoutes.set(spec.path, spec.fetch)
        return () => { registeredRoutes.delete(spec.path) }
      },
    },
  }
  const agents: AgentRegistry = {
    get: (id: SessionId) => liveAgents.get(id),
    turnBoundaryOf: () => ({ openTurnStartSeq: null, lastTurn: options.lastTurn ?? 0 }),
  } as never

  const recordRunForSession = vi.fn().mockResolvedValue(true)
  const defaultThingsBoard: ThingsBoardRuntimeService = options.thingsboard ?? {
    listEquipmentSensors: vi.fn().mockResolvedValue([
      {
        id: R01_TEMP_DEVICE_ID,
        name: '07TIC-01101',
        label: '水合釜温度/℃',
        type: '温度',
        unit: '°C',
        telemetryKey: 'PV.CV',
        value: '39.94',
        rawValue: 39.94,
        ts: 1_795_920_002_106,
        quality: 'good',
      },
      {
        id: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',
        name: '07XV-01101',
        label: '阀门',
        type: 'scada_valve',
        unit: '',
        telemetryKey: '',
        value: '—',
        rawValue: null,
        ts: null,
        quality: 'empty',
      },
    ]),
    queryEquipmentSensorTimeseries: vi.fn().mockImplementation(async (assetId: string, sensor: string) => {
      if (assetId === R01_ASSET_ID && (sensor === '07TIC-01101' || sensor === R01_TEMP_DEVICE_ID)) {
        return {
          deviceId: R01_TEMP_DEVICE_ID,
          sensorCode: '07TIC-01101',
          sensorLabel: '水合釜温度/℃',
          unit: '°C',
          key: 'PV.CV',
          hours: 24,
          startTs: 1_795_833_600_000,
          endTs: 1_795_920_000_000,
          points: [
            { ts: 1_795_840_000_000, value: 39.5 },
            { ts: 1_795_920_000_000, value: 39.94 },
          ],
        }
      }
      throw new HarnessError(`Sensor "${sensor}" does not belong to bound equipment asset ${assetId}.`, 'EIOT_SCOPE_DENIED')
    }),
    recordRunForSession,
  }

  ctx.provide('connection', connection as never)
  ctx.provide('agents', agents)
  ctx.provide('thingsboard', defaultThingsBoard)
  ctx.provide('systemPrompt', {
    context: (entry: PromptContext) => {
      registeredContexts.push(entry)
      return () => {}
    },
  } as never)
  ctx.provide('tools', {
    register: (tool: ToolDefinition) => {
      registeredTools.set(tool.name, tool)
      return () => { registeredTools.delete(tool.name) }
    },
  } as never)

  await ctx.plugin(EiotTargetService).await()
  applyTargetContext(ctx)
  applyEquipmentTools(ctx)

  const makeSession = (idText: string): { readonly session: Session; readonly agent: Agent } => {
    const sid = brandString<SessionId>(idText)
    const session = ctx.sessions.create(sid, { meta: { cwd: '/tmp' } })
    const agent: Agent = { id: sid, session } as never
    liveAgents.set(sid, agent)
    return { session, agent }
  }

  return {
    ctx,
    registeredRoutes,
    registeredTools,
    registeredContexts,
    recordRunForSession,
    makeSession,
  }
}

describe('eiot-equipment preset & strict single-equipment scope', () => {
  it('binds equipment via eiot/target-bound, replays identically on resume, and locks after turn 1', async () => {
    const h = await createHarness()
    const recorded: SessionEvent[] = []
    h.ctx.on('session/event', (_s, event) => { recorded.push(event) })
    const { session } = h.makeSession('sess-r01-1')

    expect(h.ctx.eiotTarget.targetForSession(session)).toBeNull()
    h.ctx.eiotTarget.bindTarget(session, R01_BINDING)
    expect(h.ctx.eiotTarget.targetForSession(session)).toEqual(R01_BINDING)
    expect(recorded.some(e => e.type === 'eiot/target-bound')).toBe(true)

    // Reconstruct a fresh Session from the durable event log to prove replay equivalence
    const resumed = h.ctx.sessions.create(brandString<SessionId>('sess-r01-resumed'), {
      meta: { cwd: '/tmp' },
      seed: recorded,
    })
    expect(h.ctx.eiotTarget.targetForSession(resumed)).toEqual(R01_BINDING)

    // Once a turn has started, re-binding is rejected
    const locked = await createHarness({ lastTurn: 1 })
    const { session: started } = locked.makeSession('sess-locked')
    expect(() => locked.ctx.eiotTarget.bindTarget(started, R01_BINDING)).toThrow(HarnessError)
  })

  it('exposes POST /api/thingsboard/eiot/sessions/bind and records run with dsh_session_id', async () => {
    const h = await createHarness()
    const { session } = h.makeSession('sess-bind-http')
    const handler = h.registeredRoutes.get('/api/thingsboard/eiot/sessions/bind')
    expect(handler).toBeDefined()

    const resp = await handler!(new Request('http://dsh.local/api/thingsboard/eiot/sessions/bind', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        sessionId: 'sess-bind-http',
        ...R01_BINDING,
        createRun: true,
        summary: '巡检 0701-R-01',
      }),
    }))
    expect(resp.status).toBe(200)
    expect(h.ctx.eiotTarget.targetForSession(session)).toEqual(R01_BINDING)
    expect(h.recordRunForSession).toHaveBeenCalledWith(expect.objectContaining({
      agentId: AGENT_ID,
      targetId: R01_ASSET_ID,
      sessionId: 'sess-bind-http',
    }))
  })

  it('injects bound equipment context via eiot-target-context and reports unbound state clearly', async () => {
    const h = await createHarness()
    const ctxProvider = h.registeredContexts.find(c => c.name === 'eiot:target')
    expect(ctxProvider).toBeDefined()
    const render = ctxProvider!.text as (assemble: AssembleContext) => string

    const { session } = h.makeSession('sess-ctx')
    expect(render({ session })).toContain('No ThingsBoard equipment is bound')

    h.ctx.eiotTarget.bindTarget(session, R01_BINDING)
    const rendered = render({ session })
    expect(rendered).toContain('0701-R-01')
    expect(rendered).toContain('水合反应釜')
    expect(rendered).toContain(R01_ASSET_ID)
  })

  it('executes tb_equipment_sensors and tb_sensor_timeseries strictly for bound equipment and denies cross-equipment sensors', async () => {
    const h = await createHarness()
    const { session, agent } = h.makeSession('sess-tools')
    const sensorsTool = h.registeredTools.get('tb_equipment_sensors')!
    const tsTool = h.registeredTools.get('tb_sensor_timeseries')!
    const exec: ToolRunContext = { agent, signal: new AbortController().signal } as never

    // Unbound session fails closed
    await expect(sensorsTool.execute({}, exec)).rejects.toMatchObject({ code: 'EIOT_TARGET_UNBOUND' })

    // Bind R-01 -> sensors tool queries ONLY R-01
    h.ctx.eiotTarget.bindTarget(session, R01_BINDING)
    const sensorsResult = await sensorsTool.execute({}, exec) as {
      equipmentCode: string
      totalBoundSensors: number
      returnedCount: number
      sensors: readonly { sensorCode: string }[]
    }
    expect(sensorsResult.equipmentCode).toBe('0701-R-01')
    expect(sensorsResult.totalBoundSensors).toBe(2)
    expect(sensorsResult.returnedCount).toBe(1)
    expect(sensorsResult.sensors[0]?.sensorCode).toBe('07TIC-01101')

    // Timeseries succeeds for R-01's own sensor
    const tsResult = await tsTool.execute({ sensor: '07TIC-01101', hours: 24 }, exec) as {
      sensorCode: string
      pointCount: number
      latest: number
    }
    expect(tsResult.sensorCode).toBe('07TIC-01101')
    expect(tsResult.pointCount).toBe(2)
    expect(tsResult.latest).toBe(39.94)

    // Cross-equipment sensor is strictly denied
    await expect(tsTool.execute({ sensor: OTHER_EQUIP_SENSOR_ID, hours: 24 }, exec))
      .rejects.toMatchObject({ code: 'EIOT_SCOPE_DENIED' })
  })

  it('enforces real ThingsBoard Contains -> DEVICE membership inside ThingsBoardRuntimeService', async () => {
    const ctx = new Context()
    ctx.provide('connection', { fetch: { register: () => () => {} } } as never)
    const bridge: ThingsBoardApiBridge = {
      session: async () => ({
        user: { id: 'u1', authority: 'TENANT_ADMIN', tenantId: { id: 'ebac26d0-6964-11f1-9146-c78c3e9c6c4b' } },
      }),
      request: async (path: string) => {
        if (path.startsWith('/relations/info')) {
          return Response.json([
            { from: { entityType: 'ASSET', id: R01_ASSET_ID }, to: { entityType: 'DEVICE', id: R01_TEMP_DEVICE_ID }, type: 'Contains', toName: '07TIC-01101' },
          ])
        }
        if (path.startsWith('/devices?')) {
          return Response.json([
            { id: { id: R01_TEMP_DEVICE_ID }, name: '07TIC-01101', label: '水合釜温度/℃', type: '温度' },
          ])
        }
        return Response.json({ 'PV.CV': [{ ts: Date.now() - 1000, value: '39.94' }] })
      },
    }
    const service = registerEiotRoutes(ctx, bridge, undefined)
    await expect(service.queryEquipmentSensorTimeseries(R01_ASSET_ID, OTHER_EQUIP_SENSOR_ID, undefined, 24))
      .rejects.toMatchObject({ code: 'EIOT_SCOPE_DENIED' })
    const allowed = await service.queryEquipmentSensorTimeseries(R01_ASSET_ID, '07TIC-01101', undefined, 24)
    expect(allowed.deviceId).toBe(R01_TEMP_DEVICE_ID)
    expect(allowed.points).toHaveLength(1)
  })
})
