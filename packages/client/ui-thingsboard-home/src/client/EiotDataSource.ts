/** Live browser data source bridging `eiot` PostgreSQL state and ThingsBoard REST telemetry/alarms. */
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'

export interface LivePreset {
  readonly id: string
  readonly presetKey: string
  readonly displayName: string
  readonly versionLabel: string
  readonly runtimePresetId: string
  readonly publishedAt: string
  readonly agentCount: number
  readonly model: string
  readonly persona: string
  readonly description: string
  readonly evalScore: string
  readonly skills: readonly string[]
  readonly tools: readonly string[]
  readonly knowledge: readonly string[]
}

export interface LiveAgent {
  readonly id: string
  readonly plantAssetId: string
  readonly name: string
  readonly scopeKind: 'line' | 'process' | 'equipment'
  readonly responsibility: string
  readonly presetVersionId: string
  readonly presetKey: string
  readonly presetVersionLabel: string
  readonly presetDisplayName: string
  readonly enabled: boolean
  readonly revision: number
  readonly targetIds: readonly string[]
  readonly targetCount: number
  readonly runCount: number
  readonly latestSummary: string
  readonly updatedAt: string
  readonly skills: readonly string[]
  readonly tools: readonly string[]
  readonly knowledge: readonly string[]
}

export interface LiveRun {
  readonly id: string
  readonly agentId: string
  readonly agentName: string
  readonly presetVersionId: string
  readonly presetKey: string
  readonly presetVersionLabel: string
  readonly targetType: string
  readonly targetId: string
  readonly triggerKind: string
  readonly status: string
  readonly failureCode: string | null
  readonly summary: string
  readonly dshSessionId: string | null
  readonly createdAt: string
  readonly startedAt: string | null
  readonly finishedAt: string | null
}

export interface LiveHierarchyAsset {
  readonly id: string
  readonly name: string
  readonly type: string
  readonly label: string
}

export interface LiveHierarchyEquipment {
  readonly id: string
  readonly name: string
  readonly label: string
  readonly processId: string
  readonly processName: string
  readonly deviceCount: number
}

export interface LiveHierarchyProcess {
  readonly id: string
  readonly name: string
  readonly label: string
  readonly lineId?: string | null
  readonly lineName?: string
  readonly deviceCount: number
  readonly equipment: readonly LiveHierarchyEquipment[]
}

export interface LiveHierarchyLine {
  readonly id: string
  readonly name: string
  readonly label: string
  readonly processCount: number
  readonly equipmentCount: number
  readonly deviceCount: number
}

export interface LiveHierarchy {
  readonly plant: LiveHierarchyAsset | null
  readonly line: LiveHierarchyAsset | null
  readonly lines?: readonly LiveHierarchyLine[]
  readonly processes: readonly LiveHierarchyProcess[]
  readonly totalEquipment: number
  readonly totalDevices?: number
  readonly fetchedAt: number
}

export interface LiveEquipmentDevice {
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

export interface LiveEquipmentTelemetry {
  readonly status: 'loading' | 'ready' | 'error'
  readonly devices: readonly LiveEquipmentDevice[]
  readonly fetchedAt?: number
}

export interface LiveAlarm {
  readonly id: string
  readonly type: string
  readonly severity: string
  readonly status: string
  readonly originatorId: string
  readonly originatorType: string
  readonly originatorName: string
  readonly createdTime: number
}

export interface LiveTimeseries {
  readonly status: 'idle' | 'loading' | 'ready' | 'error'
  readonly deviceId?: string
  readonly deviceName?: string
  readonly key?: string
  readonly unit?: string
  readonly points: readonly { readonly ts: number; readonly value: number }[]
}

export interface EiotDataSnapshot {
  readonly dbStatus: 'loading' | 'ready' | 'unconfigured' | 'error'
  readonly tbStatus: 'loading' | 'ready' | 'error'
  readonly presets: readonly LivePreset[]
  readonly agents: readonly LiveAgent[]
  readonly runs: readonly LiveRun[]
  readonly hierarchy: LiveHierarchy | null
  readonly alarms: readonly LiveAlarm[]
  readonly equipmentTelemetry: Readonly<Record<string, LiveEquipmentTelemetry>>
  readonly deviceSeries: LiveTimeseries
  readonly updatedAt: number | null
}

export interface EiotDataSource {
  readonly observable: HostObservable<EiotDataSnapshot>
  readonly refresh: (forceHierarchy?: boolean) => Promise<void>
  readonly updateAgent: (agentId: string, patch: { readonly enabled?: boolean; readonly presetVersionId?: string }) => Promise<boolean>
  readonly deployAgent: (input: {
    readonly plantAssetId: string
    readonly name: string
    readonly scopeKind: 'line' | 'process' | 'equipment'
    readonly responsibility: string
    readonly presetVersionId?: string
    readonly targetAssetIds: readonly string[]
  }) => Promise<boolean>
  readonly createRun: (input: {
    readonly agentId: string
    readonly targetId?: string
    readonly triggerKind?: 'manual' | 'alarm' | 'scheduled' | 'continue_chat'
    readonly summary?: string
  }) => Promise<boolean>
  readonly loadEquipmentTelemetry: (assetId: string, force?: boolean) => Promise<void>
  readonly loadDeviceTimeseries: (deviceId: string, deviceName: string, key: string, unit: string, hours?: number) => Promise<void>
  readonly dispose: () => void
}

interface StateApiResponse {
  readonly status?: 'ready' | 'unconfigured' | 'error'
  readonly presets?: readonly LivePreset[]
  readonly agents?: readonly LiveAgent[]
  readonly runs?: readonly LiveRun[]
}

interface AlarmsApiResponse {
  readonly alarms?: readonly LiveAlarm[]
}

interface EquipmentTelemetryApiResponse {
  readonly devices?: readonly LiveEquipmentDevice[]
  readonly fetchedAt?: number
}

interface TimeseriesApiResponse {
  readonly points?: readonly { readonly ts: number; readonly value: number }[]
}

/**
 * Create the live browser data source for EIoT PostgreSQL state and ThingsBoard REST data.
 * @returns Observable snapshot handle plus live refresh, mutation, and telemetry loaders.
 */
export function createEiotDataSource(): EiotDataSource {
  let snapshot: EiotDataSnapshot = {
    dbStatus: 'loading',
    tbStatus: 'loading',
    presets: [],
    agents: [],
    runs: [],
    hierarchy: null,
    alarms: [],
    equipmentTelemetry: {},
    deviceSeries: { status: 'idle', points: [] },
    updatedAt: null,
  }
  let disposed = false
  const isDisposed = (): boolean => disposed
  let activeRefresh: AbortController | undefined
  let activeSeries: AbortController | undefined
  const listeners = new Set<() => void>()

  const publish = (next: EiotDataSnapshot): void => {
    snapshot = next
    listeners.forEach((listener) => { listener() })
  }

  const updateSnapshot = (updater: (current: EiotDataSnapshot) => EiotDataSnapshot): void => {
    publish(updater(snapshot))
  }

  const refresh = async (forceHierarchy = false): Promise<void> => {
    if (disposed) return
    activeRefresh?.abort()
    const controller = new AbortController()
    activeRefresh = controller
    const signal = controller.signal

    const stateTask = fetch('/api/thingsboard/eiot/state', { signal })
      .then(async (response): Promise<{
        readonly dbStatus: 'ready' | 'unconfigured' | 'error'
        readonly presets: readonly LivePreset[]
        readonly agents: readonly LiveAgent[]
        readonly runs: readonly LiveRun[]
      }> => {
        if (!response.ok) return { dbStatus: 'error', presets: [], agents: [], runs: [] }
        const body = await response.json() as StateApiResponse
        if (body.status === 'unconfigured') return { dbStatus: 'unconfigured', presets: [], agents: [], runs: [] }
        if (body.status === 'error') return { dbStatus: 'error', presets: [], agents: [], runs: [] }
        return {
          dbStatus: 'ready',
          presets: Array.isArray(body.presets) ? body.presets : [],
          agents: Array.isArray(body.agents) ? body.agents : [],
          runs: Array.isArray(body.runs) ? body.runs : [],
        }
      })
      .catch(() => ({ dbStatus: 'error' as const, presets: [] as readonly LivePreset[], agents: [] as readonly LiveAgent[], runs: [] as readonly LiveRun[] }))

    const hierarchyUrl = forceHierarchy
      ? '/api/thingsboard/eiot/tb/hierarchy?refresh=1'
      : '/api/thingsboard/eiot/tb/hierarchy'

    const hierarchyTask = fetch(hierarchyUrl, { signal })
      .then(async (response): Promise<LiveHierarchy | null> => {
        if (!response.ok) return null
        return await response.json() as LiveHierarchy
      })
      .catch(() => null)

    const alarmsTask = fetch('/api/thingsboard/eiot/tb/alarms', { signal })
      .then(async (response): Promise<readonly LiveAlarm[] | null> => {
        if (!response.ok) return null
        const body = await response.json() as AlarmsApiResponse
        return body.alarms ?? []
      })
      .catch(() => null)

    const [stateResult, hierarchyResult, alarmsResult] = await Promise.all([stateTask, hierarchyTask, alarmsTask])
    if (isDisposed() || signal.aborted) return

    updateSnapshot(current => ({
      ...current,
      dbStatus: stateResult.dbStatus,
      presets: stateResult.dbStatus === 'ready' ? stateResult.presets : current.presets,
      agents: stateResult.dbStatus === 'ready' ? stateResult.agents : current.agents,
      runs: stateResult.dbStatus === 'ready' ? stateResult.runs : current.runs,
      tbStatus: hierarchyResult !== null ? 'ready' : (current.hierarchy !== null ? 'ready' : 'error'),
      hierarchy: hierarchyResult ?? current.hierarchy,
      alarms: alarmsResult ?? current.alarms,
      updatedAt: Date.now(),
    }))
  }

  const updateAgent: EiotDataSource['updateAgent'] = async (agentId, patch) => {
    if (disposed) return false
    try {
      const response = await fetch('/api/thingsboard/eiot/agents/update', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ agentId, ...patch }),
      })
      if (!response.ok) return false
      await refresh(false)
      return true
    } catch {
      return false
    }
  }

  const deployAgent: EiotDataSource['deployAgent'] = async (input) => {
    if (disposed) return false
    try {
      const response = await fetch('/api/thingsboard/eiot/agents', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      })
      if (!response.ok) return false
      await refresh(false)
      return true
    } catch {
      return false
    }
  }

  const createRun: EiotDataSource['createRun'] = async (input) => {
    if (disposed) return false
    try {
      const response = await fetch('/api/thingsboard/eiot/runs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      })
      if (!response.ok) return false
      await refresh(false)
      return true
    } catch {
      return false
    }
  }

  const loadEquipmentTelemetry: EiotDataSource['loadEquipmentTelemetry'] = async (assetId, force = false) => {
    if (disposed || assetId === '') return
    const existing = snapshot.equipmentTelemetry[assetId]
    if (!force && existing !== undefined && (existing.status === 'loading' || existing.status === 'ready')) return
    updateSnapshot(current => ({
      ...current,
      equipmentTelemetry: {
        ...current.equipmentTelemetry,
        [assetId]: { status: 'loading', devices: existing?.devices ?? [] },
      },
    }))
    try {
      const params = new URLSearchParams({ assetId })
      const response = await fetch(`/api/thingsboard/eiot/tb/equipment-telemetry?${params.toString()}`)
      if (isDisposed()) return
      if (!response.ok) {
        updateSnapshot(current => ({
          ...current,
          equipmentTelemetry: {
            ...current.equipmentTelemetry,
            [assetId]: { status: 'error', devices: existing?.devices ?? [] },
          },
        }))
        return
      }
      const body = await response.json() as EquipmentTelemetryApiResponse
      const devices = Array.isArray(body.devices) ? body.devices : []
      updateSnapshot(current => ({
        ...current,
        equipmentTelemetry: {
          ...current.equipmentTelemetry,
          [assetId]: { status: 'ready', devices, fetchedAt: body.fetchedAt ?? Date.now() },
        },
      }))
    } catch {
      if (isDisposed()) return
      updateSnapshot(current => ({
        ...current,
        equipmentTelemetry: {
          ...current.equipmentTelemetry,
          [assetId]: { status: 'error', devices: existing?.devices ?? [] },
        },
      }))
    }
  }

  const loadDeviceTimeseries: EiotDataSource['loadDeviceTimeseries'] = async (deviceId, deviceName, key, unit, hours = 24) => {
    if (disposed || deviceId === '' || key === '') return
    activeSeries?.abort()
    const controller = new AbortController()
    activeSeries = controller
    updateSnapshot(current => ({
      ...current,
      deviceSeries: { status: 'loading', deviceId, deviceName, key, unit, points: [] },
    }))
    try {
      const params = new URLSearchParams({ deviceId, key, hours: String(hours) })
      const response = await fetch(`/api/thingsboard/eiot/tb/timeseries?${params.toString()}`, { signal: controller.signal })
      if (isDisposed() || controller.signal.aborted) return
      if (!response.ok) {
        updateSnapshot(current => ({
          ...current,
          deviceSeries: { status: 'error', deviceId, deviceName, key, unit, points: [] },
        }))
        return
      }
      const body = await response.json() as TimeseriesApiResponse
      updateSnapshot(current => ({
        ...current,
        deviceSeries: {
          status: 'ready',
          deviceId,
          deviceName,
          key,
          unit,
          points: Array.isArray(body.points) ? body.points : [],
        },
      }))
    } catch {
      if (isDisposed() || controller.signal.aborted) return
      updateSnapshot(current => ({
        ...current,
        deviceSeries: { status: 'error', deviceId, deviceName, key, unit, points: [] },
      }))
    }
  }

  const timer = typeof window !== 'undefined'
    ? window.setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') void refresh(false)
    }, 60_000)
    : undefined

  void refresh(false)

  return {
    observable: {
      getSnapshot: () => snapshot,
      subscribe(listener) {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
    },
    refresh,
    updateAgent,
    deployAgent,
    createRun,
    loadEquipmentTelemetry,
    loadDeviceTimeseries,
    dispose() {
      disposed = true
      if (timer !== undefined) window.clearInterval(timer)
      activeRefresh?.abort()
      activeSeries?.abort()
      listeners.clear()
    },
  }
}
