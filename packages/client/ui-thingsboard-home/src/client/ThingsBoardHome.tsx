import { useMemo, useState } from 'react'
import {
  IconGaugeOutlineRegular, IconRefreshOutlineRegular, IconUsersOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime, SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { OverviewSnapshot, UsageValue } from './OverviewSource.ts'
import type { Metric, Point, UsageSnapshot } from './UsageSource.ts'
import css from './ThingsBoardHome.module.css'

interface Injected {
  readonly useUsage: SnapshotSelectorHook<UsageSnapshot>
  readonly useOverview: SnapshotSelectorHook<OverviewSnapshot>
  readonly retry: () => Promise<void>
}

type Props = PropsRuntime<'main'> & InjectFace<Injected> & PropsLocale<'thingsboard.home'>

const METRIC_KEYS = [
  'activeDevicesCountHourly', 'transportMsgCountHourly', 'storageDataPointsCountHourly',
] as const

const ENTITY_USAGE = [
  ['devices', 'maxDevices', 'device'],
  ['assets', 'maxAssets', 'assets'],
  ['users', 'maxUsers', 'users'],
  ['dashboards', 'maxDashboards', 'dashboards'],
  ['customers', 'maxCustomers', 'customers'],
] as const

const API_USAGE = [
  ['transportMessages', 'maxTransportMessages', 'messages'],
  ['jsExecutions', 'maxJsExecutions', 'jsExecutions'],
  ['emails', 'maxEmails', 'emails'],
  ['sms', 'maxSms', 'sms'],
  ['alarms', 'maxAlarms', 'alarm'],
] as const

const QUICK_LINKS = [
  ['device', '/legacy/entities/devices'],
  ['alarm', '/legacy/alarms/alarms'],
  ['dashboards', '/legacy/dashboards'],
  ['assets', '/legacy/entities/assets'],
] as const

function formatNumber(value: number | undefined): string {
  return value === undefined ? '—' : new Intl.NumberFormat().format(value)
}

function plot(points: readonly Point[]): {
  readonly path: string
  readonly bars: readonly { readonly x: number; readonly y: number; readonly height: number; readonly width: number }[]
} {
  if (points.length === 0) return { path: '', bars: [] }
  const max = Math.max(...points.map(point => point.value), 1)
  const x = (index: number): number => 28 + index / Math.max(1, points.length - 1) * 664
  const y = (value: number): number => 184 - value / max * 154
  const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${x(index)} ${y(point.value)}`).join(' ')
  const width = Math.max(2, Math.min(18, 620 / Math.max(points.length, 1)))
  return {
    path,
    bars: points.map((point, index) => ({
      x: x(index) - width / 2, y: y(point.value), height: 184 - y(point.value), width,
    })),
  }
}

function ProgressRow({ label, count, limit }: {
  readonly label: string
  readonly count: number | undefined
  readonly limit: number | undefined
}) {
  const percent = count !== undefined && limit !== undefined && limit > 0
    ? Math.min(100, count / limit * 100) : undefined
  return <div className={css.usageRow}>
    <div><span>{label}</span><span>{formatNumber(count)} / {limit === 0 ? '∞' : formatNumber(limit)}</span></div>
    <div className={css.progress} aria-hidden="true"><span style={{ width: `${String(percent ?? 0)}%` }} /></div>
  </div>
}

/** Tenant-oriented ThingsBoard overview composed in the DSH main panel. */
export function ThingsBoardHome({ useUsage, useOverview, retry, t }: Props) {
  const activity = useUsage(value => value)
  const overview = useOverview(value => value)
  const [metric, setMetric] = useState<Metric>('transportMsgCountHourly')
  const [usageGroup, setUsageGroup] = useState<'entities' | 'api'>('entities')
  const points = activity.series[metric] ?? []
  const chart = useMemo(() => plot(points), [points])
  const aggregate = useMemo(() => metric === 'activeDevicesCountHourly'
    ? points.at(-1)?.value
    : points.reduce((sum, point) => sum + point.value, 0), [metric, points])
  const usage: UsageValue | undefined = overview.status === 'ready' ? overview.usage : undefined
  const usageRows = usageGroup === 'entities' ? ENTITY_USAGE : API_USAGE
  const loading = overview.status === 'loading'
  const failed = overview.status === 'error'
  const isBar = metric !== 'activeDevicesCountHourly'
  return <main className={css.page}>
    <header className={css.header}>
      <div><h1>{t('title')}</h1><p>{t('subtitle')}</p></div>
      <div className={css.headerActions}>
        <button type="button" className={css.refresh} onClick={() => { void retry() }}>
          <IconRefreshOutlineRegular size={15} />{t('refresh')}
        </button>
        <a className={css.legacy} href="/legacy/">{t('legacy')}</a>
      </div>
    </header>

    {failed && <div className={css.pageError} role="alert">
      <span>{t('overviewError')}</span><button type="button" onClick={() => { void retry() }}>{t('retry')}</button>
    </div>}

    <div className={css.summaryGrid} aria-busy={loading}>
      <section className={css.summaryCard}>
        <div className={css.cardHeading}>
          <span className={css.summaryIcon} data-tone="blue"><IconGaugeOutlineRegular size={18} /></span>
          <h2>{t('deviceOverview')}</h2>
        </div>
        <div className={css.summaryValues}>
          {([['device', 'devices'], ['assets', 'assets'], ['users', 'users']] as const).map(([label, key]) => <div key={key}>
            <span>{t(label)}</span>
            <strong className={loading ? css.skeletonText : undefined}>{loading ? '' : formatNumber(usage?.[key])}</strong>
          </div>)}
        </div>
      </section>
      <section className={css.summaryCard}>
        <div className={css.cardHeading}>
          <span className={css.summaryIcon} data-tone="violet"><IconUsersOutlineRegular size={18} /></span>
          <h2>{t('operationOverview')}</h2>
        </div>
        <div className={css.summaryValues}>
          {([['alarm', 'alarms'], ['customers', 'customers'], ['dashboards', 'dashboards']] as const).map(([label, key]) => <div key={key}>
            <span>{t(label)}</span>
            <strong className={loading ? css.skeletonText : undefined}>{loading ? '' : formatNumber(usage?.[key])}</strong>
          </div>)}
        </div>
      </section>
    </div>

    <div className={css.overviewGrid}>
      <section className={`${css.card} ${css.dashboardsCard}`}>
        <div className={css.cardHeader}>
          <div><h2>{t('recentDashboards')}</h2><p>{t('recentDashboardsHint')}</p></div>
          <a href="/legacy/dashboards">{t('viewAll')}</a>
        </div>
        <div className={css.dashboardList}>
          {loading ? [0, 1, 2].map(index => <div className={css.dashboardSkeleton} key={index} />)
            : overview.status === 'ready' && overview.dashboardsError ? <div className={css.cardState}>{t('sectionError')}</div>
              : overview.status === 'ready' && overview.dashboards?.length ? overview.dashboards.map(row => <a
                href="/legacy/dashboards" className={css.dashboardRow} key={row.id}
              >
                <span className={css.dashboardMark} />
                <span><strong>{row.title}</strong><small>{row.createdTime === null
                  ? t('unknownDate') : new Date(row.createdTime).toLocaleDateString()}</small></span>
              </a>) : <div className={css.cardState}>{t('noDashboards')}</div>}
        </div>
      </section>

      <section className={`${css.card} ${css.usageCard}`}>
        <div className={css.cardHeader}>
          <div className={css.segmented} aria-label={t('usageCategory')}>
            {(['entities', 'api'] as const).map(key => <button
              type="button" aria-pressed={usageGroup === key} onClick={() => { setUsageGroup(key) }} key={key}
            >{t(key)}</button>)}
          </div>
        </div>
        <div className={css.usageList}>
          {loading ? [0, 1, 2, 3, 4].map(index => <div className={css.usageSkeleton} key={index} />)
            : overview.status === 'ready' && overview.usageError ? <div className={css.cardState}>{t('sectionError')}</div>
              : usageRows.map(([count, limit, label]) => <ProgressRow
                key={count} label={t(label)} count={usage?.[count]} limit={usage?.[limit]}
              />)}
        </div>
      </section>

      <section className={`${css.card} ${css.linksCard}`}>
        <div className={css.cardHeader}><div><h2>{t('quickLinks')}</h2><p>{t('quickLinksHint')}</p></div></div>
        <nav className={css.quickLinks}>{QUICK_LINKS.map(([label, href]) => <a href={href} key={href}>
          <span>{t(label)}</span><span aria-hidden="true">›</span>
        </a>)}</nav>
      </section>
    </div>

    <section className={`${css.card} ${css.activityCard}`}>
      <div className={css.activityHeader}>
        <div className={css.segmented} aria-label={t('activity')}>
          {METRIC_KEYS.map(key => <button
            type="button" aria-pressed={metric === key} onClick={() => { setMetric(key) }} key={key}
          >{t(key)}</button>)}
        </div>
        <div className={css.activityValue}><span>{t('periodTotal')}</span><strong>{formatNumber(aggregate)}</strong></div>
      </div>
      {activity.status === 'loading' && points.length === 0 ? <div className={css.chartState}>{t('loading')}</div>
        : activity.status === 'error' ? <div className={css.chartState}>{t('error')}
          <button type="button" onClick={() => { void retry() }}>{t('retry')}</button></div>
          : points.length === 0 ? <div className={css.chartState}>{t('empty')}</div>
            : <>
              <svg className={css.chart} viewBox="0 0 720 210" preserveAspectRatio="none" role="img" aria-label={t(metric)}>
                {[30, 81, 132, 183].map(y => <line className={css.gridLine} x1="28" x2="692" y1={y} y2={y} key={y} />)}
                {isBar ? chart.bars.map((bar, index) => <rect
                  className={css.chartBar} {...bar} rx="2" key={points[index]?.ts}
                />) : <path className={css.chartLine} d={chart.path} />}
              </svg>
              <div className={css.chartFooter}>
                <span>{new Date(points[0]?.ts ?? Date.now()).toLocaleDateString()}</span><span>{t('last30Days')}</span>
                <span>{new Date(points.at(-1)?.ts ?? Date.now()).toLocaleDateString()}</span>
              </div>
            </>}
      {((overview.status === 'ready' && overview.staleError === true) || ('staleError' in activity)) && <div
        className={css.stale} role="status"
      >{t('stale')} <button type="button" onClick={() => { void retry() }}>{t('retry')}</button></div>}
    </section>
  </main>
}
