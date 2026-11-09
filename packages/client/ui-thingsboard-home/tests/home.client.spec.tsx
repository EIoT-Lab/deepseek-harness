// @vitest-environment jsdom
/** ThingsBoard overview rendering and interaction states. */

import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ThingsBoardHome } from '../src/client/ThingsBoardHome.tsx'
import { zh } from '../src/client/locales.ts'
import type { OverviewSnapshot } from '../src/client/OverviewSource.ts'
import type { UsageSnapshot } from '../src/client/UsageSource.ts'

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

afterEach(cleanup)

function mount(summary: OverviewSnapshot = overview): void {
  const props = {
    useUsage: <T,>(select: (snapshot: UsageSnapshot) => T): T => select(activity),
    useOverview: <T,>(select: (snapshot: OverviewSnapshot) => T): T => select(summary),
    retry: vi.fn().mockResolvedValue(undefined),
    t: (key: keyof typeof zh): string => zh[key],
  }
  render(createElement(ThingsBoardHome, props as never))
}

describe('ThingsBoard overview', () => {
  it('renders tenant summary, recent dashboards, quota usage, and activity', () => {
    mount()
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
    mount({ status: 'error' })
    expect(screen.getByRole('alert').textContent).toContain('总览数据加载失败，请重试')
    expect(screen.getByRole('link', { name: '打开旧版控制台' })).toBeTruthy()
    expect(screen.getAllByRole('button', { name: '刷新重试' }).length).toBeGreaterThan(0)
  })
})
