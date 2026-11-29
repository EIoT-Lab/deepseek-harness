/** 4-tab Operations Center (Monitoring, Runs, Events, Suggestions) wired to live `eiot` DB & ThingsBoard alarms. */
import { useMemo, useState } from 'react'
import {
  IconClockOutlineRegular, IconEnhanceOutlineRegular, IconGaugeOutlineRegular,
  IconNewChatOutlineRegular, IconPlusOutlineRegular, IconSearchOutlineRegular, Switch,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime, SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots/client'
import {
  EVENT_RECORDS, MONITOR_TASKS, RUN_RECORDS, SUGGESTION_ITEMS,
  type EventRecordItem, type SuggestionItem,
} from './eiot-catalog.ts'
import type { EiotDataSnapshot, EiotDataSource } from './EiotDataSource.ts'
import type { ThingsBoardHomeKey } from './locales.ts'
import v4 from './EiotV4.module.css'

const opsSections = ['monitoring', 'runs', 'events', 'suggestions'] as const
type OpsTab = typeof opsSections[number]

interface DisplayRun {
  readonly id: string
  readonly live: boolean
  readonly agentId?: string
  readonly targetId?: string
  readonly startedAt: string
  readonly agent: string
  readonly target: string
  readonly presetVersion: string
  readonly triggerKey?: ThingsBoardHomeKey
  readonly triggerFallback: string
  readonly statusKey: ThingsBoardHomeKey
  readonly duration: string
  readonly summary: string
  readonly steps: readonly { readonly title: string; readonly detail: string }[]
}

function formatTime(iso: string | null): string {
  if (iso === null || iso === '') return '—'
  const dt = new Date(iso)
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 16)
  return dt.toLocaleString(undefined, { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function formatDuration(startIso: string | null, endIso: string | null): string {
  if (startIso === null || endIso === null) return '—'
  const ms = new Date(endIso).getTime() - new Date(startIso).getTime()
  if (!Number.isFinite(ms) || ms < 0) return '—'
  return `${(ms / 1000).toFixed(1)} s`
}

function runStatusKey(status: string): ThingsBoardHomeKey {
  if (status === 'succeeded') return 'statusSuccess'
  if (status === 'running') return 'statusProcessing'
  if (status === 'queued') return 'statusQueued'
  if (status === 'failed') return 'statusFailed'
  if (status === 'cancelled') return 'statusCancelled'
  return 'statusNeedsReview'
}

function runTriggerKey(trigger: string): ThingsBoardHomeKey {
  if (trigger === 'scheduled') return 'liveTriggerScheduled'
  if (trigger === 'alarm') return 'liveTriggerAlarm'
  if (trigger === 'continue_chat') return 'liveTriggerContinue'
  return 'liveTriggerManual'
}

function mapAlarmSeverity(severity: string): 'high' | 'medium' | 'low' {
  const upper = severity.toUpperCase()
  if (upper === 'CRITICAL' || upper === 'MAJOR') return 'high'
  if (upper === 'MINOR' || upper === 'WARNING') return 'medium'
  return 'low'
}

type Props = PropsRuntime<'main'> & PropsLocale<'thingsboard.home'> & InjectFace<{
  readonly useEiot: SnapshotSelectorHook<EiotDataSnapshot>
  readonly refreshEiot: () => Promise<void>
  readonly createRun: EiotDataSource['createRun']
  readonly openWorkspace: () => void
  readonly openAgents: () => void
  readonly startDraft: (prompt: string) => void
}>

/** Render the 4-tab V4 Operations Center backed by live `eiot.agent_runs` and ThingsBoard alarms. */
export function OperationsCenter({
  useEiot, refreshEiot, createRun, openWorkspace, openAgents, startDraft, useRemoteAccess, t,
}: Props) {
  const [tab, setTab] = useState<OpsTab>('monitoring')
  const [monitorEnabled, setMonitorEnabled] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(MONITOR_TASKS.map(item => [item.id, item.defaultEnabled])))
  const [monitorAgentFilter, setMonitorAgentFilter] = useState('')
  const [monitorQuery, setMonitorQuery] = useState('')

  const [runQuery, setRunQuery] = useState('')
  const [selectedRunId, setSelectedRunId] = useState<string | undefined>()

  const [eventQuery, setEventQuery] = useState('')
  const [eventSeverity, setEventSeverity] = useState<'' | 'high' | 'medium' | 'low'>('')
  const [selectedEventId, setSelectedEventId] = useState<string | undefined>()

  const [selectedSuggestion, setSelectedSuggestion] = useState<SuggestionItem>(SUGGESTION_ITEMS[0])
  const [ignoredSuggestions, setIgnoredSuggestions] = useState<Record<string, boolean>>({})

  const canChat = useRemoteAccess('session/create')
  const eiot = useEiot(value => value)
  const isLiveDb = eiot.dbStatus === 'ready' && eiot.runs.length > 0

  const assetNameById = useMemo(() => {
    const map = new Map<string, string>()
    if (eiot.hierarchy?.plant !== null && eiot.hierarchy?.plant !== undefined) {
      map.set(eiot.hierarchy.plant.id, eiot.hierarchy.plant.label)
    }
    if (eiot.hierarchy?.line !== null && eiot.hierarchy?.line !== undefined) {
      map.set(eiot.hierarchy.line.id, eiot.hierarchy.line.name)
    }
    for (const proc of eiot.hierarchy?.processes ?? []) {
      map.set(proc.id, proc.name)
      for (const eq of proc.equipment) map.set(eq.id, `${eq.name} ${eq.label}`)
    }
    return map
  }, [eiot.hierarchy])

  const allRuns = useMemo((): readonly DisplayRun[] => {
    if (isLiveDb) {
      return eiot.runs.map((r): DisplayRun => {
        const targetName = assetNameById.get(r.targetId) ?? r.targetId.slice(0, 8)
        return {
          id: r.id,
          live: true,
          agentId: r.agentId,
          targetId: r.targetId,
          startedAt: formatTime(r.startedAt ?? r.createdAt),
          agent: r.agentName,
          target: targetName,
          presetVersion: `${r.presetKey} ${r.presetVersionLabel}`,
          triggerKey: runTriggerKey(r.triggerKind),
          triggerFallback: r.triggerKind,
          statusKey: runStatusKey(r.status),
          duration: formatDuration(r.startedAt, r.finishedAt),
          summary: r.summary || '—',
          steps: [
            { title: t('opsAgentInstance'), detail: r.agentName },
            { title: t('opsColObject'), detail: `${r.targetType} · ${targetName}` },
            { title: t('opsColPresetVersion'), detail: `${r.presetKey} ${r.presetVersionLabel}` },
            { title: t('opsRunSummaryHeading'), detail: r.summary || '—' },
          ],
        }
      })
    }
    return RUN_RECORDS.map((r): DisplayRun => ({
      id: r.id,
      live: false,
      startedAt: r.startedAt,
      agent: r.agent,
      target: r.target,
      presetVersion: r.presetVersion,
      triggerFallback: r.trigger,
      statusKey: r.statusKey,
      duration: r.duration,
      summary: r.summary,
      steps: r.steps,
    }))
  }, [assetNameById, eiot.runs, isLiveDb, t])

  const allEvents = useMemo((): readonly EventRecordItem[] => {
    const liveItems: EventRecordItem[] = []
    for (const alarm of eiot.alarms) {
      liveItems.push({
        id: `tb-${alarm.id}`,
        kind: 'raw',
        target: alarm.originatorName,
        severity: mapAlarmSeverity(alarm.severity),
        time: formatTime(new Date(alarm.createdTime).toISOString()),
        statusKey: alarm.status.includes('CLEAR') ? 'statusRecovered' : 'statusProcessing',
        summary: `${alarm.type} (${alarm.severity})`,
        alarmCode: alarm.type,
        alarmContent: `${alarm.originatorType} ${alarm.originatorName} · ${alarm.status}`,
        agent: eiot.agents.find(a => a.targetIds.includes(alarm.originatorId))?.name ?? t('pmidaLineName'),
        preset: eiot.agents.find(a => a.targetIds.includes(alarm.originatorId))?.presetKey ?? 'hydration-distillation-preset',
        skills: ['时序趋势分析 v1.2.1', '反应温度异常诊断 v1.0.0'],
        tools: ['ThingsBoard Query', 'Python Analysis'],
        conclusion: `${alarm.originatorName} · ${alarm.type} (${alarm.status})`,
      })
    }
    if (isLiveDb) {
      for (const run of eiot.runs) {
        if (run.summary === '') continue
        const target = assetNameById.get(run.targetId) ?? run.targetId.slice(0, 8)
        const matchingAgent = eiot.agents.find(a => a.id === run.agentId)
        liveItems.push({
          id: `run-${run.id}`,
          kind: 'diagnosis',
          target,
          severity: run.triggerKind === 'alarm' ? 'medium' : 'low',
          time: formatTime(run.finishedAt ?? run.createdAt),
          statusKey: run.status === 'succeeded' ? 'statusAnalyzed' : 'statusProcessing',
          summary: run.summary,
          alarmCode: `RUN-${run.id.slice(0, 8).toUpperCase()}`,
          alarmContent: run.summary,
          agent: run.agentName,
          preset: `${run.presetKey} ${run.presetVersionLabel}`,
          skills: matchingAgent?.skills ?? ['时序趋势分析 v1.2.1'],
          tools: matchingAgent?.tools ?? ['ThingsBoard Query', 'Python Analysis'],
          conclusion: run.summary,
        })
      }
    }
    return liveItems.length > 0 ? liveItems : EVENT_RECORDS
  }, [assetNameById, eiot.agents, eiot.alarms, eiot.runs, isLiveDb, t])

  const tabLabels: Record<OpsTab, string> = {
    monitoring: t('opsTabMonitoring'),
    runs: t('opsTabRuns'),
    events: t('opsTabEvents'),
    suggestions: t('opsTabSuggestions'),
  }

  const monitorAgents = [...new Set(MONITOR_TASKS.map(item => item.agent))]
  const filteredMonitors = MONITOR_TASKS.filter(item =>
    (monitorAgentFilter === '' || item.agent === monitorAgentFilter)
    && `${item.name} ${item.description} ${item.agent} ${item.preset}`.toLocaleLowerCase().includes(monitorQuery.trim().toLocaleLowerCase()))

  const filteredRuns = allRuns.filter(item =>
    `${item.id} ${item.agent} ${item.target} ${item.summary}`.toLocaleLowerCase().includes(runQuery.trim().toLocaleLowerCase()))
  const selectedRun = filteredRuns.find(r => r.id === selectedRunId) ?? filteredRuns[0] ?? allRuns[0]

  const filteredEvents = allEvents.filter(item =>
    (eventSeverity === '' || item.severity === eventSeverity)
    && `${item.target} ${item.summary} ${item.agent} ${item.alarmCode}`.toLocaleLowerCase().includes(eventQuery.trim().toLocaleLowerCase()))
  const selectedEvent = filteredEvents.find(e => e.id === selectedEventId) ?? filteredEvents[0] ?? allEvents[0]

  const severityPill = (severity: EventRecordItem['severity']) => {
    if (severity === 'high') return { cls: v4.pillDanger, label: t('severityHigh') }
    if (severity === 'medium') return { cls: v4.pillWarn, label: t('severityMedium') }
    return { cls: v4.pillInfo, label: t('severityLow') }
  }

  const handleContinueRun = (run: DisplayRun): void => {
    if (run.live && run.agentId !== undefined) {
      void createRun({
        agentId: run.agentId,
        ...(run.targetId === undefined ? {} : { targetId: run.targetId }),
        triggerKind: 'continue_chat',
        summary: run.summary,
      })
    }
    startDraft(t('opsContinueChatPrompt', { agent: run.agent, target: run.target, summary: run.summary }))
  }

  return <section className={v4.page}>
    <header className={v4.header}>
      <div className={v4.heading}>
        <span className={v4.mark} aria-hidden="true"><IconClockOutlineRegular size={22} /></span>
        <div>
          <div className={v4.chipRow}>
            <h1>{t('operations')}</h1>
            <span className={`${v4.pill} ${isLiveDb ? v4.pillSuccess : ''}`}>
              {t(isLiveDb ? 'liveDbBadge' : 'liveDemoFallback')}
            </span>
          </div>
          <p>{t('opsSubtitle')}</p>
        </div>
      </div>
      <div className={v4.headerActions}>
        <button type="button" className={v4.btn} onClick={() => { void refreshEiot() }}>{t('liveSyncNow')}</button>
        {canChat && <button type="button" className={v4.btnPrimary} onClick={() => { startDraft(t('opsMonitorPrompt')) }}>
          <IconPlusOutlineRegular size={16} aria-hidden="true" />
          <span>{t('opsNewMonitor')}</span>
        </button>}
      </div>
    </header>

    <div className={v4.tabBar} role="tablist" aria-label={t('operations')}>
      {opsSections.map(item => <button
        key={item}
        type="button"
        role="tab"
        aria-selected={tab === item}
        className={v4.tab}
        onClick={() => { setTab(item) }}
      >{tabLabels[item]}</button>)}
    </div>

    {tab === 'monitoring' && <>
      <div className={v4.notice}>
        <span className={v4.noticeIcon} aria-hidden="true"><IconGaugeOutlineRegular size={16} /></span>
        <span>{t('opsMonitorNotice')}</span>
      </div>
      <div className={v4.split}>
        <div className={v4.stack}>
          {filteredMonitors.map(task => <article key={task.id} className={v4.rowCard}>
            <div className={v4.rowLead}>
              <span className={v4.rowIcon} aria-hidden="true"><IconGaugeOutlineRegular size={20} /></span>
              <div>
                <h2 className={v4.cardTitle}>{task.name}</h2>
                <p className={v4.cardSub}>{task.description}</p>
              </div>
            </div>
            <div className={v4.rowMeta}>
              <div className={v4.metricCell}><span className={v4.metricLabel}>{t('opsAgentInstance')}</span><span className={v4.metricValue}>{task.agent}</span></div>
              <div className={v4.metricCell}><span className={v4.metricLabel}>{t('opsPresetUsed')}</span><span className={v4.metricValue}>{task.preset}</span></div>
              <div className={v4.metricCell}><span className={v4.metricLabel}>{t('opsTriggerFreq')}</span><span className={v4.metricValue}>{task.trigger}</span></div>
              <div className={v4.metricCell}>
                <span className={`${v4.pill} ${task.resultStatusKey === 'statusAttention' ? v4.pillWarn : v4.pillSuccess}`}>{t(task.resultStatusKey)}</span>
                <span className={v4.metricLabel}>{task.resultDetail}</span>
              </div>
              <div className={v4.metricCell}><span className={v4.metricLabel}>{t('opsNextRun')}</span><span className={v4.metricValue}>{task.nextRun}</span></div>
              <Switch
                checked={monitorEnabled[task.id] ?? true}
                onChange={(checked) => { setMonitorEnabled(prev => ({ ...prev, [task.id]: checked })) }}
                label={`${t('opsEnabled')} ${task.name}`}
              />
              <button type="button" className={v4.btn} onClick={() => { setTab('runs') }}>{t('opsViewRuns')}</button>
            </div>
          </article>)}
          <div className={v4.notice}><span>{t('opsMonitorFooter')}</span></div>
        </div>
        <aside className={v4.card}>
          <h2 className={v4.panelTitle}>{t('filterHeading')}</h2>
          <div className={v4.fieldGroup}>
            <label className={v4.fieldLabel} htmlFor="ops-mon-agent">{t('opsAgentInstance')}</label>
            <select id="ops-mon-agent" className={v4.select} value={monitorAgentFilter}
              onChange={(event) => { setMonitorAgentFilter(event.target.value) }}>
              <option value="">{t('filterAllAgents')}</option>
              {monitorAgents.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
          </div>
          <div className={v4.fieldGroup}>
            <label className={v4.fieldLabel} htmlFor="ops-mon-q">{t('filterKeyword')}</label>
            <label className={v4.searchBox}>
              <IconSearchOutlineRegular size={15} aria-hidden="true" />
              <input id="ops-mon-q" type="search" value={monitorQuery} placeholder={t('filterKeyword')}
                onChange={(event) => { setMonitorQuery(event.target.value) }} />
            </label>
          </div>
        </aside>
      </div>
    </>}

    {tab === 'runs' && <>
      <div className={v4.filterRow}>
        <label className={v4.searchBox}>
          <IconSearchOutlineRegular size={15} aria-hidden="true" />
          <input type="search" value={runQuery} placeholder={t('opsRunsSearch')} aria-label={t('opsRunsSearch')}
            onChange={(event) => { setRunQuery(event.target.value) }} />
        </label>
      </div>
      <div className={v4.splitWide}>
        <div className={v4.tableWrap}>
          <table className={v4.table}>
            <thead>
              <tr>
                <th>{t('opsColStartTime')}</th>
                <th>{t('opsAgentInstance')}</th>
                <th>{t('opsColObject')}</th>
                <th>{t('opsColPresetVersion')}</th>
                <th>{t('opsColTrigger')}</th>
                <th>{t('opsColStatus')}</th>
                <th>{t('opsColDuration')}</th>
              </tr>
            </thead>
            <tbody>
              {filteredRuns.map(run => <tr
                key={run.id}
                className={`${v4.tableRow} ${selectedRun?.id === run.id ? v4.tableRowSelected : ''}`}
                onClick={() => { setSelectedRunId(run.id) }}
              >
                <td>{run.startedAt}</td>
                <td>{run.agent}</td>
                <td>{run.target}</td>
                <td>{run.presetVersion}</td>
                <td>{run.triggerKey === undefined ? run.triggerFallback : t(run.triggerKey)}</td>
                <td><span className={`${v4.pill} ${run.statusKey === 'statusSuccess' ? v4.pillSuccess : v4.pillWarn}`}>{t(run.statusKey)}</span></td>
                <td>{run.duration}</td>
              </tr>)}
            </tbody>
          </table>
        </div>

        {selectedRun !== undefined && <aside className={v4.card}>
          <div className={v4.chipRow} style={{ marginBottom: 10 }}>
            <h2 className={v4.panelTitle} style={{ margin: 0 }}>{t('opsRunDetailTitle')}</h2>
            <span className={`${v4.pill} ${selectedRun.statusKey === 'statusSuccess' ? v4.pillSuccess : v4.pillWarn}`}>
              {t(selectedRun.statusKey)}
            </span>
          </div>
          <dl className={v4.kvList}>
            <dt>{t('opsAgentInstance')}</dt><dd>{selectedRun.agent}</dd>
            <dt>{t('opsColObject')}</dt><dd>{selectedRun.target}</dd>
            <dt>{t('opsColPresetVersion')}</dt><dd>{selectedRun.presetVersion}</dd>
            <dt>{t('opsColStartTime')}</dt><dd>{selectedRun.startedAt}</dd>
            <dt>{t('opsColDuration')}</dt><dd>{selectedRun.duration}</dd>
          </dl>
          <div className={v4.fieldLabel} style={{ margin: '12px 0 6px' }}>{t('opsRunSummaryHeading')}</div>
          <p className={v4.cardSub}>{selectedRun.summary}</p>
          <div className={v4.fieldLabel} style={{ margin: '12px 0 6px' }}>{t('opsRunStepsHeading')}</div>
          <ul className={v4.timeline}>
            {selectedRun.steps.map(step => <li key={step.title} className={v4.timelineItem}>
              <div className={v4.timelineTitle}>{step.title}</div>
              <div className={v4.timelineDesc}>{step.detail}</div>
            </li>)}
          </ul>
          <div className={v4.drawerActionsRow}>
            <button type="button" className={v4.btn} onClick={openWorkspace}>{t('opsOpenWorkspace')}</button>
            {canChat && <button type="button" className={v4.btnPrimary} onClick={() => { handleContinueRun(selectedRun) }}>
              <IconNewChatOutlineRegular size={15} aria-hidden="true" />
              <span>{t('opsContinueChat')}</span>
            </button>}
          </div>
        </aside>}
      </div>
    </>}

    {tab === 'events' && <>
      <div className={v4.notice}>
        <span className={v4.noticeIcon} aria-hidden="true"><IconClockOutlineRegular size={16} /></span>
        <span>{t('opsEventsNotice')}</span>
      </div>
      {eiot.tbStatus === 'ready' && eiot.alarms.length === 0 && <div className={v4.notice}>
        <span>{t('liveNoAlarms')}</span>
      </div>}
      <div className={v4.filterRow}>
        <label className={v4.searchBox}>
          <IconSearchOutlineRegular size={15} aria-hidden="true" />
          <input type="search" value={eventQuery} placeholder={t('opsEventsSearch')} aria-label={t('opsEventsSearch')}
            onChange={(event) => { setEventQuery(event.target.value) }} />
        </label>
        <select className={v4.select} aria-label={t('opsColSeverity')} value={eventSeverity}
          onChange={(event) => { setEventSeverity(event.target.value as '' | 'high' | 'medium' | 'low') }}>
          <option value="">{t('filterAllSeverity')}</option>
          <option value="high">{t('severityHigh')}</option>
          <option value="medium">{t('severityMedium')}</option>
          <option value="low">{t('severityLow')}</option>
        </select>
      </div>
      <div className={v4.splitWide}>
        <div className={v4.tableWrap}>
          <table className={v4.table}>
            <thead>
              <tr>
                <th>{t('opsColEvent')}</th>
                <th>{t('opsColObject')}</th>
                <th>{t('opsColSeverity')}</th>
                <th>{t('opsColTime')}</th>
                <th>{t('opsColStatus')}</th>
                <th>{t('opsColSummary')}</th>
              </tr>
            </thead>
            <tbody>
              {filteredEvents.map((item) => {
                const sev = severityPill(item.severity)
                return <tr
                  key={item.id}
                  className={`${v4.tableRow} ${selectedEvent?.id === item.id ? v4.tableRowSelected : ''}`}
                  onClick={() => { setSelectedEventId(item.id) }}
                >
                  <td><span className={`${v4.pill} ${item.kind === 'raw' ? v4.pillWarn : v4.pillInfo}`}>
                    {t(item.kind === 'raw' ? 'opsEventRawAlarm' : 'opsEventAgentDiag')}
                  </span></td>
                  <td>{item.target}</td>
                  <td><span className={`${v4.pill} ${sev.cls}`}>{sev.label}</span></td>
                  <td>{item.time}</td>
                  <td><span className={v4.pill}>{t(item.statusKey)}</span></td>
                  <td>{item.summary}</td>
                </tr>
              })}
            </tbody>
          </table>
        </div>

        {selectedEvent !== undefined && <aside className={v4.card}>
          <div className={v4.chipRow} style={{ marginBottom: 10 }}>
            <span className={`${v4.pill} ${selectedEvent.kind === 'raw' ? v4.pillWarn : v4.pillInfo}`}>
              {t(selectedEvent.kind === 'raw' ? 'opsEventRawAlarm' : 'opsEventAgentDiag')}
            </span>
            <span className={`${v4.pill} ${severityPill(selectedEvent.severity).cls}`}>
              {severityPill(selectedEvent.severity).label}
            </span>
          </div>
          <h2 className={v4.panelTitle}>{selectedEvent.target}</h2>
          <div className={v4.fieldLabel} style={{ marginBottom: 6 }}>{t('opsEventRawMeta')}</div>
          <dl className={v4.kvList}>
            <dt>{t('opsEventAlarmCode')}</dt><dd><code>{selectedEvent.alarmCode}</code></dd>
            <dt>{t('opsEventAlarmContent')}</dt><dd>{selectedEvent.alarmContent}</dd>
            <dt>{t('opsEventAlarmTime')}</dt><dd>{selectedEvent.time}</dd>
            <dt>{t('opsEventResponsibleAgent')}</dt><dd>{selectedEvent.agent}</dd>
            <dt>{t('opsPresetUsed')}</dt><dd>{selectedEvent.preset}</dd>
            <dt>{t('opsEventUsedSkills')}</dt><dd>{selectedEvent.skills.join(' · ')}</dd>
            <dt>{t('opsEventUsedTools')}</dt><dd>{selectedEvent.tools.join(' · ')}</dd>
          </dl>
          <div className={v4.fieldLabel} style={{ margin: '12px 0 6px' }}>{t('opsEventConclusion')}</div>
          <p className={v4.cardSub}>{selectedEvent.conclusion}</p>
          <div className={v4.drawerActionsRow}>
            <button type="button" className={v4.btn} onClick={openAgents}>{t('navAgents')}</button>
            {canChat && <button type="button" className={v4.btnPrimary} onClick={() => {
              startDraft(t('opsSaveSkillPrompt', { title: selectedEvent.target, conclusion: selectedEvent.conclusion }))
            }}>{t('opsSaveAsSkill')}</button>}
          </div>
        </aside>}
      </div>
    </>}

    {tab === 'suggestions' && <>
      <div className={v4.notice}>
        <span className={v4.noticeIcon} aria-hidden="true"><IconEnhanceOutlineRegular size={16} /></span>
        <span>{t('opsSuggestionsNotice')}</span>
      </div>
      <div className={v4.splitWide}>
        <div className={v4.stack}>
          {SUGGESTION_ITEMS.map((item) => {
            const ignored = ignoredSuggestions[item.id] === true
            return <article
              key={item.id}
              className={`${v4.card} ${selectedSuggestion.id === item.id ? v4.cardSelected : ''}`}
              onClick={() => { setSelectedSuggestion(item) }}
              style={{ cursor: 'pointer', opacity: ignored ? 0.6 : 1 }}
            >
              <div className={v4.header}>
                <div className={v4.chipRow}>
                  <span className={`${v4.pill} ${v4.pillInfo}`}>{item.badge}</span>
                  <h2 className={v4.cardTitle}>{item.title}</h2>
                </div>
                <span className={`${v4.pill} ${ignored ? '' : v4.pillSuccess}`}>
                  {t(ignored ? 'opsSuggestionIgnored' : 'statusPending')}
                </span>
              </div>
              <p className={v4.cardSub}>{item.summary}</p>
              <div className={v4.rowMeta} style={{ marginTop: 10 }}>
                <span className={v4.metricLabel}>{t('opsSuggestionSessions', { count: String(item.sessions) })}</span>
                <span className={v4.metricLabel}>{t('opsSuggestionRuns', { count: String(item.runs) })}</span>
                <span className={v4.metricLabel}>{t('opsSuggestionBenefit', { benefit: item.benefit })}</span>
              </div>
            </article>
          })}
        </div>

        <aside className={v4.card}>
          <h2 className={v4.panelTitle}>{t('opsSuggestionDetailTitle')}</h2>
          <p className={v4.cardTitle}>{selectedSuggestion.title}</p>
          <div className={v4.fieldLabel} style={{ margin: '12px 0 6px' }}>{t('opsSuggestionToolsHeading')}</div>
          <ul className={v4.timeline}>
            {selectedSuggestion.tools.map(line => (
              <li key={line} className={v4.timelineItem}><div className={v4.timelineDesc}>{line}</div></li>
            ))}
          </ul>
          <div className={v4.fieldLabel} style={{ margin: '12px 0 6px' }}>{t('opsSuggestionStepsHeading')}</div>
          <ul className={v4.timeline}>
            {selectedSuggestion.steps.map(step => (
              <li key={step} className={v4.timelineItem}><div className={v4.timelineDesc}>{step}</div></li>
            ))}
          </ul>
          <div className={v4.fieldLabel} style={{ margin: '12px 0 6px' }}>{t('opsSuggestionFeedbackHeading')}</div>
          {selectedSuggestion.feedback.map(fb => <p key={fb} className={v4.cardSub}>{fb}</p>)}
          <div className={v4.fieldLabel} style={{ margin: '12px 0 6px' }}>{t('opsSuggestionImpactHeading')}</div>
          {selectedSuggestion.impact.map(imp => <p key={imp} className={v4.cardSub}>{imp}</p>)}
          <div className={v4.drawerActionsRow}>
            <button type="button" className={v4.btn} onClick={() => {
              setIgnoredSuggestions(prev => ({ ...prev, [selectedSuggestion.id]: !prev[selectedSuggestion.id] }))
            }}>{t(ignoredSuggestions[selectedSuggestion.id] ? 'opsSuggestionIgnored' : 'opsSuggestionIgnore')}</button>
            {canChat && <button type="button" className={v4.btnPrimary} onClick={() => {
              startDraft(t('opsSuggestionDraftPrompt', { title: selectedSuggestion.title, summary: selectedSuggestion.summary }))
            }}>{t('opsSuggestionGenerateDraft')}</button>}
          </div>
        </aside>
      </div>
    </>}
  </section>
}
