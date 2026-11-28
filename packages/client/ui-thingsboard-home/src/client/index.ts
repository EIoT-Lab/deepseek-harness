import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { DigitalPlant } from './DigitalPlant.tsx'
import { AgentCenter } from './AgentCenter.tsx'
import { EiotShell } from './EiotShell.tsx'
import { createTemperatureSource } from './TemperatureSource.ts'
import { ThingsBoardHome } from './ThingsBoardHome.tsx'
import { ThingsBoardHomeIcon } from './ThingsBoardHomeIcon.tsx'
import { ThingsBoardAccount } from './ThingsBoardAccount.tsx'
import { createAccountSource } from './AccountSource.ts'
import { createOverviewSource } from './OverviewSource.ts'
import { createUsageSource } from './UsageSource.ts'
import { en, NS, zh, type ThingsBoardHomeKey } from './locales.ts'

const PANEL_ID = 'data-overview' as MainPanelId
const PLANT_ID = 'eiot-digital-plant' as MainPanelId
declare module '@deepseek-ai/dsh-client-ui-slots/client' { interface LocaleNamespaceMap { 'thingsboard.home': ThingsBoardHomeKey } }
export const inject = ['slots', 'locale', 'layout', 'uiWorkspace']
export function apply(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'thingsboard-home: dictionaries')
  const source = createUsageSource()
  const account = createAccountSource()
  const overview = createOverviewSource()
  ctx.effect(() => () => { void source.dispose() }, 'thingsboard-home: usage source')
  ctx.effect(() => () => { account.dispose() }, 'thingsboard-home: account source')
  ctx.effect(() => () => { void overview.dispose() }, 'thingsboard-home: overview source')
  const t = ctx.locale.bind(NS)
  const temperature = createTemperatureSource()
  ctx.effect(() => () => temperature.dispose(), 'thingsboard-home: temperature source')
  if ((globalThis as { __DSH_EIOT_SHELL__?: boolean }).__DSH_EIOT_SHELL__ === true) {
    ctx.effect(() => ctx.slots.inject('shell.chrome', () => ctx.slots.register({
      name: 'shell.chrome', id: 'eiot', locale: NS,
      children: { 'shell.settings': { kind: 'single', scope: 'root' } },
      inject: () => ({
        hooks: { account: account.observable },
        select: (id: MainPanelId | null) => ctx.layout.selectPanel(id),
      }),
    }, EiotShell)), 'thingsboard-home: application chrome')
    ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
      name: 'main', key: 'eiot-agents' as MainPanelId, locale: NS,
      inject: () => ({
        hooks: { temperature: temperature.observable },
        openPlant: () => ctx.layout.selectPanel(PLANT_ID),
        startConversation: (name: string, description: string) => ctx.uiWorkspace.startSession(undefined, {
          prompt: t('agentDraft', { name, description }), whenDraftExists: 'append',
        }),
      }),
    }, AgentCenter)), 'thingsboard-home: agent center')
  }
  ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main', key: PLANT_ID, locale: NS,
    inject: () => ({
      hooks: { temperature: temperature.observable },
      refresh: temperature.refresh,
      analyze: (data: string) => ctx.uiWorkspace.startSession(undefined, {
        prompt: t('plantPrompt', { data }), whenDraftExists: 'append',
      }),
    }),
  }, DigitalPlant)), 'thingsboard-home: digital plant panel')
  ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist', id: PLANT_ID, order: 6, locale: NS, label: () => t('plant'),
  }, ThingsBoardHomeIcon)), 'thingsboard-home: digital plant sidebar entry')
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
