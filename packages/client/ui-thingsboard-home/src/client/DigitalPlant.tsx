/** The R-01 temperature panel and handoff to the native Conversation composer. */
import type { InjectFace, PropsLocale, PropsRuntime, SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { createTemperatureSource } from './TemperatureSource.ts'
import { FactoryViewport } from './FactoryViewport.tsx'
import plantCss from './FactoryViewport.module.css'
import css from './ThingsBoardHome.module.css'

type Snapshot = ReturnType<ReturnType<typeof createTemperatureSource>['observable']['getSnapshot']>
type Props = PropsRuntime<'main'> & PropsLocale<'thingsboard.home'> & InjectFace<{
  readonly useTemperature: SnapshotSelectorHook<Snapshot>
  readonly refresh: () => Promise<void>
  readonly analyze: (data: string) => void
}>

const statusCopy = {
  idle: undefined, loading: 'loading', unconfigured: 'plantSetup',
  'signed-out': 'plantSignIn', forbidden: 'plantForbidden', error: 'error',
} as const

/** Display hourly averages, and pass the visible sample into an editable draft. */
export function DigitalPlant({ useTemperature, refresh, analyze, t }: Props) {
  const snapshot = useTemperature(value => value)
  const series = snapshot.status === 'ready' ? snapshot.series : undefined
  const latest = series?.points.at(-1)
  const values = series?.points.map(point => point.value) ?? []
  const min = Math.min(...values)
  const max = Math.max(...values)
  const coords = series?.points.map(({ ts, value }) => [
    12 + (ts - series.startTs) / (series.endTs - series.startTs) * 696,
    max === min ? 100 : 184 - (value - min) / (max - min) * 168,
  ])
  const message = snapshot.status === 'ready'
    ? (latest === undefined ? 'empty' : undefined)
    : statusCopy[snapshot.status]
  const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' })
  const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })
  return <section className={`${css.page} ${plantCss.page}`}>
    <header className={css.header}>
      <div><h1>{t('plant')}</h1><p>{t('sceneSubtitle')}</p></div>
    </header>
    <FactoryViewport t={t}>
      <section className={plantCss.telemetry}>
        <h2>{t('reactor')}</h2>
        <div className={css.headerActions}>
          <button className={css.refresh} type="button" disabled={snapshot.status === 'loading'} onClick={() => { void refresh() }}>
            {t('plantLoad')}
          </button>
          <button className={css.refresh} type="button" disabled={latest === undefined} onClick={() => {
            if (series === undefined || latest === undefined) return
            analyze(series.points.map(({ ts, value }) => `${new Date(ts).toISOString()}, ${value}`).join('\n'))
          }}>{t('plantAnalyze')}</button>
        </div>
        <header className={css.activityHeader}>
          <div className={css.cardHeading}><h3>{t('temperature')}</h3></div>
          {latest !== undefined && <div className={css.activityValue}>
            <span>{date.format(latest.ts)}</span>
            <strong>{number.format(latest.value)} {t('temperatureUnit')}</strong>
          </div>}
        </header>
        {message !== undefined && <div className={css.cardState} role="status">{t(message)}</div>}
        {series !== undefined && latest !== undefined && coords !== undefined && <>
          <svg className={css.chart} viewBox="0 0 720 200" preserveAspectRatio="none" role="img"
            aria-label={t('temperature')}>
            <polyline className={css.chartLine} points={coords.map(([x, y]) => `${x},${y}`).join(' ')} />
            {coords.map(([x, y], index) => <circle key={index} className={css.chartBar} cx={x} cy={y} r={3} />)}
          </svg>
          <div className={css.chartFooter}>
            <time dateTime={new Date(series.startTs).toISOString()}>{date.format(series.startTs)}</time>
            <span>{number.format(min)} – {number.format(max)} {t('temperatureUnit')}</span>
            <time dateTime={new Date(series.endTs).toISOString()}>{date.format(series.endTs)}</time>
          </div>
        </>}
      </section>
    </FactoryViewport>
  </section>
}
