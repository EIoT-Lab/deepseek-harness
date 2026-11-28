/** The pilot Agent catalog and its handoff to the native workspace. */
import { useId, useState } from 'react'
import {
  IconAgentPresetOutlineRegular, IconDataOutlineRegular, IconGaugeOutlineRegular, IconLayersOutlineRegular,
  IconNewChatOutlineRegular, IconSearchOutlineRegular, Modal, SegmentedTabs,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime, SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ThingsBoardHomeKey } from './locales.ts'
import type { createTemperatureSource } from './TemperatureSource.ts'
import css from './AgentCenter.module.css'

const categories = ['agentLine', 'agentProcess', 'agentEquipment'] as const
const equipmentTypes = ['agentReactor', 'agentTower', 'agentExchanger', 'agentPump', 'agentTank', 'agentFilter'] as const
type Category = typeof categories[number]
type EquipmentType = typeof equipmentTypes[number]

interface AgentEntry {
  readonly name: ThingsBoardHomeKey
  readonly description: ThingsBoardHomeKey
  readonly preset: string
  readonly type?: EquipmentType
  readonly temperature?: true
}

const catalog: Record<Category, readonly AgentEntry[]> = {
  agentLine: [
    { name: 'lineHydration', description: 'lineHydrationDesc', preset: 'hydration-distillation-preset' },
    { name: 'linePilot', description: 'linePilotDesc', preset: 'process-optimization-preset' },
  ],
  agentProcess: [
    { name: 'processHydration', description: 'processHydrationDesc', preset: 'hydration-distillation-preset' },
    { name: 'processAcid', description: 'processAcidDesc', preset: 'decolorization-acidification' },
    { name: 'processCold', description: 'processColdDesc', preset: 'cold-crystallization-filtration' },
    { name: 'processSalt', description: 'processSaltDesc', preset: 'hcl-removal-precipitation' },
    { name: 'processCharging', description: 'processChargingDesc', preset: 'charging-condensation' },
    { name: 'processEvaporation', description: 'processEvaporationDesc', preset: 'evaporation-filtration' },
  ],
  agentEquipment: [
    { name: 'reactor', description: 'equipmentR01Desc', preset: 'hydration-distillation-preset', type: 'agentReactor', temperature: true },
    { name: 'equipmentT01', description: 'equipmentT01Desc', preset: 'distillation-optimization-preset', type: 'agentTower' },
    { name: 'equipmentE01', description: 'equipmentE01Desc', preset: 'equipment-diagnosis-preset', type: 'agentExchanger' },
    { name: 'equipmentP01', description: 'equipmentP01Desc', preset: 'process-optimization-preset', type: 'agentPump' },
  ],
}
const presets = [...new Set(Object.values(catalog).flat().map(entry => entry.preset))]
const icons = {
  agentLine: IconLayersOutlineRegular, agentProcess: IconDataOutlineRegular, agentEquipment: IconGaugeOutlineRegular,
}
const relation = ['agentRelationAgent', 'agentRelationPreset', 'agentRelationSkill', 'agentRelationTool'] as const

type Snapshot = ReturnType<ReturnType<typeof createTemperatureSource>['observable']['getSnapshot']>
type Props = PropsRuntime<'main'> & PropsLocale<'thingsboard.home'> & InjectFace<{
  readonly openPlant: () => void
  readonly startConversation: (name: string, description: string) => void
  readonly useTemperature: SnapshotSelectorHook<Snapshot>
}>

/** Render the category views and open native draft conversations for catalog entries. */
export function AgentCenter({ openPlant, startConversation, useTemperature, useRemoteAccess, t }: Props) {
  const [category, setCategory] = useState<Category>('agentLine')
  const [query, setQuery] = useState('')
  const [type, setType] = useState<EquipmentType | undefined>()
  const [dialog, setDialog] = useState<AgentEntry | 'presets'>()
  const id = useId()
  const canChat = useRemoteAccess('session/create')
  const reading = useTemperature(value => value.status === 'ready' ? value.series.points.at(-1) : undefined)
  const filter = query.trim().toLocaleLowerCase()
  const entries = catalog[category].filter(entry =>
    (category !== 'agentEquipment' || type === undefined || type === entry.type)
    && [t(entry.name), t(entry.description), entry.preset].some(value => value.toLocaleLowerCase().includes(filter)))
  const Icon = icons[category]
  const makeTab = (value: Category) => ({ value, label: t(value), id: `${id}-${value}`, panelId: `${id}-panel-${value}` })
  const chat = (entry: AgentEntry) => { startConversation(t(entry.name), t(entry.description)) }
  return <section className={css.page}>
    <header className={css.header}>
      <div className={css.heading}>
        <span className={css.mark} aria-hidden="true"><IconAgentPresetOutlineRegular size={28} /></span>
        <div><h1>{t('agents')}</h1><p>{t('agentSubtitle')}</p></div>
      </div>
      <button type="button" className={css.button} onClick={() => { setDialog('presets') }}>
        <IconLayersOutlineRegular size={16} aria-hidden="true" />{t('agentPresets')}
      </button>
    </header>
    <div className={css.tabRow}>
      <SegmentedTabs label={t('agents')} items={[makeTab(categories[0]), makeTab(categories[1]), makeTab(categories[2])]}
        value={category} onChange={(value) => { setCategory(value); setQuery('') }} className={css.tabs} />
      <span className={css.badge}>{t('agentCatalog')}</span>
    </div>
    <div role="tabpanel" id={`${id}-panel-${category}`} aria-labelledby={`${id}-${category}`}>
      {category !== 'agentLine' && <div className={css.filters}>
        <label className={css.search}>
          <IconSearchOutlineRegular size={17} aria-hidden="true" />
          <input type="search" aria-label={t('agentSearch')} placeholder={t('agentSearch')} value={query}
            onChange={(event) => { setQuery(event.target.value) }} />
        </label>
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
        {entries.map(entry => <article key={entry.name} className={css.card}>
          <div className={css.art} aria-hidden="true"><Icon size={44} /></div>
          <div className={css.summary}>
            <h2>{t(entry.name)}</h2>
            <p>{t(entry.description)}</p>
            <div className={css.preset}><IconLayersOutlineRegular size={14} aria-hidden="true" />{entry.preset}</div>
          </div>
          {category === 'agentEquipment' && <div className={css.reading}>
            {entry.temperature && reading !== undefined ? <>
              <span>{t('agentTemperatureSample')}</span>
              <strong>{new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(reading.value)} {t('temperatureUnit')}</strong>
            </> : <span>{t(entry.temperature ? 'agentTelemetryIdle' : 'agentTelemetryAbsent')}</span>}
          </div>}
          <div className={css.actions}>
            <button className={css.button} type="button" onClick={() => { setDialog(entry) }}>{t('agentDetails')}</button>
            {canChat && <button className={css.primary} type="button" onClick={() => { chat(entry) }}>
              <IconNewChatOutlineRegular size={16} aria-hidden="true" />{t('agentChat')}
            </button>}
          </div>
        </article>)}
      </div>
      {category === 'agentLine' && <section className={css.relation}>
        <h2>{t('agentRelation')}</h2>
        <ol>{relation.map(value => <li key={value}>{t(value)}</li>)}</ol>
      </section>}
      {category !== 'agentLine' && <footer className={css.footer}>
        <span aria-live="polite">{t('agentCount', { count: String(entries.length) })}</span>
        {category === 'agentEquipment' && <span>{t('agentDataNote')}</span>}
      </footer>}
    </div>
    {dialog !== undefined && <Modal open title={dialog === 'presets' ? t('agentPresets') : t(dialog.name)}
      closeLabel={t('agentClose')} onClose={() => { setDialog(undefined) }}>
      {dialog === 'presets' ? <>
        <p>{t('agentPresetNote')}</p>
        <ul className={css.presetList}>{presets.map(preset => <li key={preset}>{preset}</li>)}</ul>
      </> : <>
        <dl className={css.details}>
          <dt>{t('agentScope')}</dt><dd>{t(dialog.description)}</dd>
          <dt>{t('agentPresetRef')}</dt><dd>{dialog.preset}</dd>
          {dialog.type !== undefined && <><dt>{t('agentType')}</dt><dd>{t(dialog.type)}</dd></>}
        </dl>
        <div className={css.dialogActions}>
          {dialog.temperature && <button className={css.button} type="button" onClick={() => { setDialog(undefined); openPlant() }}>{t('openPlant')}</button>}
          {canChat && <button className={css.primary} type="button" onClick={() => { setDialog(undefined); chat(dialog) }}>{t('agentChat')}</button>}
        </div>
      </>}
    </Modal>}
  </section>
}
