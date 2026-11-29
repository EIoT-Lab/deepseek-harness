/** Agent Center list and 5-tab Agent Detail page (EIoT OS V4) aligned with live ThingsBoard assets & `eiot` DB. */
import { useEffect, useId, useMemo, useState } from 'react'
import {
  IconAgentPresetOutlineRegular, IconChevronLeftOutlineRegular, IconClockOutlineRegular,
  IconDataOutlineRegular, IconGaugeOutlineRegular, IconLayersOutlineRegular,
  IconNewChatOutlineRegular, IconPlusOutlineRegular, IconSearchOutlineRegular,
  SegmentedTabs, Switch,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime, SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots/client'
import {
  AGENT_CATALOG, EVENT_RECORDS, MONITOR_TASKS, PRESET_CATALOG, RUN_RECORDS,
  type AgentCategory, type EquipmentType,
} from './eiot-catalog.ts'
import type {
  EiotDataSnapshot, EiotDataSource, LiveAgent, LiveEquipmentDevice,
} from './EiotDataSource.ts'
import type { createTemperatureSource } from './TemperatureSource.ts'
import css from './AgentCenter.module.css'
import v4 from './EiotV4.module.css'

const categories: readonly [AgentCategory, AgentCategory, AgentCategory] = ['agentLine', 'agentProcess', 'agentEquipment']
const equipmentTypes: readonly EquipmentType[] = ['agentReactor', 'agentTower', 'agentExchanger', 'agentPump', 'agentTank', 'agentFilter']
const icons = {
  agentLine: IconLayersOutlineRegular,
  agentProcess: IconDataOutlineRegular,
  agentEquipment: IconGaugeOutlineRegular,
}
const relationKeys = ['agentRelationAgent', 'agentRelationPreset', 'agentRelationSkill', 'agentRelationTool'] as const
const detailSections = ['overview', 'capabilities', 'monitoring', 'runs', 'settings'] as const
type DetailTab = typeof detailSections[number]

interface ChildAssetRef {
  readonly id: string
  readonly label: string
  readonly selectable: boolean
}

interface DisplayAgent {
  readonly id: string
  readonly agentId?: string
  readonly tbAssetId?: string
  readonly deployed: boolean
  readonly liveDb: boolean
  readonly liveTb: boolean
  readonly scopeKind: 'line' | 'process' | 'equipment'
  readonly category: AgentCategory
  readonly name: string
  readonly code?: string
  readonly description: string
  readonly presetVersionId: string
  readonly preset: string
  readonly presetVersion: string
  readonly enabled: boolean
  readonly revision: number
  readonly processId?: string
  readonly processUnit: string
  readonly targetAssetIds: readonly string[]
  readonly childRefs: readonly ChildAssetRef[]
  readonly processCount: number
  readonly equipmentCount: number
  readonly deviceCount: number
  readonly runCount: number
  readonly openEvents: number
  readonly latestSummary: string
  readonly equipmentType?: EquipmentType
  readonly temperature: boolean
  readonly skills: readonly string[]
  readonly tools: readonly string[]
  readonly knowledge: readonly string[]
}

function inferEquipmentType(name: string): EquipmentType | undefined {
  if (name.includes('精馏塔') || name.includes('吸收塔') || name.includes('吸收器') || name.includes('-C-') || name.includes('-X-')) {
    return 'agentTower'
  }
  if (name.includes('换热') || name.includes('冷却') || name.includes('冷凝') || name.includes('再沸') || name.includes('加热')
    || name.includes('板换') || name.includes('-E-')) return 'agentExchanger'
  if (name.includes('泵') || name.includes('-P-')) return 'agentPump'
  if (name.includes('罐') || name.includes('槽') || name.includes('稠厚') || name.includes('-V-') || name.includes('-T-')) {
    return 'agentTank'
  }
  if (name.includes('过滤') || name.includes('干燥') || name.includes('输送') || name.includes('-F-')) return 'agentFilter'
  if (name.includes('反应') || name.includes('釜') || name.includes('结晶') || name.includes('-R-') || name.includes('-CR-')) {
    return 'agentReactor'
  }
  return undefined
}

function scopeToCategory(scope: LiveAgent['scopeKind']): AgentCategory {
  if (scope === 'line') return 'agentLine'
  if (scope === 'process') return 'agentProcess'
  return 'agentEquipment'
}

function formatRunTime(iso: string | null): string {
  if (iso === null || iso === '') return '—'
  const dt = new Date(iso)
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 16)
  return dt.toLocaleString(undefined, { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function buildPolyline(values: readonly number[]): string {
  if (values.length === 0) return ''
  const minVal = Math.min(...values)
  const maxVal = Math.max(...values)
  return values.map((val, idx) => {
    const x = 16 + (values.length <= 1 ? 0 : idx / (values.length - 1) * 568)
    const y = maxVal === minVal ? 75 : 130 - (val - minVal) / (maxVal - minVal) * 105
    return `${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
}

/** Optional ThingsBoard entity metadata passed when launching a scoped Session from Agent Center. */
export interface StartConversationTarget {
  readonly scopeKind: 'line' | 'process' | 'equipment'
  readonly tbEntityId: string
  readonly code: string
  readonly label: string
  readonly processName?: string
  readonly agentId?: string
  readonly presetVersionId?: string
  readonly createRun?: boolean
}

type TempSnapshot = ReturnType<ReturnType<typeof createTemperatureSource>['observable']['getSnapshot']>
type Props = PropsRuntime<'main'> & PropsLocale<'thingsboard.home'> & InjectFace<{
  readonly openPlant: () => void
  readonly openCapabilities: () => void
  readonly refreshEiot: () => Promise<void>
  readonly updateAgent: EiotDataSource['updateAgent']
  readonly deployAgent: EiotDataSource['deployAgent']
  readonly createRun: EiotDataSource['createRun']
  readonly loadEquipmentTelemetry: EiotDataSource['loadEquipmentTelemetry']
  readonly loadDeviceTimeseries: EiotDataSource['loadDeviceTimeseries']
  readonly startConversation: (name: string, description: string, target?: StartConversationTarget) => void
  readonly useTemperature: SnapshotSelectorHook<TempSnapshot>
  readonly useEiot: SnapshotSelectorHook<EiotDataSnapshot>
}>

/** Render the V4 Agent Center aligned with live ThingsBoard lines, processes, equipment, and `eiot` DB. */
export function AgentCenter({
  openPlant, openCapabilities, refreshEiot, updateAgent, deployAgent, createRun,
  loadEquipmentTelemetry, loadDeviceTimeseries, startConversation,
  useTemperature, useEiot, useRemoteAccess, t,
}: Props) {
  const [category, setCategory] = useState<AgentCategory>('agentLine')
  const [query, setQuery] = useState('')
  const [type, setType] = useState<EquipmentType | undefined>()
  const [processFilter, setProcessFilter] = useState('')
  const [onlyDeployed, setOnlyDeployed] = useState(false)
  const [selectedId, setSelectedId] = useState<string | undefined>()
  const [detailTab, setDetailTab] = useState<DetailTab>('overview')
  const [localEnabled, setLocalEnabled] = useState<Record<string, boolean>>({})
  const [localPreset, setLocalPreset] = useState<Record<string, string>>({})
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  const [deployingId, setDeployingId] = useState<string | undefined>()
  const [autoLoadedCurveFor, setAutoLoadedCurveFor] = useState<string | undefined>()
  const [monitorState, setMonitorState] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(MONITOR_TASKS.map(task => [task.id, task.defaultEnabled])))

  const id = useId()
  const canChat = useRemoteAccess('session/create')
  const tempSnapshot = useTemperature(value => value)
  const eiot = useEiot(value => value)
  const reading = tempSnapshot.status === 'ready' ? tempSnapshot.series.points.at(-1) : undefined
  const isLiveDb = eiot.dbStatus === 'ready' && eiot.agents.length > 0
  const liveHierarchy = eiot.tbStatus === 'ready' && eiot.hierarchy !== null && eiot.hierarchy.processes.length > 0
    ? eiot.hierarchy
    : null
  const isLiveTb = liveHierarchy !== null

  const assetNameById = useMemo(() => {
    const map = new Map<string, string>()
    if (liveHierarchy?.plant !== null && liveHierarchy?.plant !== undefined) {
      map.set(liveHierarchy.plant.id, liveHierarchy.plant.label)
    }
    for (const ln of liveHierarchy?.lines ?? []) map.set(ln.id, ln.name)
    if (liveHierarchy?.line !== null && liveHierarchy?.line !== undefined) {
      map.set(liveHierarchy.line.id, liveHierarchy.line.name)
    }
    for (const proc of liveHierarchy?.processes ?? []) {
      map.set(proc.id, proc.name)
      for (const eq of proc.equipment) map.set(eq.id, `${eq.name} ${eq.label}`)
    }
    return map
  }, [liveHierarchy])

  const allAgents = useMemo((): readonly DisplayAgent[] => {
    if (liveHierarchy !== null) {
      const items: DisplayAgent[] = []
      const defaultPreset = eiot.presets[0]
      const fallbackPresetId = defaultPreset?.id ?? ''
      const fallbackPresetKey = defaultPreset?.presetKey ?? 'equipment-diagnosis-preset'
      const fallbackPresetVer = defaultPreset?.versionLabel ?? 'v1.2.1'

      const findAgent = (scope: LiveAgent['scopeKind'], assetId: string): LiveAgent | undefined =>
        eiot.agents.find(a => a.scopeKind === scope && a.targetIds.includes(assetId))

      const tbLines = liveHierarchy.lines && liveHierarchy.lines.length > 0
        ? liveHierarchy.lines
        : (liveHierarchy.line === null ? [] : [{
          id: liveHierarchy.line.id,
          name: liveHierarchy.line.name,
          label: liveHierarchy.line.label,
          processCount: liveHierarchy.processes.length,
          equipmentCount: liveHierarchy.totalEquipment,
          deviceCount: liveHierarchy.totalDevices ?? 0,
        }])

      for (const ln of tbLines) {
        const agent = findAgent('line', ln.id)
        const isPrimaryLine = liveHierarchy.line?.id === ln.id
        const childRefs: ChildAssetRef[] = isPrimaryLine
          ? liveHierarchy.processes.map(proc => ({ id: `tb-proc:${proc.id}`, label: proc.name, selectable: true }))
          : []
        items.push({
          id: `tb-line:${ln.id}`,
          ...(agent === undefined ? {} : { agentId: agent.id }),
          tbAssetId: ln.id,
          deployed: agent !== undefined,
          liveDb: isLiveDb,
          liveTb: true,
          scopeKind: 'line',
          category: 'agentLine',
          name: agent?.name ?? ln.name,
          description: agent?.responsibility ?? t('agentDefaultLineResponsibility', { name: ln.name }),
          presetVersionId: agent?.presetVersionId ?? fallbackPresetId,
          preset: agent?.presetKey ?? fallbackPresetKey,
          presetVersion: agent?.presetVersionLabel ?? fallbackPresetVer,
          enabled: agent?.enabled ?? false,
          revision: agent?.revision ?? 0,
          processUnit: liveHierarchy.plant?.label ?? t('plantName'),
          targetAssetIds: [ln.id],
          childRefs,
          processCount: ln.processCount,
          equipmentCount: ln.equipmentCount,
          deviceCount: ln.deviceCount,
          runCount: agent?.runCount ?? 0,
          openEvents: eiot.alarms.filter(alarm => alarm.originatorId === ln.id).length,
          latestSummary: agent?.latestSummary ?? '',
          temperature: false,
          skills: agent?.skills ?? defaultPreset?.skills ?? [],
          tools: agent?.tools ?? defaultPreset?.tools ?? [],
          knowledge: agent?.knowledge ?? defaultPreset?.knowledge ?? [],
        })
      }

      for (const proc of liveHierarchy.processes) {
        const agent = findAgent('process', proc.id)
        const childRefs: ChildAssetRef[] = proc.equipment.map(eq => ({
          id: `tb-eq:${eq.id}`,
          label: `${eq.name} ${eq.label}`,
          selectable: true,
        }))
        const procTargetIds = [proc.id, ...proc.equipment.map(eq => eq.id)]
        items.push({
          id: `tb-proc:${proc.id}`,
          ...(agent === undefined ? {} : { agentId: agent.id }),
          tbAssetId: proc.id,
          deployed: agent !== undefined,
          liveDb: isLiveDb,
          liveTb: true,
          scopeKind: 'process',
          category: 'agentProcess',
          name: agent?.name ?? proc.name,
          description: agent?.responsibility ?? t('agentDefaultProcResponsibility', { name: proc.name }),
          presetVersionId: agent?.presetVersionId ?? fallbackPresetId,
          preset: agent?.presetKey ?? fallbackPresetKey,
          presetVersion: agent?.presetVersionLabel ?? fallbackPresetVer,
          enabled: agent?.enabled ?? false,
          revision: agent?.revision ?? 0,
          processId: proc.id,
          processUnit: proc.lineName || liveHierarchy.line?.name || t('plantName'),
          targetAssetIds: procTargetIds,
          childRefs,
          processCount: 1,
          equipmentCount: proc.equipment.length,
          deviceCount: proc.deviceCount,
          runCount: agent?.runCount ?? 0,
          openEvents: eiot.alarms.filter(alarm => procTargetIds.includes(alarm.originatorId)).length,
          latestSummary: agent?.latestSummary ?? '',
          temperature: false,
          skills: agent?.skills ?? defaultPreset?.skills ?? [],
          tools: agent?.tools ?? defaultPreset?.tools ?? [],
          knowledge: agent?.knowledge ?? defaultPreset?.knowledge ?? [],
        })

        for (const eq of proc.equipment) {
          const eqAgent = findAgent('equipment', eq.id)
          const eqDisplay = eq.label === eq.name ? eq.name : `${eq.name} ${eq.label}`
          const eqType = inferEquipmentType(eqDisplay)
          items.push({
            id: `tb-eq:${eq.id}`,
            ...(eqAgent === undefined ? {} : { agentId: eqAgent.id }),
            tbAssetId: eq.id,
            deployed: eqAgent !== undefined,
            liveDb: isLiveDb,
            liveTb: true,
            scopeKind: 'equipment',
            category: 'agentEquipment',
            name: eqAgent?.name ?? eqDisplay,
            code: eq.name,
            description: eqAgent?.responsibility ?? t('agentDefaultEquipResponsibility', { name: eqDisplay }),
            presetVersionId: eqAgent?.presetVersionId ?? fallbackPresetId,
            preset: eqAgent?.presetKey ?? fallbackPresetKey,
            presetVersion: eqAgent?.presetVersionLabel ?? fallbackPresetVer,
            enabled: eqAgent?.enabled ?? false,
            revision: eqAgent?.revision ?? 0,
            processId: eq.processId,
            processUnit: eq.processName,
            targetAssetIds: [eq.id],
            childRefs: [{ id: `tb-proc:${eq.processId}`, label: eq.processName, selectable: true }],
            processCount: 1,
            equipmentCount: 1,
            deviceCount: eq.deviceCount,
            runCount: eqAgent?.runCount ?? 0,
            openEvents: eiot.alarms.filter(alarm => alarm.originatorId === eq.id).length,
            latestSummary: eqAgent?.latestSummary ?? '',
            ...(eqType === undefined ? {} : { equipmentType: eqType }),
            temperature: eq.name === '0701-R-01',
            skills: eqAgent?.skills ?? defaultPreset?.skills ?? [],
            tools: eqAgent?.tools ?? defaultPreset?.tools ?? [],
            knowledge: eqAgent?.knowledge ?? defaultPreset?.knowledge ?? [],
          })
        }
      }
      return items
    }

    if (isLiveDb) {
      return eiot.agents.map((agent): DisplayAgent => {
        const eqType = agent.scopeKind === 'equipment' ? inferEquipmentType(agent.name) : undefined
        const primaryTarget = agent.targetIds[0]
        return {
          id: agent.id,
          agentId: agent.id,
          ...(primaryTarget === undefined ? {} : { tbAssetId: primaryTarget }),
          deployed: true,
          liveDb: true,
          liveTb: false,
          scopeKind: agent.scopeKind,
          category: scopeToCategory(agent.scopeKind),
          name: agent.name,
          description: agent.responsibility,
          presetVersionId: agent.presetVersionId,
          preset: agent.presetKey,
          presetVersion: agent.presetVersionLabel,
          enabled: agent.enabled,
          revision: agent.revision,
          processUnit: t('plantName'),
          targetAssetIds: agent.targetIds,
          childRefs: agent.targetIds.map(tid => ({ id: tid, label: tid.slice(0, 8), selectable: false })),
          processCount: agent.scopeKind === 'line' ? 10 : 1,
          equipmentCount: agent.targetCount,
          deviceCount: 0,
          runCount: agent.runCount,
          openEvents: 0,
          latestSummary: agent.latestSummary,
          ...(eqType === undefined ? {} : { equipmentType: eqType }),
          temperature: agent.name.includes('0701-R-01'),
          skills: agent.skills,
          tools: agent.tools,
          knowledge: agent.knowledge,
        }
      })
    }

    return AGENT_CATALOG.map((entry): DisplayAgent => ({
      id: entry.id,
      deployed: true,
      liveDb: false,
      liveTb: false,
      scopeKind: entry.category === 'agentLine' ? 'line' : entry.category === 'agentProcess' ? 'process' : 'equipment',
      category: entry.category,
      name: t(entry.nameKey),
      description: t(entry.descKey),
      presetVersionId: `${entry.preset} ${entry.presetVersion}`,
      preset: entry.preset,
      presetVersion: entry.presetVersion,
      enabled: true,
      revision: entry.revision,
      processUnit: entry.processUnit,
      targetAssetIds: entry.equipmentRefs,
      childRefs: entry.equipmentRefs.map(eq => ({ id: eq, label: eq, selectable: false })),
      processCount: entry.category === 'agentLine' ? entry.linkedCount : 1,
      equipmentCount: entry.linkedCount,
      deviceCount: 0,
      runCount: entry.runCount,
      openEvents: entry.openEvents,
      latestSummary: entry.latestSummaryKey === undefined ? entry.conclusion : t(entry.latestSummaryKey),
      ...(entry.type === undefined ? {} : { equipmentType: entry.type }),
      temperature: entry.temperature === true,
      skills: entry.skills,
      tools: entry.tools,
      knowledge: entry.knowledge.map(key => t(key)),
    }))
  }, [eiot.agents, eiot.alarms, eiot.presets, isLiveDb, liveHierarchy, t])

  const selectedAgent = selectedId === undefined ? undefined : allAgents.find(item => item.id === selectedId)
  const selectedEquipmentAssetId = selectedAgent?.category === 'agentEquipment' ? selectedAgent.tbAssetId : undefined
  const selectedEquipmentTel = selectedEquipmentAssetId === undefined ? undefined : eiot.equipmentTelemetry[selectedEquipmentAssetId]

  useEffect(() => {
    if (selectedEquipmentAssetId !== undefined) {
      void loadEquipmentTelemetry(selectedEquipmentAssetId)
    }
  }, [loadEquipmentTelemetry, selectedEquipmentAssetId])

  useEffect(() => {
    if (selectedEquipmentAssetId === undefined || selectedEquipmentTel?.status !== 'ready') return
    if (autoLoadedCurveFor === selectedEquipmentAssetId) return
    const firstActive = selectedEquipmentTel.devices.find(dev => dev.telemetryKey !== '' && dev.quality === 'good')
      ?? selectedEquipmentTel.devices.find(dev => dev.telemetryKey !== '')
    setAutoLoadedCurveFor(selectedEquipmentAssetId)
    if (firstActive !== undefined) {
      void loadDeviceTimeseries(
        firstActive.id,
        `${firstActive.name} · ${firstActive.label}`,
        firstActive.telemetryKey,
        firstActive.unit,
        24,
      )
    }
  }, [autoLoadedCurveFor, loadDeviceTimeseries, selectedEquipmentAssetId, selectedEquipmentTel])

  const targetPayload = (entry: DisplayAgent, withRun: boolean): StartConversationTarget | undefined => {
    if (entry.tbAssetId === undefined) return undefined
    return {
      scopeKind: entry.scopeKind,
      tbEntityId: entry.tbAssetId,
      code: entry.code ?? entry.name,
      label: entry.name,
      processName: entry.processUnit,
      ...(entry.agentId === undefined ? {} : { agentId: entry.agentId }),
      ...(entry.liveDb && entry.presetVersionId !== '' ? { presetVersionId: entry.presetVersionId } : {}),
      ...(withRun ? { createRun: true } : {}),
    }
  }

  const chat = (entry: DisplayAgent) => {
    startConversation(entry.name, entry.description, targetPayload(entry, false))
  }

  const runNow = (entry: DisplayAgent) => {
    const target = targetPayload(entry, true)
    if (entry.scopeKind !== 'equipment' && entry.agentId !== undefined && entry.liveDb) {
      void createRun({
        agentId: entry.agentId,
        ...(entry.tbAssetId === undefined ? {} : { targetId: entry.tbAssetId }),
        triggerKind: 'manual',
        summary: entry.description,
      })
    }
    startConversation(entry.name, entry.description, target)
  }

  const handleDeployAsset = async (entry: DisplayAgent): Promise<void> => {
    const plantId = liveHierarchy?.plant?.id
    if (plantId === undefined || entry.targetAssetIds.length === 0) return
    setDeployingId(entry.id)
    setSaveState('saving')
    const ok = await deployAgent({
      plantAssetId: plantId,
      name: entry.name.endsWith('Agent') ? entry.name : `${entry.name} Agent`,
      scopeKind: entry.scopeKind,
      responsibility: entry.description,
      targetAssetIds: entry.targetAssetIds,
    })
    setDeployingId(undefined)
    setSaveState(ok ? 'saved' : 'failed')
  }

  const selectSensorCurve = (dev: LiveEquipmentDevice): void => {
    if (dev.telemetryKey === '') return
    void loadDeviceTimeseries(dev.id, `${dev.name} · ${dev.label}`, dev.telemetryKey, dev.unit, 24)
  }

  if (selectedAgent !== undefined) {
    const activePresetValue = selectedAgent.deployed && selectedAgent.liveDb
      ? selectedAgent.presetVersionId
      : (localPreset[selectedAgent.id] ?? `${selectedAgent.preset} ${selectedAgent.presetVersion}`)
    const activePresetLabel = `${selectedAgent.preset} ${selectedAgent.presetVersion}`
    const agentEnabled = selectedAgent.deployed && selectedAgent.liveDb
      ? selectedAgent.enabled
      : (localEnabled[selectedAgent.id] ?? selectedAgent.enabled)

    const isUsingEquipmentCurve = selectedEquipmentAssetId !== undefined
      && eiot.deviceSeries.deviceId !== undefined
      && (selectedEquipmentTel?.devices.some(d => d.id === eiot.deviceSeries.deviceId) ?? false)
    const seriesValues = isUsingEquipmentCurve && eiot.deviceSeries.status === 'ready'
      ? eiot.deviceSeries.points.map(p => p.value)
      : (selectedAgent.temperature && tempSnapshot.status === 'ready'
        ? tempSnapshot.series.points.map(p => p.value)
        : [])
    const chartPoints = buildPolyline(seriesValues)

    const tabLabels: Record<DetailTab, string> = {
      overview: t('agentTabOverview'),
      capabilities: t('agentTabCapabilities'),
      monitoring: t('agentTabMonitoring'),
      runs: t('agentTabRuns'),
      settings: t('agentTabSettings'),
    }

    const liveAgentRuns = selectedAgent.agentId !== undefined && isLiveDb
      ? eiot.runs.filter(run => run.agentId === selectedAgent.agentId)
      : []

    const presetOptions = isLiveDb && eiot.presets.length > 0
      ? eiot.presets.map(p => ({ value: p.id, label: `${p.presetKey} ${p.versionLabel}` }))
      : PRESET_CATALOG.map(p => ({ value: `${p.key} ${p.version}`, label: `${p.key} ${p.version}` }))

    const handlePresetChange = async (nextValue: string): Promise<void> => {
      if (selectedAgent.agentId === undefined || !selectedAgent.liveDb) {
        setLocalPreset(prev => ({ ...prev, [selectedAgent.id]: nextValue }))
        return
      }
      setSaveState('saving')
      const ok = await updateAgent(selectedAgent.agentId, { presetVersionId: nextValue })
      setSaveState(ok ? 'saved' : 'failed')
    }

    const handleEnabledChange = async (checked: boolean): Promise<void> => {
      if (selectedAgent.agentId === undefined || !selectedAgent.liveDb) {
        setLocalEnabled(prev => ({ ...prev, [selectedAgent.id]: checked }))
        return
      }
      setSaveState('saving')
      const ok = await updateAgent(selectedAgent.agentId, { enabled: checked })
      setSaveState(ok ? 'saved' : 'failed')
    }

    const statusBadgeKey = !selectedAgent.deployed
      ? 'statusUndeployed'
      : (agentEnabled ? 'statusRunning' : 'statusDisabled')

    return <section className={v4.page}>
      <div className={v4.filterRow}>
        <button type="button" className={v4.btn} onClick={() => { setSelectedId(undefined); setDetailTab('overview'); setSaveState('idle') }}>
          <IconChevronLeftOutlineRegular size={16} aria-hidden="true" />
          <span>{t('backToList')}</span>
        </button>
        <span className={v4.metricLabel}>{t('agentDetailBreadcrumb')}</span>
        {selectedAgent.liveTb && <span className={`${v4.pill} ${v4.pillInfo}`}>{t('liveTbBadge')}</span>}
        <span className={`${v4.pill} ${selectedAgent.deployed && selectedAgent.liveDb ? v4.pillSuccess : ''}`}>
          {t(selectedAgent.deployed && selectedAgent.liveDb ? 'liveDbBadge' : 'statusUndeployed')}
        </span>
      </div>

      <header className={v4.header}>
        <div className={v4.heading}>
          <span className={v4.mark} aria-hidden="true"><IconAgentPresetOutlineRegular size={22} /></span>
          <div>
            <div className={v4.chipRow}>
              <h1>{selectedAgent.name}</h1>
              <span className={`${v4.pill} ${selectedAgent.deployed && agentEnabled ? v4.pillSuccess : v4.pillWarn}`}>
                {t(statusBadgeKey)}
              </span>
              <span className={v4.pill}>{t(selectedAgent.category)}</span>
              {selectedAgent.deployed && <span className={`${v4.pill} ${v4.pillInfo}`}>{activePresetLabel}</span>}
            </div>
            <p>{selectedAgent.description}</p>
          </div>
        </div>
        <div className={v4.headerActions}>
          {!selectedAgent.deployed && liveHierarchy !== null && <button
            type="button"
            className={v4.btnPrimary}
            disabled={deployingId === selectedAgent.id}
            onClick={() => { void handleDeployAsset(selectedAgent) }}
          >
            <IconPlusOutlineRegular size={16} aria-hidden="true" />
            <span>{t(deployingId === selectedAgent.id ? 'agentDeploying' : 'agentDeployNow')}</span>
          </button>}
          {canChat && <button type="button" className={selectedAgent.deployed ? v4.btnPrimary : v4.btn} onClick={() => { chat(selectedAgent) }}>
            <IconNewChatOutlineRegular size={16} aria-hidden="true" />
            <span>{t('agentChat')}</span>
          </button>}
          {canChat && selectedAgent.deployed && <button type="button" className={v4.btn} onClick={() => { runNow(selectedAgent) }}>
            <IconClockOutlineRegular size={16} aria-hidden="true" />
            <span>{t('agentRunNow')}</span>
          </button>}
        </div>
      </header>

      <div className={v4.tabBar} role="tablist" aria-label={t('agentDetailBreadcrumb')}>
        {detailSections.map(tab => <button
          key={tab}
          type="button"
          role="tab"
          aria-selected={detailTab === tab}
          className={v4.tab}
          onClick={() => { setDetailTab(tab) }}
        >{tabLabels[tab]}</button>)}
      </div>

      {detailTab === 'overview' && <div className={v4.splitWide}>
        <div className={v4.stack}>
          <article className={v4.card}>
            <h2 className={v4.panelTitle}>{t('agentObjectOverview')}</h2>
            <dl className={v4.kvList}>
              <dt>{t('agentProcessUnit')}</dt><dd>{selectedAgent.processUnit}</dd>
              <dt>{t('agentTargetGoal')}</dt><dd>{selectedAgent.description}</dd>
              <dt>{t('agentLinkedEquipment')}</dt>
              <dd>
                <div className={v4.chipRow}>
                  {selectedAgent.childRefs.map(ref => <button
                    key={ref.id}
                    type="button"
                    className={v4.pill}
                    onClick={() => {
                      if (ref.selectable) {
                        setSelectedId(ref.id)
                        setDetailTab('overview')
                      } else {
                        openPlant()
                      }
                    }}
                  >{ref.label}</button>)}
                </div>
              </dd>
            </dl>
          </article>

          <article className={v4.card}>
            <h2 className={v4.panelTitle}>
              {isUsingEquipmentCurve && eiot.deviceSeries.deviceName !== undefined
                ? t('liveCurveHeading', { name: eiot.deviceSeries.deviceName })
                : t('agentTrendTitle')}
            </h2>
            {isUsingEquipmentCurve && eiot.deviceSeries.status === 'loading'
              ? <p className={v4.cardSub}>{t('liveLoadingSensors')}</p>
              : chartPoints !== ''
                ? <svg className={v4.chartSvg} viewBox="0 0 600 150" role="img" aria-label={t('agentTrendTitle')}>
                  <polyline className={v4.chartPath} points={chartPoints} />
                </svg>
                : <p className={v4.cardSub}>{t('liveCurveEmpty')}</p>}
            {selectedAgent.latestSummary !== '' && <div className={v4.notice}>
              <span>{t('agentLatestConclusion')}：{selectedAgent.latestSummary}</span>
            </div>}
          </article>

          {selectedEquipmentAssetId !== undefined && <article className={v4.card}>
            <div className={v4.header} style={{ marginBottom: 10 }}>
              <div>
                <h2 className={v4.panelTitle}>{t('capTbPointsTitle')}</h2>
                <p className={v4.cardSub}>{t('liveClickSensorCurve')}</p>
              </div>
              <button
                type="button"
                className={v4.btn}
                onClick={() => { void loadEquipmentTelemetry(selectedEquipmentAssetId, true) }}
              >{t('liveSyncNow')}</button>
            </div>
            <div className={v4.tableWrap}>
              <table className={v4.table}>
                <thead>
                  <tr>
                    <th>{t('capTbPointName')}</th>
                    <th>{t('capTbPointKey')}</th>
                    <th>{t('capTbPointUnit')}</th>
                    <th>{t('capTbPointValue')}</th>
                    <th>{t('capTbPointQuality')}</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedEquipmentTel?.status === 'loading' && <tr>
                    <td colSpan={5}>{t('liveLoadingSensors')}</td>
                  </tr>}
                  {selectedEquipmentTel?.status === 'ready' && selectedEquipmentTel.devices.length === 0 && <tr>
                    <td colSpan={5}>{t('liveNoSensors')}</td>
                  </tr>}
                  {selectedEquipmentTel?.status === 'ready' && selectedEquipmentTel.devices.map(dev => (
                    <tr
                      key={dev.id}
                      className={`${v4.tableRow} ${eiot.deviceSeries.deviceId === dev.id ? v4.tableRowSelected : ''}`}
                      onClick={() => { selectSensorCurve(dev) }}
                    >
                      <td>{dev.label}</td>
                      <td><code>{dev.name}</code></td>
                      <td>{dev.unit || '—'}</td>
                      <td><strong>{dev.value}</strong></td>
                      <td>
                        <span className={`${v4.pill} ${dev.quality === 'good' ? v4.pillSuccess : dev.quality === 'bad' ? v4.pillDanger : ''}`}>
                          {t(dev.quality === 'good' ? 'liveQualityGood' : dev.quality === 'bad' ? 'liveQualityBad' : 'liveQualityEmpty')}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>}
        </div>

        <div className={v4.stack}>
          <article className={v4.card}>
            <h2 className={v4.panelTitle}>{t('agentRunSummary')}</h2>
            <div className={v4.rowMeta}>
              <div className={v4.metricCell}>
                <span className={v4.metricLabel}>{t('agentRunState')}</span>
                <span className={v4.metricValue}>{t(statusBadgeKey)}</span>
              </div>
              <div className={v4.metricCell}>
                <span className={v4.metricLabel}>{t('agentLinkedEquipment')}</span>
                <span className={v4.metricBig}>{selectedAgent.equipmentCount}</span>
              </div>
              <div className={v4.metricCell}>
                <span className={v4.metricLabel}>{t('capTbPointsTitle')}</span>
                <span className={v4.metricBig}>{selectedAgent.deviceCount}</span>
              </div>
              <div className={v4.metricCell}>
                <span className={v4.metricLabel}>{t('agentRunTasks')}</span>
                <span className={v4.metricBig}>{selectedAgent.runCount}</span>
              </div>
            </div>
          </article>
          <article className={v4.card}>
            <h2 className={v4.panelTitle}>{t('agentRecentEvents')}</h2>
            <ul className={v4.timeline}>
              {eiot.alarms.length > 0
                ? eiot.alarms.slice(0, 4).map(alarm => <li key={alarm.id} className={v4.timelineItem}>
                  <div className={v4.timelineTitle}>
                    {formatRunTime(new Date(alarm.createdTime).toISOString())} · {alarm.originatorName}
                  </div>
                  <div className={v4.timelineDesc}>{alarm.type} ({alarm.severity})</div>
                </li>)
                : EVENT_RECORDS.map(event => <li key={event.id} className={v4.timelineItem}>
                  <div className={v4.timelineTitle}>{event.time} · {event.target}</div>
                  <div className={v4.timelineDesc}>{event.summary}</div>
                </li>)}
            </ul>
          </article>
        </div>
      </div>}

      {detailTab === 'capabilities' && <div className={v4.stack}>
        <article className={v4.card}>
          <h2 className={v4.panelTitle}>{t('agentBoundSkills')}</h2>
          <div className={v4.chipRow}>
            {selectedAgent.skills.map(skill => <span key={skill} className={`${v4.pill} ${v4.pillInfo}`}>{skill}</span>)}
          </div>
        </article>
        <article className={v4.card}>
          <h2 className={v4.panelTitle}>{t('agentBoundTools')}</h2>
          <div className={v4.chipRow}>
            {selectedAgent.tools.map(tool => <span key={tool} className={v4.pill}>{tool}</span>)}
          </div>
        </article>
        <article className={v4.card}>
          <h2 className={v4.panelTitle}>{t('agentBoundKnowledge')}</h2>
          <div className={v4.chipRow}>
            {selectedAgent.knowledge.map(kb => <span key={kb} className={v4.pill}>{kb}</span>)}
          </div>
        </article>
      </div>}

      {detailTab === 'monitoring' && <div className={v4.stack}>
        {MONITOR_TASKS.map(task => <article key={task.id} className={v4.rowCard}>
          <div className={v4.rowLead}>
            <div>
              <h3 className={v4.cardTitle}>{task.name}</h3>
              <p className={v4.cardSub}>{task.description}</p>
            </div>
          </div>
          <div className={v4.rowMeta}>
            <div className={v4.metricCell}><span className={v4.metricLabel}>{t('opsTriggerFreq')}</span><span className={v4.metricValue}>{task.trigger}</span></div>
            <div className={v4.metricCell}><span className={v4.metricLabel}>{t('opsLatestResult')}</span><span className={v4.metricValue}>{task.resultDetail}</span></div>
            <Switch
              checked={monitorState[task.id] ?? true}
              onChange={(checked) => { setMonitorState(prev => ({ ...prev, [task.id]: checked })) }}
              label={task.name}
            />
          </div>
        </article>)}
      </div>}

      {detailTab === 'runs' && <div className={v4.tableWrap}>
        <table className={v4.table}>
          <thead>
            <tr>
              <th>{t('opsColStartTime')}</th>
              <th>{t('opsColPresetVersion')}</th>
              <th>{t('opsColTrigger')}</th>
              <th>{t('opsColStatus')}</th>
              <th>{t('opsColSummary')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(liveAgentRuns.length > 0 ? liveAgentRuns : (isLiveDb ? eiot.runs.slice(0, 6) : [])).map(run => <tr key={run.id}>
              <td>{formatRunTime(run.createdAt)}</td>
              <td>{run.presetKey} {run.presetVersionLabel}</td>
              <td>{run.triggerKind}</td>
              <td><span className={`${v4.pill} ${run.status === 'succeeded' ? v4.pillSuccess : v4.pillWarn}`}>{run.status}</span></td>
              <td>{run.summary || '—'}</td>
              <td>
                {canChat && <button type="button" className={v4.btn} onClick={() => {
                  startConversation(run.agentName, t('opsContinueChatPrompt', {
                    agent: run.agentName,
                    target: assetNameById.get(run.targetId) ?? run.targetId,
                    summary: run.summary,
                  }))
                }}>{t('opsContinueChat')}</button>}
              </td>
            </tr>)}
            {!isLiveDb && RUN_RECORDS.map(run => <tr key={run.id}>
              <td>{run.startedAt}</td>
              <td>{run.presetVersion}</td>
              <td>{run.trigger}</td>
              <td><span className={`${v4.pill} ${run.statusKey === 'statusSuccess' ? v4.pillSuccess : v4.pillWarn}`}>{t(run.statusKey)}</span></td>
              <td>{run.summary}</td>
              <td>
                {canChat && <button type="button" className={v4.btn} onClick={() => {
                  startConversation(run.agent, t('opsContinueChatPrompt', { agent: run.agent, target: run.target, summary: run.summary }))
                }}>{t('opsContinueChat')}</button>}
              </td>
            </tr>)}
          </tbody>
        </table>
      </div>}

      {detailTab === 'settings' && <div className={v4.splitWide}>
        {!selectedAgent.deployed ? <article className={v4.card}>
          <h2 className={v4.panelTitle}>{t('statusUndeployed')}</h2>
          <p className={v4.cardSub}>{t('agentUndeployedSettingsHint')}</p>
          {saveState !== 'idle' && <p className={v4.cardSub} role="status">
            {t(saveState === 'saving' ? 'liveSaving' : saveState === 'saved' ? 'liveSaved' : 'liveSaveFailed')}
          </p>}
          <div className={v4.drawerActionsRow}>
            <button
              type="button"
              className={v4.btnPrimary}
              disabled={deployingId === selectedAgent.id}
              onClick={() => { void handleDeployAsset(selectedAgent) }}
            >{t(deployingId === selectedAgent.id ? 'agentDeploying' : 'agentDeployNow')}</button>
          </div>
        </article> : <>
          <article className={v4.card}>
            <h2 className={v4.panelTitle}>{t('agentPresetBinding')}</h2>
            <div className={v4.fieldGroup}>
              <label className={v4.fieldLabel} htmlFor={`${id}-preset`}>{t('agentPresetRef')}</label>
              <select
                id={`${id}-preset`}
                className={v4.select}
                value={activePresetValue}
                onChange={(event) => { void handlePresetChange(event.target.value) }}
              >
                {presetOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
              </select>
            </div>
            <p className={v4.cardSub}>{t('agentPresetBindingHint')}</p>
            {saveState !== 'idle' && <p className={v4.cardSub} role="status">
              {t(saveState === 'saving' ? 'liveSaving' : saveState === 'saved' ? 'liveSaved' : 'liveSaveFailed')}
            </p>}
            <div className={v4.drawerActionsRow}>
              <button type="button" className={v4.btn} onClick={openCapabilities}>{t('agentManagePresets')}</button>
              {canChat && <button type="button" className={v4.btnPrimary} onClick={() => { chat(selectedAgent) }}>{t('agentEditPrompt')}</button>}
            </div>
          </article>
          <article className={v4.card}>
            <h2 className={v4.panelTitle}>{t('agentVersionHistory')}</h2>
            <dl className={v4.kvList}>
              <dt>{t('agentRevision')}</dt><dd>{t('agentRevisionValue', { revision: selectedAgent.revision })}</dd>
              <dt>{t('agentScopeKindLabel')}</dt><dd>{t(selectedAgent.category)}</dd>
              <dt>{t('agentEnabledLabel')}</dt>
              <dd>
                <Switch
                  checked={agentEnabled}
                  onChange={(checked) => { void handleEnabledChange(checked) }}
                  label={t('agentEnabledLabel')}
                />
              </dd>
            </dl>
          </article>
        </>}
      </div>}
    </section>
  }

  const filter = query.trim().toLocaleLowerCase()
  const entries = allAgents.filter(entry =>
    entry.category === category
    && (!onlyDeployed || entry.deployed)
    && (category !== 'agentEquipment' || processFilter === '' || entry.processId === processFilter)
    && (category !== 'agentEquipment' || type === undefined || type === entry.equipmentType)
    && [entry.name, entry.code ?? '', entry.description, entry.preset, entry.processUnit]
      .some(value => value.toLocaleLowerCase().includes(filter)))
  const Icon = icons[category]
  const countFor = (cat: AgentCategory) => allAgents.filter(item => item.category === cat).length
  const makeTab = (value: AgentCategory) => ({
    value,
    label: `${t(value)} (${String(countFor(value))})`,
    id: `${id}-${value}`,
    panelId: `${id}-panel-${value}`,
  })

  return <section className={css.page}>
    <header className={css.header}>
      <div className={css.heading}>
        <span className={css.mark} aria-hidden="true"><IconAgentPresetOutlineRegular size={26} /></span>
        <div>
          <div className={v4.chipRow}>
            <h1>{t('agents')}</h1>
            {isLiveTb && <span className={`${v4.pill} ${v4.pillInfo}`}>{t('liveTbBadge')}</span>}
            <span className={`${v4.pill} ${isLiveDb ? v4.pillSuccess : ''}`}>
              {t(isLiveDb ? 'liveDbBadge' : 'liveDemoFallback')}
            </span>
          </div>
          <p>{t('agentSubtitle')}</p>
        </div>
      </div>
      <div className={v4.headerActions}>
        <button type="button" className={css.button} onClick={() => { void refreshEiot() }}>{t('liveSyncNow')}</button>
        <button type="button" className={css.button} onClick={openCapabilities}>
          <IconLayersOutlineRegular size={16} aria-hidden="true" />{t('agentManagePresets')}
        </button>
        {canChat && <button type="button" className={css.primary} onClick={() => { startConversation(t('agentDeploy'), t('capPresetDraftPrompt')) }}>
          <IconPlusOutlineRegular size={16} aria-hidden="true" />{t('agentDeploy')}
        </button>}
      </div>
    </header>
    <div className={css.tabRow}>
      <SegmentedTabs label={t('agents')} items={[makeTab(categories[0]), makeTab(categories[1]), makeTab(categories[2])]}
        value={category} onChange={(value) => { setCategory(value); setQuery('') }} className={css.tabs} />
      <span className={css.badge}>{t('agentCount', { count: String(entries.length) })}</span>
    </div>
    <div role="tabpanel" id={`${id}-panel-${category}`} aria-labelledby={`${id}-${category}`}>
      {category !== 'agentLine' && <div className={css.filters}>
        <label className={css.search}>
          <IconSearchOutlineRegular size={17} aria-hidden="true" />
          <input type="search" aria-label={t('agentSearch')} placeholder={t('agentSearch')} value={query}
            onChange={(event) => { setQuery(event.target.value) }} />
        </label>
        {category === 'agentEquipment' && liveHierarchy !== null && (
          <select
            className={v4.select}
            style={{ width: 'auto', minWidth: 160 }}
            aria-label={t('agentFilterAllProcesses')}
            value={processFilter}
            onChange={(event) => { setProcessFilter(event.target.value) }}
          >
            <option value="">{t('agentFilterAllProcesses')} ({liveHierarchy.processes.length})</option>
            {liveHierarchy.processes.map(proc => (
              <option key={proc.id} value={proc.id}>{proc.name} ({proc.equipment.length})</option>
            ))}
          </select>
        )}
        <button
          className={css.chip}
          type="button"
          aria-pressed={onlyDeployed}
          onClick={() => { setOnlyDeployed(prev => !prev) }}
        >{t('agentFilterOnlyDeployed')}</button>
        {category === 'agentEquipment' && <div className={css.typeFilters} role="group" aria-label={t('agentType')}>
          <button className={css.chip} type="button" aria-pressed={type === undefined} onClick={() => { setType(undefined) }}>
            {t('agentAllTypes')}
          </button>
          {equipmentTypes.map(value => <button key={value} className={css.chip} type="button" aria-pressed={type === value}
            onClick={() => { setType(value) }}>{t(value)}</button>)}
        </div>}
      </div>}
      {entries.length === 0 && <p className={css.empty} role="status">{t('agentNoResults')}</p>}
      <div className={css.cards} data-kind={category}>
        {entries.map((entry) => {
          const badgeKey = !entry.deployed ? 'statusUndeployed' : (entry.enabled ? 'statusRunning' : 'statusDisabled')
          return <article key={entry.id} className={css.card}>
            <div className={css.art} aria-hidden="true"><Icon size={40} /></div>
            <div className={css.summary}>
              <h2>{entry.name}</h2>
              <p>{entry.description}</p>
              <div className={v4.chipRow}>
                <span className={`${v4.pill} ${entry.deployed && entry.enabled ? v4.pillSuccess : entry.deployed ? v4.pillWarn : ''}`}>
                  {t(badgeKey)}
                </span>
                {category === 'agentEquipment' && <span className={`${v4.pill} ${v4.pillInfo}`}>{entry.processUnit}</span>}
                {category === 'agentProcess' && <span className={v4.pill}>
                  {t('agentEquipmentCount', { count: String(entry.equipmentCount) })}
                </span>}
                {category === 'agentProcess' && entry.deviceCount > 0 && <span className={v4.pill}>
                  {t('agentSensorCount', { count: String(entry.deviceCount) })}
                </span>}
                {entry.deployed && <span className={css.preset}>
                  <IconLayersOutlineRegular size={14} aria-hidden="true" />{entry.preset} {entry.presetVersion}
                </span>}
              </div>
              {category === 'agentLine' && entry.latestSummary !== '' && <div className={v4.notice} style={{ marginTop: 10, marginBottom: 0 }}>
                <span>{t('agentLatestAnalysis')}：{entry.latestSummary}</span>
              </div>}
            </div>
            {category === 'agentLine' && <div className={v4.rowMeta}>
              <div className={v4.metricCell}>
                <span className={v4.metricLabel}>{t('agentLinkedProcesses')}</span>
                <span className={v4.metricBig}>{entry.processCount}</span>
              </div>
              <div className={v4.metricCell}>
                <span className={v4.metricLabel}>{t('agentLinkedEquipment')}</span>
                <span className={v4.metricBig}>{entry.equipmentCount}</span>
              </div>
              <div className={v4.metricCell}>
                <span className={v4.metricLabel}>{t('capTbPointsTitle')}</span>
                <span className={v4.metricBig}>{entry.deviceCount}</span>
              </div>
              <div className={v4.metricCell}>
                <span className={v4.metricLabel}>{t('agentRunTasks')}</span>
                <span className={v4.metricBig}>{entry.runCount}</span>
              </div>
            </div>}
            {category === 'agentEquipment' && <div className={css.reading}>
              {entry.temperature && reading !== undefined ? <>
                <span>{t('agentTemperatureSample')}</span>
                <strong>{new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(reading.value)} {t('temperatureUnit')}</strong>
              </> : entry.deviceCount > 0 ? <>
                <span>{t('agentTbAssetBadge')}</span>
                <strong>{t('agentSensorCount', { count: String(entry.deviceCount) })}</strong>
              </> : <span>{t('agentNoBoundSensors')}</span>}
            </div>}
            <div className={css.actions}>
              <button className={css.button} type="button" onClick={() => {
                setSelectedId(entry.id)
                setDetailTab('overview')
                setSaveState('idle')
                setAutoLoadedCurveFor(undefined)
              }}>{t('agentDetails')}</button>
              {!entry.deployed && liveHierarchy !== null ? (
                <button
                  className={css.primary}
                  type="button"
                  disabled={deployingId === entry.id}
                  onClick={() => { void handleDeployAsset(entry) }}
                >
                  <IconPlusOutlineRegular size={16} aria-hidden="true" />
                  {t(deployingId === entry.id ? 'agentDeploying' : 'agentDeployNow')}
                </button>
              ) : (canChat && <button className={css.primary} type="button" onClick={() => { chat(entry) }}>
                <IconNewChatOutlineRegular size={16} aria-hidden="true" />{t('agentChat')}
              </button>)}
            </div>
          </article>
        })}
      </div>
      {category === 'agentLine' && <section className={css.relation}>
        <h2>{t('agentRelation')}</h2>
        <ol>{relationKeys.map(value => <li key={value}>{t(value)}</li>)}</ol>
      </section>}
      {category !== 'agentLine' && <footer className={css.footer}>
        <span aria-live="polite">{t('agentCount', { count: String(entries.length) })}</span>
        {category === 'agentEquipment' && <span>{t('agentDataNote')}</span>}
      </footer>}
    </div>
  </section>
}
