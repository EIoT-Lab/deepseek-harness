/** Application navigation chrome around the native DSH workspace frame (EIoT OS V4). */
import { useMemo, useState, type ReactNode } from 'react'
import {
  IconAgentPresetOutlineRegular, IconClockOutlineRegular, IconDataOutlineRegular,
  IconEnhanceOutlineRegular, IconGaugeOutlineRegular, IconLayersOutlineRegular,
  IconNewChatOutlineRegular, IconPanelLeftOutlineRegular, IconSearchOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { InjectFace, PropsLocale, PropsRenderSlots, PropsRuntime, SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { AccountSnapshot } from './AccountSource.ts'
import type { EiotDataSnapshot } from './EiotDataSource.ts'
import { AGENT_CATALOG, PRESET_CATALOG, SKILL_CATALOG, TB_PMIDA_TREE, TOOL_CATALOG } from './eiot-catalog.ts'
import { ThingsBoardAccount } from './ThingsBoardAccount.tsx'
import css from './EiotShell.module.css'

const destinations = [
  { id: 'eiot-digital-plant', labelKey: 'navPlant', Icon: IconGaugeOutlineRegular },
  { id: 'eiot-agents', labelKey: 'navAgents', Icon: IconAgentPresetOutlineRegular },
  { id: null, labelKey: 'navWorkspace', Icon: IconNewChatOutlineRegular },
  { id: 'eiot-capabilities', labelKey: 'navCapabilities', Icon: IconLayersOutlineRegular },
  { id: 'eiot-operations', labelKey: 'navOperations', Icon: IconClockOutlineRegular },
  { id: 'data-overview', labelKey: 'navDataOverview', Icon: IconDataOutlineRegular },
] as const

interface SearchHit {
  readonly id: string
  readonly title: string
  readonly category: string
  readonly panelId: MainPanelId | null
}

type Props = Pick<PropsRuntime<'shell.chrome'>, 'usePanelInfo'> & PropsRenderSlots<'shell.settings'> & PropsLocale<'thingsboard.home'> & InjectFace<{
  readonly useAccount: SnapshotSelectorHook<AccountSnapshot>
  readonly useEiot: SnapshotSelectorHook<EiotDataSnapshot>
  readonly select: (id: MainPanelId | null) => void
}> & { readonly children: ReactNode }

/** Keep V4 plant navigation, global search, quick Ask EIoT, and account access around native DSH chat. */
export function EiotShell({ children, usePanelInfo, useAccount, useEiot, renderSlot, select, t }: Props) {
  const active = usePanelInfo(info => info.activePanelId)
  const eiot = useEiot(value => value)
  const [compact, setCompact] = useState(false)
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)

  const livePlantTitle = eiot.hierarchy?.plant !== null && eiot.hierarchy?.line !== null && eiot.hierarchy !== null
    ? `${eiot.hierarchy.plant.label} · ${eiot.hierarchy.line.name}`
    : t('plantName')

  const searchHits = useMemo((): readonly SearchHit[] => {
    const trimmed = query.trim().toLocaleLowerCase()
    if (trimmed === '') return []
    const hits: SearchHit[] = []
    if (eiot.agents.length > 0) {
      for (const agent of eiot.agents) {
        if (`${agent.name} ${agent.presetKey} ${agent.responsibility}`.toLocaleLowerCase().includes(trimmed)) {
          hits.push({ id: agent.id, title: agent.name, category: t('navAgents'), panelId: 'eiot-agents' as MainPanelId })
        }
      }
    } else {
      for (const agent of AGENT_CATALOG) {
        const title = t(agent.nameKey)
        if (`${title} ${agent.preset} ${agent.processUnit}`.toLocaleLowerCase().includes(trimmed)) {
          hits.push({ id: agent.id, title, category: t('navAgents'), panelId: 'eiot-agents' as MainPanelId })
        }
      }
    }
    if (eiot.hierarchy !== null && eiot.hierarchy.processes.length > 0) {
      for (const proc of eiot.hierarchy.processes) {
        for (const eq of proc.equipment) {
          if (`${eq.name} ${eq.label} ${proc.name}`.toLocaleLowerCase().includes(trimmed)) {
            hits.push({
              id: eq.id,
              title: `${eq.name} ${eq.label}`,
              category: t('capTabThingsboard'),
              panelId: 'eiot-capabilities' as MainPanelId,
            })
          }
        }
      }
    } else {
      for (const eq of TB_PMIDA_TREE) {
        if (`${eq.id} ${eq.name} ${eq.process}`.toLocaleLowerCase().includes(trimmed)) {
          hits.push({ id: eq.id, title: eq.name, category: t('navPlant'), panelId: 'eiot-digital-plant' as MainPanelId })
        }
      }
    }
    for (const skill of SKILL_CATALOG) {
      const title = t(skill.nameKey)
      if (`${title} ${t(skill.descKey)}`.toLocaleLowerCase().includes(trimmed)) {
        hits.push({ id: skill.id, title, category: t('capTabSkills'), panelId: 'eiot-capabilities' as MainPanelId })
      }
    }
    for (const tool of TOOL_CATALOG) {
      const title = t(tool.nameKey)
      if (`${title} ${t(tool.descKey)}`.toLocaleLowerCase().includes(trimmed)) {
        hits.push({ id: tool.id, title, category: t('capTabTools'), panelId: 'eiot-capabilities' as MainPanelId })
      }
    }
    if (eiot.presets.length > 0) {
      for (const preset of eiot.presets) {
        if (`${preset.presetKey} ${preset.displayName} ${preset.description}`.toLocaleLowerCase().includes(trimmed)) {
          hits.push({
            id: preset.id,
            title: `${preset.presetKey} ${preset.versionLabel}`,
            category: t('capTabPresets'),
            panelId: 'eiot-capabilities' as MainPanelId,
          })
        }
      }
    } else {
      for (const preset of PRESET_CATALOG) {
        if (`${preset.key} ${preset.description}`.toLocaleLowerCase().includes(trimmed)) {
          hits.push({ id: preset.key, title: `${preset.key} ${preset.version}`, category: t('capTabPresets'), panelId: 'eiot-capabilities' as MainPanelId })
        }
      }
    }
    return hits.slice(0, 8)
  }, [eiot.agents, eiot.hierarchy, eiot.presets, query, t])

  return <div className={css.shell} data-compact={compact || undefined}>
    <header className={css.top}>
      <button type="button" className={css.toggle} aria-label={t(compact ? 'expandMenu' : 'collapseMenu')}
        aria-expanded={!compact} onClick={() => { setCompact(value => !value) }}>
        <span aria-hidden="true"><IconPanelLeftOutlineRegular size={20} /></span>
      </button>
      <div className={css.brandGroup}>
        <span className={css.brandMark} aria-hidden="true"><IconLayersOutlineRegular size={16} /></span>
        <span className={css.brand}>{t('eiotBrand')}</span>
        <span className={css.version}>{t('shellVersion')}</span>
      </div>
      <span className={css.plant}>{livePlantTitle}</span>
      <div className={css.searchWrap}>
        <label className={css.search}>
          <IconSearchOutlineRegular size={16} aria-hidden="true" />
          <input
            type="search"
            value={query}
            aria-label={t('globalSearchLabel')}
            placeholder={t('globalSearchPlaceholder')}
            onFocus={() => { setSearchOpen(true) }}
            onBlur={() => { setTimeout(() => { setSearchOpen(false) }, 140) }}
            onChange={(event) => { setQuery(event.target.value); setSearchOpen(true) }}
          />
        </label>
        {searchOpen && query.trim() !== '' && <div className={css.searchDropdown} role="listbox" aria-label={t('globalSearchLabel')}>
          {searchHits.length === 0
            ? <div className={css.searchEmpty}>{t('globalSearchEmpty')}</div>
            : searchHits.map(hit => <button
              key={hit.id}
              type="button"
              role="option"
              aria-selected={false}
              className={css.searchItem}
              onMouseDown={(event) => { event.preventDefault(); select(hit.panelId); setQuery(''); setSearchOpen(false) }}
            >
              <span className={css.searchTitle}>{hit.title}</span>
              <span className={css.searchCat}>{hit.category}</span>
            </button>)}
        </div>}
      </div>
      <div className={css.rightActions}>
        <button type="button" className={css.askButton} onClick={() => { select(null) }}>
          <IconEnhanceOutlineRegular size={15} aria-hidden="true" />
          <span>{t('askEiot')}</span>
        </button>
        <div className={css.account}><ThingsBoardAccount useAccount={useAccount} wide side="bottom" t={t} /></div>
      </div>
    </header>
    <nav className={css.navigation} aria-label={t('primaryNavigation')}>
      {destinations.map(({ id, labelKey, Icon }) => <button
        type="button" key={labelKey} className={css.destination} aria-label={t(labelKey)} title={t(labelKey)}
        aria-current={active === id ? 'page' : undefined}
        onClick={() => { select(id as MainPanelId | null) }}>
        <span className={css.icon} aria-hidden="true"><Icon size={20} /></span>
        <span className={css.label}>{t(labelKey)}</span>
      </button>)}
      <div className={css.railFooter}>
        <div className={css.settings}>{renderSlot('shell.settings', { wide: !compact })}</div>
        <div className={css.runtime} title={`${t('runtimeLabel')} · ${t('runtimeConnected')}`}>
          <span className={css.runtimeDot} aria-hidden="true" />
          <span className={css.label}>{t('runtimeLabel')}</span>
        </div>
      </div>
    </nav>
    <div className={css.body}>{children}</div>
  </div>
}
