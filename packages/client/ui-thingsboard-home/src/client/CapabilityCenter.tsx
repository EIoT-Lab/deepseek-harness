/** 5-tab Capability Center (Skills, Tools, Agent Presets, Knowledge, ThingsBoard) backed by live `eiot` DB & ThingsBoard API. */
import { useEffect, useMemo, useState } from 'react'
import {
  IconAgentPresetOutlineRegular, IconDataOutlineRegular,
  IconEnhanceOutlineRegular, IconGaugeOutlineRegular, IconLayersOutlineRegular,
  IconPlusOutlineRegular, IconSearchOutlineRegular, Modal,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime, SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots/client'
import {
  KNOWLEDGE_CATALOG, PRESET_CATALOG, SKILL_CATALOG, TB_PMIDA_TREE, TOOL_CATALOG,
  type SkillItem, type ToolItem,
} from './eiot-catalog.ts'
import type { EiotDataSnapshot, EiotDataSource, LiveEquipmentDevice } from './EiotDataSource.ts'
import type { createTemperatureSource } from './TemperatureSource.ts'
import v4 from './EiotV4.module.css'

const capSections = ['skills', 'tools', 'presets', 'knowledge', 'thingsboard'] as const
type CapTab = typeof capSections[number]

interface DisplayPreset {
  readonly id: string
  readonly key: string
  readonly displayName: string
  readonly version: string
  readonly runtimePresetId: string
  readonly description: string
  readonly model: string
  readonly persona: string
  readonly evalScore: string
  readonly agentCount: number
  readonly skills: readonly string[]
  readonly tools: readonly string[]
  readonly knowledge: readonly string[]
}

type TempSnapshot = ReturnType<ReturnType<typeof createTemperatureSource>['observable']['getSnapshot']>
type Props = PropsRuntime<'main'> & PropsLocale<'thingsboard.home'> & InjectFace<{
  readonly useTemperature: SnapshotSelectorHook<TempSnapshot>
  readonly useEiot: SnapshotSelectorHook<EiotDataSnapshot>
  readonly refreshTemperature: () => Promise<void>
  readonly refreshEiot: (forceHierarchy?: boolean) => Promise<void>
  readonly loadEquipmentTelemetry: EiotDataSource['loadEquipmentTelemetry']
  readonly loadDeviceTimeseries: EiotDataSource['loadDeviceTimeseries']
  readonly openOverview: () => void
  readonly openAgents: () => void
  readonly startDraft: (prompt: string) => void
}>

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

/** Render the 5-tab V4 Capability Center wired to live `eiot.preset_versions` and ThingsBoard REST API. */
export function CapabilityCenter({
  useTemperature, useEiot, refreshTemperature, refreshEiot,
  loadEquipmentTelemetry, loadDeviceTimeseries,
  openOverview, openAgents, startDraft, useRemoteAccess, t,
}: Props) {
  const [tab, setTab] = useState<CapTab>('skills')
  const [skillQuery, setSkillQuery] = useState('')
  const [toolQuery, setToolQuery] = useState('')
  const [kbQuery, setKbQuery] = useState('')
  const [retrievalQuery, setRetrievalQuery] = useState(() => t('capSearchDefaultQuery'))
  const [tbProcessFilter, setTbProcessFilter] = useState('')
  const [tbSearch, setTbSearch] = useState('')
  const [selectedTbId, setSelectedTbId] = useState<string>(TB_PMIDA_TREE[0].id)
  const [detailSkill, setDetailSkill] = useState<SkillItem | undefined>()
  const [detailTool, setDetailTool] = useState<ToolItem | undefined>()
  const [detailPreset, setDetailPreset] = useState<DisplayPreset | undefined>()

  const canChat = useRemoteAccess('session/create')
  const tempSnapshot = useTemperature(value => value)
  const eiot = useEiot(value => value)
  const isLiveDb = eiot.dbStatus === 'ready' && eiot.presets.length > 0
  const liveHierarchy = eiot.tbStatus === 'ready' && eiot.hierarchy !== null && eiot.hierarchy.processes.length > 0
    ? eiot.hierarchy
    : null
  const isLiveTb = liveHierarchy !== null

  const presets = useMemo((): readonly DisplayPreset[] => {
    if (isLiveDb) {
      return eiot.presets.map((p): DisplayPreset => ({
        id: p.id,
        key: p.presetKey,
        displayName: p.displayName,
        version: p.versionLabel,
        runtimePresetId: p.runtimePresetId,
        description: p.description,
        model: p.model,
        persona: p.persona,
        evalScore: p.evalScore,
        agentCount: p.agentCount,
        skills: p.skills,
        tools: p.tools,
        knowledge: p.knowledge,
      }))
    }
    return PRESET_CATALOG.map((p): DisplayPreset => ({
      id: p.key,
      key: p.key,
      displayName: p.key,
      version: p.version,
      runtimePresetId: 'standard',
      description: p.description,
      model: p.model,
      persona: p.persona,
      evalScore: p.passRate,
      agentCount: p.agentCount,
      skills: [],
      tools: [],
      knowledge: [],
    }))
  }, [eiot.presets, isLiveDb])

  const liveEquipmentList = useMemo(() => {
    if (liveHierarchy === null) return []
    return liveHierarchy.processes.flatMap(proc => proc.equipment)
  }, [liveHierarchy])

  const activeLiveEquipment = useMemo(() => {
    if (liveEquipmentList.length === 0) return undefined
    return liveEquipmentList.find(eq => eq.id === selectedTbId)
      ?? liveEquipmentList.find(eq => eq.name === '0701-R-01')
      ?? liveEquipmentList[0]
  }, [liveEquipmentList, selectedTbId])

  useEffect(() => {
    if (tab === 'thingsboard' && activeLiveEquipment !== undefined) {
      void loadEquipmentTelemetry(activeLiveEquipment.id)
    }
  }, [activeLiveEquipment, loadEquipmentTelemetry, tab])

  const tabLabels: Record<CapTab, string> = {
    skills: t('capTabSkills'),
    tools: t('capTabTools'),
    presets: t('capTabPresets'),
    knowledge: t('capTabKnowledge'),
    thingsboard: t('capTabThingsboard'),
  }

  const filteredSkills = SKILL_CATALOG.filter(item =>
    `${t(item.nameKey)} ${t(item.descKey)} ${item.version}`.toLocaleLowerCase().includes(skillQuery.trim().toLocaleLowerCase()))
  const filteredTools = TOOL_CATALOG.filter(item =>
    `${t(item.nameKey)} ${t(item.descKey)} ${item.version}`.toLocaleLowerCase().includes(toolQuery.trim().toLocaleLowerCase()))
  const filteredKnowledge = KNOWLEDGE_CATALOG.filter(item =>
    `${t(item.nameKey)} ${t(item.descKey)}`.toLocaleLowerCase().includes(kbQuery.trim().toLocaleLowerCase()))
  const retrievalHits = KNOWLEDGE_CATALOG.filter((item) => {
    const q = retrievalQuery.trim().toLocaleLowerCase()
    if (q === '') return true
    return `${t(item.nameKey)} ${item.sampleSnippet} ${item.sampleSource}`.toLocaleLowerCase().includes(q)
  })

  const fallbackNode = TB_PMIDA_TREE.find(node => node.id === selectedTbId) ?? TB_PMIDA_TREE[0]
  const liveTelemetry = activeLiveEquipment === undefined ? undefined : eiot.equipmentTelemetry[activeLiveEquipment.id]

  const mappedAgent = useMemo(() => {
    if (activeLiveEquipment === undefined || eiot.agents.length === 0) return undefined
    return eiot.agents.find(a => a.targetIds.includes(activeLiveEquipment.id))
      ?? eiot.agents.find(a => a.targetIds.includes(activeLiveEquipment.processId))
      ?? eiot.agents.find(a => a.scopeKind === 'line')
  }, [activeLiveEquipment, eiot.agents])

  const filteredLiveEquipment = useMemo(() => {
    const q = tbSearch.trim().toLocaleLowerCase()
    return liveEquipmentList.filter(eq =>
      (tbProcessFilter === '' || eq.processId === tbProcessFilter)
      && (q === '' || `${eq.name} ${eq.label} ${eq.processName}`.toLocaleLowerCase().includes(q)))
  }, [liveEquipmentList, tbProcessFilter, tbSearch])

  const selectSensorCurve = (dev: LiveEquipmentDevice): void => {
    if (dev.telemetryKey === '') return
    void loadDeviceTimeseries(dev.id, `${dev.name} · ${dev.label}`, dev.telemetryKey, dev.unit, 24)
  }

  const tempSeries = tempSnapshot.status === 'ready' ? tempSnapshot.series : undefined
  const activeSeriesPoints = eiot.deviceSeries.status === 'ready' && eiot.deviceSeries.points.length > 0
    ? eiot.deviceSeries.points.map(p => p.value)
    : (tempSeries?.points.map(p => p.value) ?? [])
  const chartPoints = buildPolyline(activeSeriesPoints)

  const headerAction = () => {
    if (tab === 'skills') return { label: t('capNewSkill'), onClick: () => { startDraft(t('capSkillDraftPrompt')) } }
    if (tab === 'tools') return { label: t('capRegisterTool'), onClick: () => { startDraft(t('capToolNotice')) } }
    if (tab === 'presets') return { label: t('capNewPreset'), onClick: () => { startDraft(t('capPresetDraftPrompt')) } }
    if (tab === 'knowledge') return { label: t('capUploadDoc'), onClick: () => { startDraft(t('capKnowledgeNotice')) } }
    return {
      label: t('liveSyncNow'),
      onClick: () => {
        void refreshEiot(true)
        if (activeLiveEquipment !== undefined) void loadEquipmentTelemetry(activeLiveEquipment.id, true)
        void refreshTemperature()
      },
    }
  }
  const action = headerAction()

  return <section className={v4.page}>
    <header className={v4.header}>
      <div className={v4.heading}>
        <span className={v4.mark} aria-hidden="true"><IconLayersOutlineRegular size={22} /></span>
        <div>
          <div className={v4.chipRow}>
            <h1>{t('capabilities')}</h1>
            <span className={`${v4.pill} ${isLiveDb ? v4.pillSuccess : ''}`}>
              {t(isLiveDb ? 'liveDbBadge' : 'liveDemoFallback')}
            </span>
            {isLiveTb && <span className={`${v4.pill} ${v4.pillInfo}`}>{t('liveTbBadge')}</span>}
          </div>
          <p>{t('capSubtitle')}</p>
        </div>
      </div>
      <div className={v4.headerActions}>
        {(canChat || tab === 'thingsboard') && <button type="button" className={v4.btnPrimary} onClick={action.onClick}>
          <IconPlusOutlineRegular size={16} aria-hidden="true" />
          <span>{action.label}</span>
        </button>}
      </div>
    </header>

    <div className={v4.tabBar} role="tablist" aria-label={t('capabilities')}>
      {capSections.map(item => <button
        key={item}
        type="button"
        role="tab"
        aria-selected={tab === item}
        className={v4.tab}
        onClick={() => { setTab(item) }}
      >{tabLabels[item]}</button>)}
    </div>

    {tab === 'skills' && <>
      <div className={v4.notice}>
        <span className={v4.noticeIcon} aria-hidden="true"><IconEnhanceOutlineRegular size={16} /></span>
        <span>{t('capSkillNotice')}</span>
      </div>
      <div className={v4.split}>
        <div className={v4.stack}>
          {filteredSkills.map((skill) => {
            const skillTitle = t(skill.nameKey)
            const liveRefCount = isLiveDb
              ? presets.filter(p => p.skills.some(s => s.includes(skillTitle))).length
              : skill.presetCount
            return <article key={skill.id} className={v4.rowCard}>
              <div className={v4.rowLead}>
                <span className={v4.rowIcon} aria-hidden="true"><IconEnhanceOutlineRegular size={20} /></span>
                <div>
                  <div className={v4.chipRow}>
                    <h2 className={v4.cardTitle}>{skillTitle}</h2>
                    <span className={v4.pill}>{skill.version}</span>
                    <span className={`${v4.pill} ${v4.pillSuccess}`}>{t(skill.statusKey)}</span>
                  </div>
                  <p className={v4.cardSub}>{t(skill.descKey)}</p>
                </div>
              </div>
              <div className={v4.rowMeta}>
                <div className={v4.metricCell}>
                  <span className={v4.metricLabel}>{t('capReferencedPresets')}</span>
                  <span className={v4.metricBig}>{liveRefCount}</span>
                </div>
                <div className={v4.metricCell}>
                  <span className={v4.metricLabel}>{t('capLatestEval')}</span>
                  <span className={`${v4.pill} ${v4.pillSuccess}`}>{t('capEvalPassed', { score: skill.evalScore })}</span>
                </div>
                <button type="button" className={v4.btn} onClick={() => { setDetailSkill(skill) }}>{t('viewDetails')}</button>
              </div>
            </article>
          })}
        </div>
        <aside className={v4.stack}>
          <div className={v4.card}>
            <h2 className={v4.panelTitle}>{t('filterHeading')}</h2>
            <div className={v4.fieldGroup}>
              <label className={v4.fieldLabel} htmlFor="cap-skill-q">{t('filterKeyword')}</label>
              <label className={v4.searchBox}>
                <IconSearchOutlineRegular size={15} aria-hidden="true" />
                <input id="cap-skill-q" type="search" value={skillQuery} placeholder={t('capSkillSearch')}
                  onChange={(event) => { setSkillQuery(event.target.value) }} />
              </label>
            </div>
          </div>
          <div className={v4.card}>
            <h2 className={v4.panelTitle}>{t('capExtractSkillTitle')}</h2>
            <p className={v4.cardSub}>{t('capExtractSkillDesc')}</p>
            {canChat && <div className={v4.drawerActionsRow}>
              <button type="button" className={v4.btnPrimary} onClick={() => { startDraft(t('capSkillDraftPrompt')) }}>
                {t('capExtractSkillCta')}
              </button>
            </div>}
          </div>
        </aside>
      </div>
    </>}

    {tab === 'tools' && <>
      <div className={v4.notice}>
        <span className={v4.noticeIcon} aria-hidden="true"><IconGaugeOutlineRegular size={16} /></span>
        <span>{t('capToolNotice')}</span>
      </div>
      <div className={v4.split}>
        <div className={v4.stack}>
          {filteredTools.map((tool) => {
            const toolTitle = t(tool.nameKey)
            const livePresetCount = isLiveDb
              ? presets.filter(p => p.tools.some(name => name.includes(toolTitle))).length
              : tool.presetCount
            return <article key={tool.id} className={v4.rowCard}>
              <div className={v4.rowLead}>
                <span className={v4.rowIcon} aria-hidden="true"><IconDataOutlineRegular size={20} /></span>
                <div>
                  <div className={v4.chipRow}>
                    <h2 className={v4.cardTitle}>{toolTitle}</h2>
                    <span className={v4.pill}>{t(tool.typeKey)}</span>
                    <span className={v4.pill}>{tool.version}</span>
                    <span className={`${v4.pill} ${v4.pillSuccess}`}>{t(tool.statusKey)}</span>
                  </div>
                  <p className={v4.cardSub}>{t(tool.descKey)}</p>
                </div>
              </div>
              <div className={v4.rowMeta}>
                <div className={v4.metricCell}>
                  <span className={v4.metricLabel}>{t('capReferencedSkills')}</span>
                  <span className={v4.metricBig}>{tool.skillCount}</span>
                </div>
                <div className={v4.metricCell}>
                  <span className={v4.metricLabel}>{t('capReferencedPresets')}</span>
                  <span className={v4.metricBig}>{livePresetCount}</span>
                </div>
                <button type="button" className={v4.btn} onClick={() => { setDetailTool(tool) }}>{t('viewDetails')}</button>
              </div>
            </article>
          })}
        </div>
        <aside className={v4.card}>
          <h2 className={v4.panelTitle}>{t('filterHeading')}</h2>
          <div className={v4.fieldGroup}>
            <label className={v4.fieldLabel} htmlFor="cap-tool-q">{t('filterKeyword')}</label>
            <label className={v4.searchBox}>
              <IconSearchOutlineRegular size={15} aria-hidden="true" />
              <input id="cap-tool-q" type="search" value={toolQuery} placeholder={t('capToolSearch')}
                onChange={(event) => { setToolQuery(event.target.value) }} />
            </label>
          </div>
        </aside>
      </div>
    </>}

    {tab === 'presets' && <>
      <div className={v4.notice}>
        <span className={v4.noticeIcon} aria-hidden="true"><IconAgentPresetOutlineRegular size={16} /></span>
        <span>{t('capPresetNotice')}</span>
      </div>
      <div className={v4.split}>
        <div className={v4.stack}>
          {presets.map(preset => <article key={preset.id} className={v4.rowCard}>
            <div className={v4.rowLead}>
              <span className={v4.rowIcon} aria-hidden="true"><IconAgentPresetOutlineRegular size={20} /></span>
              <div>
                <div className={v4.chipRow}>
                  <h2 className={v4.cardTitle}>{preset.key}</h2>
                  <span className={v4.pill}>{preset.version}</span>
                  <span className={`${v4.pill} ${v4.pillSuccess}`}>{t('statusPublished')}</span>
                </div>
                <p className={v4.cardSub}>{preset.description}</p>
                <div className={v4.chipRow} style={{ marginTop: 8 }}>
                  <span className={v4.pill}>{t('capModelLabel')}：{preset.model}</span>
                  <span className={v4.pill}>{t('liveRuntimePreset')}：{preset.runtimePresetId}</span>
                  <span className={v4.pill}>{t('capReferencedSkills')}：{preset.skills.length}</span>
                  <span className={v4.pill}>{t('capTabTools')}：{preset.tools.length}</span>
                </div>
              </div>
            </div>
            <div className={v4.rowMeta}>
              <div className={v4.metricCell}>
                <span className={v4.metricLabel}>{t('capLatestEval')}</span>
                <span className={`${v4.pill} ${v4.pillSuccess}`}>{t('capEvalPassed', { score: preset.evalScore })}</span>
              </div>
              <span className={v4.metricLabel}>{t('capUsedByAgents', { count: String(preset.agentCount) })}</span>
              <button type="button" className={v4.btn} onClick={() => { setDetailPreset(preset) }}>{t('viewDetails')}</button>
            </div>
          </article>)}
        </div>
        <aside className={v4.card}>
          <h2 className={v4.panelTitle}>{t('capPresetRelation')}</h2>
          <ul className={v4.timeline}>
            <li className={v4.timelineItem}><div className={v4.timelineTitle}>{t('capPresetStep1')}</div></li>
            <li className={v4.timelineItem}><div className={v4.timelineTitle}>{t('capPresetStep2')}</div></li>
            <li className={v4.timelineItem}><div className={v4.timelineTitle}>{t('capPresetStep3')}</div></li>
          </ul>
          <div className={v4.drawerActionsRow}>
            <button type="button" className={v4.btn} onClick={openAgents}>{t('navAgents')}</button>
          </div>
        </aside>
      </div>
    </>}

    {tab === 'knowledge' && <>
      <div className={v4.notice}>
        <span className={v4.noticeIcon} aria-hidden="true"><IconLayersOutlineRegular size={16} /></span>
        <span>{t('capKnowledgeNotice')}</span>
      </div>
      <div className={v4.splitWide}>
        <div className={v4.stack}>
          <label className={v4.searchBox}>
            <IconSearchOutlineRegular size={15} aria-hidden="true" />
            <input type="search" value={kbQuery} placeholder={t('capKnowledgeSearch')} aria-label={t('capKnowledgeSearch')}
              onChange={(event) => { setKbQuery(event.target.value) }} />
          </label>
          {filteredKnowledge.map(kb => <article key={kb.id} className={v4.rowCard}>
            <div className={v4.rowLead}>
              <span className={v4.rowIcon} aria-hidden="true"><IconLayersOutlineRegular size={20} /></span>
              <div>
                <div className={v4.chipRow}>
                  <h2 className={v4.cardTitle}>{t(kb.nameKey)}</h2>
                  <span className={`${v4.pill} ${v4.pillSuccess}`}>{t('statusIndexed')}</span>
                </div>
                <p className={v4.cardSub}>{t(kb.descKey)}</p>
              </div>
            </div>
            <div className={v4.rowMeta}>
              <div className={v4.metricCell}><span className={v4.metricLabel}>{t('capDocCount')}</span><span className={v4.metricBig}>{kb.docs}</span></div>
              <div className={v4.metricCell}><span className={v4.metricLabel}>{t('capAuthorizedPresets')}</span><span className={v4.metricBig}>{kb.presetCount}</span></div>
              <div className={v4.metricCell}><span className={v4.metricLabel}>{t('capUpdatedAt')}</span><span className={v4.metricValue}>{kb.updatedAt}</span></div>
            </div>
          </article>)}
        </div>
        <aside className={v4.card}>
          <h2 className={v4.panelTitle}>{t('capSearchTest')}</h2>
          <div className={v4.fieldGroup}>
            <label className={v4.searchBox}>
              <IconSearchOutlineRegular size={15} aria-hidden="true" />
              <input type="search" value={retrievalQuery} placeholder={t('capSearchTestPlaceholder')} aria-label={t('capSearchTest')}
                onChange={(event) => { setRetrievalQuery(event.target.value) }} />
            </label>
          </div>
          <ul className={v4.timeline}>
            {retrievalHits.map(hit => <li key={hit.id} className={v4.timelineItem}>
              <div className={v4.timelineTitle}>{t(hit.nameKey)}</div>
              <div className={v4.timelineDesc}>{hit.sampleSnippet}</div>
              <div className={v4.metricLabel}>{t('capSearchSource')}：{hit.sampleSource}</div>
            </li>)}
          </ul>
        </aside>
      </div>
    </>}

    {tab === 'thingsboard' && <>
      <div className={v4.rowCard} style={{ marginBottom: 14 }}>
        <div className={v4.rowLead}>
          <span className={v4.rowIcon} aria-hidden="true"><IconDataOutlineRegular size={20} /></span>
          <div>
            <div className={v4.chipRow}>
              <h2 className={v4.cardTitle}>{t('capTbTitle')}</h2>
              <span className={`${v4.pill} ${isLiveTb ? v4.pillSuccess : v4.pillInfo}`}>
                {t(isLiveTb ? 'capTbConnected' : 'liveDemoFallback')}
              </span>
              {liveHierarchy !== null && <span className={v4.pill}>
                {t('capCountUnits', { count: String(liveHierarchy.totalEquipment) })}
              </span>}
            </div>
            <p className={v4.cardSub}>
              {t('capTbCluster')}：10.88.0.2:18080 · {eiot.hierarchy?.line?.name ?? t('plantName')}
            </p>
          </div>
        </div>
        <div className={v4.headerActions}>
          <button type="button" className={v4.btn} onClick={openOverview}>{t('capTbOpenOverview')}</button>
          <button type="button" className={v4.btnPrimary} onClick={() => {
            void refreshEiot(true)
            if (activeLiveEquipment !== undefined) void loadEquipmentTelemetry(activeLiveEquipment.id, true)
            void refreshTemperature()
          }}>{t('capTbQueryTest')}</button>
        </div>
      </div>
      <div className={v4.notice}>
        <span className={v4.noticeIcon} aria-hidden="true"><IconDataOutlineRegular size={16} /></span>
        <span>{t('capTbNotice')}</span>
      </div>
      <div className={v4.threeCol}>
        <aside className={v4.card}>
          <h2 className={v4.panelTitle}>{t('capTbPlantTree')}</h2>
          {liveHierarchy !== null && <>
            <div className={v4.fieldGroup}>
              <select
                className={v4.select}
                aria-label={t('filterAllCategories')}
                value={tbProcessFilter}
                onChange={(event) => { setTbProcessFilter(event.target.value) }}
              >
                <option value="">{t('filterAllCategories')} ({liveHierarchy.processes.length})</option>
                {liveHierarchy.processes.map(proc => (
                  <option key={proc.id} value={proc.id}>{proc.name} ({proc.equipment.length})</option>
                ))}
              </select>
            </div>
            <div className={v4.fieldGroup}>
              <label className={v4.searchBox}>
                <IconSearchOutlineRegular size={14} aria-hidden="true" />
                <input type="search" value={tbSearch} placeholder={t('agentSearch')} aria-label={t('agentSearch')}
                  onChange={(event) => { setTbSearch(event.target.value) }} />
              </label>
            </div>
            <div className={v4.treeList} style={{ maxHeight: 420, overflowY: 'auto' }}>
              {filteredLiveEquipment.map(eq => <button
                key={eq.id}
                type="button"
                className={v4.treeBtn}
                aria-current={activeLiveEquipment?.id === eq.id ? 'true' : undefined}
                onClick={() => { setSelectedTbId(eq.id) }}
              >
                <span>{eq.name} {eq.label}</span>
                <span className={v4.metricLabel}>{eq.processName}</span>
              </button>)}
            </div>
          </>}
          {!isLiveTb && <div className={v4.treeList}>
            {TB_PMIDA_TREE.map(node => <button
              key={node.id}
              type="button"
              className={v4.treeBtn}
              aria-current={node.id === fallbackNode.id ? 'true' : undefined}
              onClick={() => { setSelectedTbId(node.id) }}
            >
              <span>{node.name}</span>
              <span className={v4.metricLabel}>{node.process}</span>
            </button>)}
          </div>}
        </aside>

        <div className={v4.stack}>
          <article className={v4.card}>
            <div className={v4.header} style={{ marginBottom: 10 }}>
              <div>
                <h2 className={v4.panelTitle}>
                  {activeLiveEquipment !== undefined
                    ? `${activeLiveEquipment.name} ${activeLiveEquipment.label} · ${t('capTbPointsTitle')}`
                    : `${fallbackNode.name} · ${t('capTbPointsTitle')}`}
                </h2>
                {isLiveTb && <p className={v4.cardSub}>{t('liveClickSensorCurve')}</p>}
              </div>
              {activeLiveEquipment !== undefined && <span className={v4.pill}>{activeLiveEquipment.processName}</span>}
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
                  {isLiveTb && liveTelemetry?.status === 'loading' && <tr>
                    <td colSpan={5}>{t('liveLoadingSensors')}</td>
                  </tr>}
                  {isLiveTb && liveTelemetry?.status === 'ready' && liveTelemetry.devices.length === 0 && <tr>
                    <td colSpan={5}>{t('liveNoSensors')}</td>
                  </tr>}
                  {isLiveTb && liveTelemetry?.status === 'ready' && liveTelemetry.devices.map(dev => (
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
                  {!isLiveTb && fallbackNode.points.map(pt => <tr key={pt.key}>
                    <td>{pt.desc}</td>
                    <td><code>{pt.key}</code></td>
                    <td>{pt.unit}</td>
                    <td><strong>{pt.value}</strong></td>
                    <td><span className={`${v4.pill} ${v4.pillSuccess}`}>{t('statusNormal')}</span></td>
                  </tr>)}
                </tbody>
              </table>
            </div>
          </article>

          {(eiot.deviceSeries.status !== 'idle' || tempSeries !== undefined) && <article className={v4.card}>
            <h2 className={v4.panelTitle}>
              {eiot.deviceSeries.deviceName !== undefined
                ? t('liveCurveHeading', { name: eiot.deviceSeries.deviceName })
                : t('agentTrendTitle')}
            </h2>
            {eiot.deviceSeries.status === 'loading'
              ? <p className={v4.cardSub}>{t('liveLoadingSensors')}</p>
              : chartPoints === ''
                ? <p className={v4.cardSub}>{t('liveCurveEmpty')}</p>
                : <svg className={v4.chartSvg} viewBox="0 0 600 150" role="img" aria-label={t('agentTrendTitle')}>
                  <polyline className={v4.chartPath} points={chartPoints} />
                </svg>}
          </article>}
        </div>

        <aside className={v4.card}>
          <h2 className={v4.panelTitle}>{t('capTbAgentMapping')}</h2>
          <dl className={v4.kvList}>
            <dt>{t('capTbRelatedAgent')}</dt>
            <dd>{mappedAgent?.name ?? fallbackNode.agentName}</dd>
            <dt>{t('capTbRelatedPreset')}</dt>
            <dd>{mappedAgent !== undefined ? `${mappedAgent.presetKey} ${mappedAgent.presetVersionLabel}` : fallbackNode.preset}</dd>
            <dt>{t('capTbRelatedSkills')}</dt>
            <dd>{mappedAgent !== undefined ? mappedAgent.skills.join('、') : fallbackNode.skills}</dd>
          </dl>
          <div className={v4.drawerActionsRow}>
            <button type="button" className={v4.btn} onClick={openAgents}>{t('navAgents')}</button>
          </div>
        </aside>
      </div>
    </>}

    {detailSkill !== undefined && <Modal open closeLabel={t('closeDrawer')} onClose={() => { setDetailSkill(undefined) }} title={t(detailSkill.nameKey)}>
      <p className={v4.cardSub}>{t(detailSkill.descKey)}</p>
      <dl className={v4.kvList} style={{ marginTop: 12 }}>
        <dt>{t('capVersion')}</dt><dd>{detailSkill.version}</dd>
        <dt>{t('capLatestEval')}</dt><dd>{t('capEvalPassed', { score: detailSkill.evalScore })}</dd>
        <dt>{t('agentBoundTools')}</dt><dd>{detailSkill.tools.join(' · ')}</dd>
      </dl>
      <ul className={v4.timeline} style={{ marginTop: 12 }}>
        {detailSkill.steps.map(step => <li key={step} className={v4.timelineItem}><div className={v4.timelineDesc}>{step}</div></li>)}
      </ul>
    </Modal>}

    {detailTool !== undefined && <Modal open closeLabel={t('closeDrawer')} onClose={() => { setDetailTool(undefined) }} title={t(detailTool.nameKey)}>
      <p className={v4.cardSub}>{t(detailTool.descKey)}</p>
      <dl className={v4.kvList} style={{ marginTop: 12 }}>
        <dt>{t('capVersion')}</dt><dd>{detailTool.version}</dd>
        <dt>{t('capToolSchema')}</dt><dd><code>{detailTool.schemaPreview}</code></dd>
      </dl>
    </Modal>}

    {detailPreset !== undefined && <Modal
      open
      closeLabel={t('closeDrawer')}
      onClose={() => { setDetailPreset(undefined) }}
      title={`${detailPreset.key} ${detailPreset.version}`}
    >
      <p className={v4.cardSub}>{detailPreset.description}</p>
      <dl className={v4.kvList} style={{ marginTop: 12 }}>
        <dt>{t('capModelLabel')}</dt><dd>{detailPreset.model}</dd>
        <dt>{t('capPersonaLabel')}</dt><dd>{detailPreset.persona}</dd>
        <dt>{t('liveRuntimePreset')}</dt><dd>{detailPreset.runtimePresetId}</dd>
        <dt>{t('agentBoundSkills')}</dt><dd>{detailPreset.skills.join(' · ')}</dd>
        <dt>{t('agentBoundTools')}</dt><dd>{detailPreset.tools.join(' · ')}</dd>
      </dl>
    </Modal>}
  </section>
}
