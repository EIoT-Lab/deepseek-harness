/** Application navigation around the native DSH frame. */
import { useState, type ReactNode } from 'react'
import {
  IconAgentPresetOutlineRegular, IconClockOutlineRegular, IconDataOutlineRegular,
  IconGaugeOutlineRegular, IconNewChatOutlineRegular, IconPanelLeftOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { InjectFace, PropsLocale, PropsRenderSlots, PropsRuntime, SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { AccountSnapshot } from './AccountSource.ts'
import { ThingsBoardAccount } from './ThingsBoardAccount.tsx'
import css from './EiotShell.module.css'

const destinations = [
  { id: 'eiot-digital-plant', label: 'plant', Icon: IconGaugeOutlineRegular },
  { id: 'eiot-agents', label: 'agents', Icon: IconAgentPresetOutlineRegular },
  { id: null, label: 'workspace', Icon: IconNewChatOutlineRegular },
  { id: 'data-overview', label: 'capabilities', Icon: IconDataOutlineRegular },
  { id: 'schedules', label: 'operations', Icon: IconClockOutlineRegular },
] as const

type Props = Pick<PropsRuntime<'shell.chrome'>, 'usePanelInfo'> & PropsRenderSlots<'shell.settings'> & PropsLocale<'thingsboard.home'> & InjectFace<{
  readonly useAccount: SnapshotSelectorHook<AccountSnapshot>
  readonly select: (id: MainPanelId | null) => void
}> & { readonly children: ReactNode }

/** Keep plant navigation and account access available across native Session navigation. */
export function EiotShell({ children, usePanelInfo, useAccount, renderSlot, select, t }: Props) {
  const active = usePanelInfo(info => info.activePanelId)
  const [compact, setCompact] = useState(false)
  return <div className={css.shell} data-compact={compact || undefined}>
    <header className={css.top}>
      <button type="button" className={css.toggle} aria-label={t(compact ? 'expandMenu' : 'collapseMenu')}
        aria-expanded={!compact} onClick={() => { setCompact(value => !value) }}>
        <span aria-hidden="true"><IconPanelLeftOutlineRegular size={22} /></span>
      </button>
      <span className={css.brand}>{t('eiotBrand')}</span>
      <span className={css.plant}>{t('pilotPlant')}</span>
      <div className={css.account}><ThingsBoardAccount useAccount={useAccount} wide side="bottom" t={t} /></div>
    </header>
    <nav className={css.navigation} aria-label={t('primaryNavigation')}>
      {destinations.map(({ id, label, Icon }) => <button
        type="button" key={label} className={css.destination} aria-label={t(label)} title={t(label)}
        aria-current={active === id ? 'page' : undefined}
        onClick={() => { select(id as MainPanelId | null) }}>
        <span className={css.icon} aria-hidden="true"><Icon size={22} /></span>
        <span className={css.label}>{t(label)}</span>
      </button>)}
      <div className={css.settings}>{renderSlot('shell.settings', { wide: !compact })}</div>
    </nav>
    <div className={css.body}>{children}</div>
  </div>
}
