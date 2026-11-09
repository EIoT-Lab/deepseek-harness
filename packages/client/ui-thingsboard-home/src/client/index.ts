import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { ThingsBoardHome } from './ThingsBoardHome.tsx'
import { ThingsBoardHomeIcon } from './ThingsBoardHomeIcon.tsx'
import { ThingsBoardAccount } from './ThingsBoardAccount.tsx'
import { createAccountSource } from './AccountSource.ts'
import { createOverviewSource } from './OverviewSource.ts'
import { createUsageSource } from './UsageSource.ts'
import { en, NS, zh, type ThingsBoardHomeKey } from './locales.ts'

const PANEL_ID = 'data-overview' as MainPanelId
declare module '@deepseek-ai/dsh-client-ui-slots' { interface LocaleNamespaceMap { 'thingsboard.home': ThingsBoardHomeKey } }
export const inject = ['slots', 'locale']
export function apply(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'thingsboard-home: dictionaries')
  const source = createUsageSource()
  const account = createAccountSource()
  const overview = createOverviewSource()
  ctx.effect(() => () => { void source.dispose() }, 'thingsboard-home: usage source')
  ctx.effect(() => () => { account.dispose() }, 'thingsboard-home: account source')
  ctx.effect(() => () => { void overview.dispose() }, 'thingsboard-home: overview source')
  const t = ctx.locale.bind(NS)
  ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main', key: PANEL_ID, locale: NS,
    inject: () => ({
      hooks: { usage: source.observable, overview: overview.observable },
      retry: () => Promise.all([source.refresh(), overview.refresh()]).then(() => undefined),
    }),
  }, ThingsBoardHome)), 'thingsboard-home: main panel')
  ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: 5, locale: NS, label: () => t('panel') }, ThingsBoardHomeIcon)), 'thingsboard-home: sidebar entry')
  ctx.effect(() => ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
    name: 'sidebar.footer.action', id: 'thingsboard-account', order: 10, locale: NS,
    inject: () => ({ hooks: { account: account.observable } }),
  }, ThingsBoardAccount)), 'thingsboard-home: account footer')
}
