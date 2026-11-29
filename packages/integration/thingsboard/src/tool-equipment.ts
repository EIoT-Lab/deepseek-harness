/**
 * Strictly-scoped single-equipment ThingsBoard tools for the `eiot-equipment` preset.
 * Every call resolves the Session's bound equipment from `ctx.eiotTarget` and rejects
 * sensors outside that equipment's direct `Contains -> DEVICE` relation set.
 *
 * @module @deepseek-ai/dsh-thingsboard/tool-equipment
 */
import type { Context } from '@deepseek-ai/cordis'
import { HarnessError } from '@deepseek-ai/dsh-llm'
import { defineTool, ToolContextUnavailableError } from '@deepseek-ai/dsh-tools'
import type { EiotTargetBinding } from './eiot-target.ts'
import type {} from './eiot-api.ts'

/** Cordis plugin name. */
export const name = 'eiot-tool-equipment'

/** Required Host services for tool registration, target lookup, and ThingsBoard queries. */
export const inject = ['tools', 'eiotTarget', 'thingsboard']

function requireBoundEquipment(ctx: Context, session: Parameters<Context['eiotTarget']['targetForSession']>[0]): EiotTargetBinding {
  const target = ctx.eiotTarget.targetForSession(session)
  if (target === null) {
    throw new HarnessError(
      'No equipment is bound to this session. Launch the conversation from an equipment card in Agent Center first.',
      'EIOT_TARGET_UNBOUND',
    )
  }
  if (target.scopeKind !== 'equipment' || target.tbEntityType !== 'ASSET') {
    throw new HarnessError(
      `This tool requires an equipment-scoped session, but the current session is bound to ${target.scopeKind} (${target.code}).`,
      'EIOT_SCOPE_DENIED',
    )
  }
  return target
}

/**
 * Register `tb_equipment_sensors` and `tb_sensor_timeseries` strictly scoped to
 * the calling Session's bound ThingsBoard equipment asset.
 * @param ctx - Preset scope context owning the tool registrations.
 */
export function apply(ctx: Context): void {
  const sensorsTool = defineTool({
    name: 'tb_equipment_sensors',
    description:
      'List sensors attached to the equipment bound to this session along with their latest ThingsBoard readings, units, telemetry keys, and data quality.',
    parameters: {
      filter: {
        type: 'string',
        description: 'Optional case-insensitive substring to match sensor code, label, or sensor type.',
      },
      onlyActive: {
        type: 'boolean',
        description: 'When true (default), omit sensors that have no telemetry timestamp yet.',
      },
    },
    isConcurrencySafe: () => true,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          equipmentCode: { type: 'string', required: true },
          equipmentLabel: { type: 'string', required: true },
          totalBoundSensors: { type: 'integer', required: true },
          returnedCount: { type: 'integer', required: true },
          sensors: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                deviceId: { type: 'string', required: true },
                sensorCode: { type: 'string', required: true },
                label: { type: 'string', required: true },
                type: { type: 'string', required: true },
                unit: { type: 'string', required: true },
                telemetryKey: { type: 'string', required: true },
                value: { type: 'string', required: true },
                quality: { type: 'string', required: true, enum: ['good', 'bad', 'empty'] },
                timestamp: { type: 'string', required: true },
              },
            },
          },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: [
          `Equipment ${value.equipmentCode} (${value.equipmentLabel}) — ${String(value.returnedCount)}/${String(value.totalBoundSensors)} sensors:`,
          ...value.sensors.map(s =>
            `- ${s.sensorCode} (${s.label}): ${s.value}${s.unit === '' ? '' : ` ${s.unit}`} [key=${s.telemetryKey || 'none'}, quality=${s.quality}, ts=${s.timestamp}]`),
        ].join('\n'),
      }],
    },
    async execute(args, exec) {
      const caller = exec.agent
      if (caller === undefined) {
        throw new ToolContextUnavailableError('tb_equipment_sensors requires an active agent session')
      }
      const target = requireBoundEquipment(ctx, caller.session)
      const allSensors = await ctx.thingsboard.listEquipmentSensors(target.tbEntityId)
      const needle = typeof args.filter === 'string' ? args.filter.trim().toLocaleLowerCase() : ''
      const onlyActive = args.onlyActive ?? true
      const filtered = allSensors.filter((sensor) => {
        if (onlyActive && sensor.quality === 'empty') return false
        if (needle === '') return true
        return `${sensor.name} ${sensor.label} ${sensor.type}`.toLocaleLowerCase().includes(needle)
      })
      return {
        equipmentCode: target.code,
        equipmentLabel: target.label,
        totalBoundSensors: allSensors.length,
        returnedCount: filtered.length,
        sensors: filtered.map(sensor => ({
          deviceId: sensor.id,
          sensorCode: sensor.name,
          label: sensor.label,
          type: sensor.type,
          unit: sensor.unit,
          telemetryKey: sensor.telemetryKey,
          value: sensor.value,
          quality: sensor.quality,
          timestamp: sensor.ts === null ? 'none' : new Date(sensor.ts).toISOString(),
        })),
      }
    },
  })

  const timeseriesTool = defineTool({
    name: 'tb_sensor_timeseries',
    description:
      'Query aggregated historical telemetry points and summary statistics for one sensor belonging to the equipment bound to this session.',
    parameters: {
      sensor: {
        type: 'string',
        required: true,
        description: 'Sensor tag (for example "07TIC-01101") or ThingsBoard device UUID belonging to this session\'s bound equipment.',
      },
      hours: {
        type: 'integer',
        description: 'Lookback window in hours from now (1 to 168; defaults to 24).',
      },
      key: {
        type: 'string',
        description: 'Optional telemetry key override (defaults to the sensor\'s primary PV key such as PV.CV or AI1/PV.CV).',
      },
    },
    isConcurrencySafe: () => true,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          equipmentCode: { type: 'string', required: true },
          sensorCode: { type: 'string', required: true },
          sensorLabel: { type: 'string', required: true },
          unit: { type: 'string', required: true },
          key: { type: 'string', required: true },
          hours: { type: 'integer', required: true },
          pointCount: { type: 'integer', required: true },
          min: { type: 'number' },
          max: { type: 'number' },
          avg: { type: 'number' },
          latest: { type: 'number' },
          points: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                timestamp: { type: 'string', required: true },
                value: { type: 'number', required: true },
              },
            },
          },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: [
          `Timeseries ${value.equipmentCode} / ${value.sensorCode} (${value.sensorLabel}, key=${value.key}, window=${String(value.hours)}h):`,
          value.pointCount === 0
            ? 'No valid numeric points in the requested window.'
            : `points=${String(value.pointCount)}, min=${String(value.min)}, max=${String(value.max)}, avg=${String(value.avg)}, latest=${String(value.latest)}${value.unit === '' ? '' : ` ${value.unit}`}`,
          ...value.points.map(p => `  ${p.timestamp}: ${String(p.value)}`),
        ].join('\n'),
      }],
    },
    async execute(args, exec) {
      const caller = exec.agent
      if (caller === undefined) {
        throw new ToolContextUnavailableError('tb_sensor_timeseries requires an active agent session')
      }
      const target = requireBoundEquipment(ctx, caller.session)
      const hours = typeof args.hours === 'number' ? args.hours : 24
      const result = await ctx.thingsboard.queryEquipmentSensorTimeseries(
        target.tbEntityId,
        args.sensor,
        args.key,
        hours,
      )
      const values = result.points.map(p => p.value)
      const min = values.length === 0 ? undefined : Number(Math.min(...values).toFixed(4))
      const max = values.length === 0 ? undefined : Number(Math.max(...values).toFixed(4))
      const avg = values.length === 0 ? undefined : Number((values.reduce((sum, v) => sum + v, 0) / values.length).toFixed(4))
      const latestRaw = values.at(-1)
      const latest = latestRaw === undefined ? undefined : Number(latestRaw.toFixed(4))
      return {
        equipmentCode: target.code,
        sensorCode: result.sensorCode,
        sensorLabel: result.sensorLabel,
        unit: result.unit,
        key: result.key,
        hours: result.hours,
        pointCount: result.points.length,
        ...(min === undefined ? {} : { min }),
        ...(max === undefined ? {} : { max }),
        ...(avg === undefined ? {} : { avg }),
        ...(latest === undefined ? {} : { latest }),
        points: result.points.map(p => ({
          timestamp: new Date(p.ts).toISOString(),
          value: Number(p.value.toFixed(4)),
        })),
      }
    },
  })

  ctx.tools.register(sensorsTool)
  ctx.tools.register(timeseriesTool)
}
