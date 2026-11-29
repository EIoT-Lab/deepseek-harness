// @vitest-environment jsdom
/** ThingsBoard overview and EIoT OS V4 panel rendering and interaction states. */

import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AgentCenter } from '../src/client/AgentCenter.tsx'
import { CapabilityCenter } from '../src/client/CapabilityCenter.tsx'
import { EiotShell } from '../src/client/EiotShell.tsx'
import { OperationsCenter } from '../src/client/OperationsCenter.tsx'
import { ThingsBoardHome } from '../src/client/ThingsBoardHome.tsx'
import { zh, type ThingsBoardHomeKey } from '../src/client/locales.ts'
import type { AccountSnapshot } from '../src/client/AccountSource.ts'
import type { EiotDataSnapshot } from '../src/client/EiotDataSource.ts'
import type { OverviewSnapshot } from '../src/client/OverviewSource.ts'
import type { UsageSnapshot } from '../src/client/UsageSource.ts'

const t = (key: ThingsBoardHomeKey, params?: Record<string, string>): string => {
  let text: string = zh[key]
  if (params !== undefined) {
    for (const [k, v] of Object.entries(params)) text = text.replaceAll(`{${k}}`, v)
  }
  return text
}

const activity: UsageSnapshot = {
  status: 'ready',
  series: {
    activeDevicesCountHourly: [{ ts: 1, value: 2 }, { ts: 2, value: 3 }],
    transportMsgCountHourly: [{ ts: 1, value: 10 }, { ts: 2, value: 20 }],
    storageDataPointsCountHourly: [{ ts: 1, value: 30 }, { ts: 2, value: 40 }],
  },
  updatedAt: 3,
}

const overview: OverviewSnapshot = {
  status: 'ready',
  usage: {
    devices: 12, maxDevices: 100, assets: 4, users: 3, dashboards: 2, customers: 1,
    alarms: 5, transportMessages: 200, maxTransportMessages: 1000,
  },
  dashboards: [{ id: 'one', title: '生产环境总览', createdTime: 1_700_000_000_000 }],
  dashboardTotal: 1,
  updatedAt: 3,
}

const tempReady = {
  status: 'ready' as const,
  series: {
    startTs: 1_700_000_000_000,
    endTs: 1_700_086_400_000,
    points: [{ ts: 1_700_000_000_000, value: 40.02 }, { ts: 1_700_086_400_000, value: 41.2 }],
  },
}

const accountReady: AccountSnapshot = {
  status: 'ready',
  user: { id: 'u1', authority: 'TENANT_ADMIN', email: 'eng@hebang.cn', displayName: '张工' },
}

afterEach(cleanup)

function mountOverview(summary: OverviewSnapshot = overview): void {
  const props = {
    useUsage: <T,>(select: (snapshot: UsageSnapshot) => T): T => select(activity),
    useOverview: <T,>(select: (snapshot: OverviewSnapshot) => T): T => select(summary),
    retry: vi.fn().mockResolvedValue(undefined),
    t,
  }
  render(createElement(ThingsBoardHome, props as never))
}

describe('ThingsBoard overview', () => {
  it('renders tenant summary, recent dashboards, quota usage, and activity', () => {
    mountOverview()
    expect(screen.getByRole('heading', { name: '数据总览' })).toBeTruthy()
    expect(screen.getByText('生产环境总览')).toBeTruthy()
    expect(screen.getByText('12')).toBeTruthy()
    expect(screen.getByText('12 / 100')).toBeTruthy()
    expect(screen.getByText('30')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'API 调用' }))
    expect(screen.getByText('200 / 1,000')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '活跃设备' }))
    expect(screen.getAllByText('3').length).toBeGreaterThan(0)
  })

  it('keeps the page actions available when the initial overview read fails', () => {
    mountOverview({ status: 'error' })
    expect(screen.getByRole('alert').textContent).toContain('总览数据加载失败，请重试')
    expect(screen.getByRole('link', { name: '打开旧版控制台' })).toBeTruthy()
    expect(screen.getAllByRole('button', { name: '刷新重试' }).length).toBeGreaterThan(0)
  })
})

const liveEiot: EiotDataSnapshot = {
  dbStatus: 'ready',
  tbStatus: 'ready',
  presets: [
    {
      id: '11111111-1111-4111-a111-111111111111',
      presetKey: 'hydration-distillation-preset',
      displayName: '水合精馏工艺诊断 Preset',
      versionLabel: 'v1.3.0',
      runtimePresetId: 'standard',
      publishedAt: '2026-11-29T02:00:00Z',
      agentCount: 4,
      model: 'Qwen3-8B',
      persona: '水合精馏专家',
      description: '实时水合精馏运行配置',
      evalScore: '4.7/5',
      skills: ['反应温度异常诊断 v1.0.0'],
      tools: ['ThingsBoard Query'],
      knowledge: ['工艺操作规程'],
    },
  ],
  agents: [
    {
      id: '22222222-2222-4222-a222-222222222222',
      plantAssetId: '58f2ded0-736c-11f1-82cd-83a6fc3c9cf2',
      name: '双甘膦中试产线 Agent',
      scopeKind: 'line',
      responsibility: '实时覆盖双甘膦全流程运行监控',
      presetVersionId: '11111111-1111-4111-a111-111111111111',
      presetKey: 'hydration-distillation-preset',
      presetVersionLabel: 'v1.3.0',
      presetDisplayName: '水合精馏工艺诊断 Preset',
      enabled: true,
      revision: 4,
      targetIds: ['b50b6050-eb87-11f1-889b-879a3a42aaa5'],
      targetCount: 1,
      runCount: 2,
      latestSummary: '双甘膦产线实时巡检正常',
      updatedAt: '2026-11-29T02:10:00Z',
      skills: ['反应温度异常诊断 v1.0.0'],
      tools: ['ThingsBoard Query'],
      knowledge: ['工艺操作规程'],
    },
  ],
  runs: [
    {
      id: '33333333-3333-4333-a333-333333333333',
      agentId: '22222222-2222-4222-a222-222222222222',
      agentName: '双甘膦中试产线 Agent',
      presetVersionId: '11111111-1111-4111-a111-111111111111',
      presetKey: 'hydration-distillation-preset',
      presetVersionLabel: 'v1.3.0',
      targetType: 'ASSET',
      targetId: '24392cd0-eb94-11f1-889b-879a3a42aaa5',
      triggerKind: 'scheduled',
      status: 'succeeded',
      failureCode: null,
      summary: '0701-R-01 釜温 39.94 °C 运行正常',
      dshSessionId: null,
      createdAt: '2026-11-29T02:20:00Z',
      startedAt: '2026-11-29T02:20:02Z',
      finishedAt: '2026-11-29T02:20:30Z',
    },
  ],
  hierarchy: {
    plant: { id: '58f2ded0-736c-11f1-82cd-83a6fc3c9cf2', name: '和邦化工', type: '工厂', label: '和邦化工' },
    line: { id: 'b50b6050-eb87-11f1-889b-879a3a42aaa5', name: '双甘膦中试产线', type: '产线', label: '双甘膦中试产线' },
    lines: [
      {
        id: 'b50b6050-eb87-11f1-889b-879a3a42aaa5',
        name: '双甘膦中试产线',
        label: '产线，line',
        processCount: 1,
        equipmentCount: 2,
        deviceCount: 52,
      },
      {
        id: '0693b8a0-eb88-11f1-889b-879a3a42aaa5',
        name: '草甘膦中试产线',
        label: '产线，line',
        processCount: 0,
        equipmentCount: 0,
        deviceCount: 0,
      },
    ],
    processes: [
      {
        id: '190358e0-eb8a-11f1-889b-879a3a42aaa5',
        name: '水合精馏',
        label: '水合精馏',
        lineId: 'b50b6050-eb87-11f1-889b-879a3a42aaa5',
        lineName: '双甘膦中试产线',
        deviceCount: 52,
        equipment: [
          {
            id: '24392cd0-eb94-11f1-889b-879a3a42aaa5',
            name: '0701-R-01',
            label: '水合反应釜',
            processId: '190358e0-eb8a-11f1-889b-879a3a42aaa5',
            processName: '水合精馏',
            deviceCount: 50,
          },
          {
            id: '26f69f20-eb94-11f1-889b-879a3a42aaa5',
            name: '0701-E-02A',
            label: '水合冷却器A',
            processId: '190358e0-eb8a-11f1-889b-879a3a42aaa5',
            processName: '水合精馏',
            deviceCount: 2,
          },
        ],
      },
    ],
    totalEquipment: 2,
    totalDevices: 52,
    fetchedAt: 1_795_920_000_000,
  },
  alarms: [
    {
      id: '44444444-4444-4444-a444-444444444444',
      type: 'HIGH_TEMP_ALARM',
      severity: 'CRITICAL',
      status: 'ACTIVE_UNACK',
      originatorId: '24392cd0-eb94-11f1-889b-879a3a42aaa5',
      originatorType: 'ASSET',
      originatorName: '0701-R-01',
      createdTime: 1_795_919_000_000,
    },
  ],
  equipmentTelemetry: {
    '24392cd0-eb94-11f1-889b-879a3a42aaa5': {
      status: 'ready',
      devices: [
        {
          id: '952c6340-7771-11f1-aed8-2b3e7af0720a',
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
      ],
    },
  },
  deviceSeries: { status: 'idle', points: [] },
  updatedAt: 1_795_920_000_000,
}

describe('EIoT OS V4 shell and panels', () => {
  it('navigates between V4 destinations and opens native workspace via Ask EIoT', () => {
    const select = vi.fn()
    render(createElement(EiotShell, {
      usePanelInfo: (fn: (info: { activePanelId: string | null }) => unknown) => fn({ activePanelId: 'eiot-agents' }),
      useAccount: (fn: (snap: AccountSnapshot) => unknown) => fn(accountReady),
      useEiot: (fn: (snap: EiotDataSnapshot) => unknown) => fn(liveEiot),
      renderSlot: () => null,
      select,
      t,
      children: createElement('div', null, 'workspace-body'),
    } as never))

    expect(screen.getByText('EIoT OS')).toBeTruthy()
    expect(screen.getByText('和邦化工 · 双甘膦中试产线')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '能力中心' }))
    expect(select).toHaveBeenCalledWith('eiot-capabilities')
    fireEvent.click(screen.getByRole('button', { name: '运行中心' }))
    expect(select).toHaveBeenCalledWith('eiot-operations')
    fireEvent.click(screen.getByRole('button', { name: '询问 EIoT' }))
    expect(select).toHaveBeenCalledWith(null)
  })

  it('aligns Agent Center with ThingsBoard lines/processes/equipment, loads live sensors, and persists mutations', () => {
    const startConversation = vi.fn()
    const updateAgent = vi.fn().mockResolvedValue(true)
    const deployAgent = vi.fn().mockResolvedValue(true)
    const createRun = vi.fn().mockResolvedValue(true)
    const loadEquipmentTelemetry = vi.fn().mockResolvedValue(undefined)
    const loadDeviceTimeseries = vi.fn().mockResolvedValue(undefined)
    render(createElement(AgentCenter, {
      openPlant: vi.fn(),
      openCapabilities: vi.fn(),
      refreshEiot: vi.fn().mockResolvedValue(undefined),
      updateAgent,
      deployAgent,
      createRun,
      loadEquipmentTelemetry,
      loadDeviceTimeseries,
      startConversation,
      useTemperature: (fn: (snap: typeof tempReady) => unknown) => fn(tempReady),
      useEiot: (fn: (snap: EiotDataSnapshot) => unknown) => fn(liveEiot),
      useRemoteAccess: () => true,
      t,
    } as never))

    expect(screen.getByText('eiot 实时库')).toBeTruthy()
    expect(screen.getByText('双甘膦中试产线 Agent')).toBeTruthy()
    expect(screen.getByText('草甘膦中试产线')).toBeTruthy()

    // Switch to equipment tab and inspect ThingsBoard-aligned equipment + sensor count + deploy button
    fireEvent.click(screen.getByRole('tab', { name: '设备 Agent (2)' }))
    expect(screen.getByText('0701-R-01 水合反应釜')).toBeTruthy()
    expect(screen.getByText('0701-E-02A 水合冷却器A')).toBeTruthy()
    expect(screen.getByText('2 个传感器')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: '一键部署 Agent' })[0]!)
    expect(deployAgent).toHaveBeenCalled()

    // Open equipment detail and verify live ThingsBoard telemetry + 24h curve auto-load
    fireEvent.click(screen.getAllByRole('button', { name: '打开详情' })[0]!)
    expect(loadEquipmentTelemetry).toHaveBeenCalledWith('24392cd0-eb94-11f1-889b-879a3a42aaa5')
    expect(loadDeviceTimeseries).toHaveBeenCalledWith(
      '952c6340-7771-11f1-aed8-2b3e7af0720a',
      '07TIC-01101 · 水合釜温度/℃',
      'PV.CV',
      '°C',
      24,
    )
    expect(screen.getByText('07TIC-01101')).toBeTruthy()

    // Return to line tab, open deployed line agent detail, and test persisted mutation + run creation
    fireEvent.click(screen.getByRole('button', { name: '返回列表' }))
    fireEvent.click(screen.getByRole('tab', { name: '产线 Agent (2)' }))
    fireEvent.click(screen.getAllByRole('button', { name: '打开详情' })[0]!)
    expect(screen.getByRole('tab', { name: '概览' })).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: '能力配置' }))
    expect(screen.getByText('已绑定 Skills')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: '设置' }))
    expect(screen.getByText('Preset 绑定')).toBeTruthy()
    fireEvent.click(screen.getByRole('switch', { name: '接受新运行请求' }))
    expect(updateAgent).toHaveBeenCalledWith('22222222-2222-4222-a222-222222222222', { enabled: false })
    fireEvent.click(screen.getByRole('button', { name: '立即执行' }))
    expect(createRun).toHaveBeenCalled()
    expect(startConversation).toHaveBeenCalled()
  })

  it('switches across all 5 Capability Center tabs with live ThingsBoard hierarchy and telemetry', () => {
    const startDraft = vi.fn()
    const loadEquipmentTelemetry = vi.fn().mockResolvedValue(undefined)
    const loadDeviceTimeseries = vi.fn().mockResolvedValue(undefined)
    render(createElement(CapabilityCenter, {
      useTemperature: (fn: (snap: typeof tempReady) => unknown) => fn(tempReady),
      useEiot: (fn: (snap: EiotDataSnapshot) => unknown) => fn(liveEiot),
      refreshTemperature: vi.fn().mockResolvedValue(undefined),
      refreshEiot: vi.fn().mockResolvedValue(undefined),
      loadEquipmentTelemetry,
      loadDeviceTimeseries,
      openOverview: vi.fn(),
      openAgents: vi.fn(),
      startDraft,
      useRemoteAccess: () => true,
      t,
    } as never))

    expect(screen.getByText('反应温度异常诊断')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Tools' }))
    expect(screen.getAllByText('ThingsBoard Query').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('tab', { name: 'Agent Presets' }))
    expect(screen.getByText('hydration-distillation-preset')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Knowledge' }))
    expect(screen.getAllByText('工艺操作规程').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('tab', { name: 'ThingsBoard' }))
    expect(loadEquipmentTelemetry).toHaveBeenCalledWith('24392cd0-eb94-11f1-889b-879a3a42aaa5')
    expect(screen.getByText('07TIC-01101')).toBeTruthy()
    expect(screen.getByText('39.94')).toBeTruthy()
    fireEvent.click(screen.getByText('07TIC-01101'))
    expect(loadDeviceTimeseries).toHaveBeenCalledWith(
      '952c6340-7771-11f1-aed8-2b3e7af0720a',
      '07TIC-01101 · 水合釜温度/℃',
      'PV.CV',
      '°C',
      24,
    )
  })

  it('switches across all 4 Operations Center tabs with live DB runs and TB alarms', () => {
    const openWorkspace = vi.fn()
    const startDraft = vi.fn()
    const createRun = vi.fn().mockResolvedValue(true)
    render(createElement(OperationsCenter, {
      useEiot: (fn: (snap: EiotDataSnapshot) => unknown) => fn(liveEiot),
      refreshEiot: vi.fn().mockResolvedValue(undefined),
      createRun,
      openWorkspace,
      openAgents: vi.fn(),
      startDraft,
      useRemoteAccess: () => true,
      t,
    } as never))

    expect(screen.getByText('水合反应温度稳定性')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Runs' }))
    expect(screen.getAllByText('0701-R-01 水合反应釜').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: '在工作台打开' }))
    expect(openWorkspace).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '继续 Chat' }))
    expect(createRun).toHaveBeenCalled()
    expect(startDraft).toHaveBeenCalled()

    fireEvent.click(screen.getByRole('tab', { name: 'Events' }))
    expect(screen.getAllByText('HIGH_TEMP_ALARM').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('tab', { name: 'Suggestions' }))
    expect(screen.getAllByText('创建「外冷器换热效率诊断」Skill').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: '生成 Skill Draft' }))
    expect(startDraft).toHaveBeenCalled()
  })
})
