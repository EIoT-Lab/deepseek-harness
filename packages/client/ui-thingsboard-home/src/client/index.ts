import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { AgentCenter, type StartConversationTarget } from './AgentCenter.tsx'
import { CapabilityCenter } from './CapabilityCenter.tsx'
import { DigitalPlant } from './DigitalPlant.tsx'
import { createEiotDataSource } from './EiotDataSource.ts'
import { EiotShell } from './EiotShell.tsx'
import { OperationsCenter } from './OperationsCenter.tsx'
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
const AGENTS_ID = 'eiot-agents' as MainPanelId
const CAPABILITIES_ID = 'eiot-capabilities' as MainPanelId
const OPERATIONS_ID = 'eiot-operations' as MainPanelId

declare module '@deepseek-ai/dsh-client-ui-slots/client' { interface LocaleNamespaceMap { 'thingsboard.home': ThingsBoardHomeKey } }
export const inject = ['slots', 'locale', 'layout', 'uiWorkspace', 'workspaces']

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
  ctx.effect(() => () => { temperature.dispose() }, 'thingsboard-home: temperature source')
  const eiot = createEiotDataSource()
  ctx.effect(() => () => { eiot.dispose() }, 'thingsboard-home: eiot live source')

  const startDraft = (prompt: string) => {
    ctx.layout.selectPanel(null)
    ctx.uiWorkspace.startSession(undefined, { prompt, whenDraftExists: 'append' })
  }

  const startAgentConversation = (name: string, description: string, target?: StartConversationTarget) => {
    const prompt = t('agentDraft', { name, description })
    ctx.layout.selectPanel(null)
    if (target === undefined || target.scopeKind !== 'equipment') {
      ctx.uiWorkspace.startSession(undefined, { prompt, whenDraftExists: 'append' })
      return
    }
    const workspaceId = ctx.workspaces.list.getSnapshot().items[0]?.workspaceId
    if (workspaceId === undefined) {
      ctx.uiWorkspace.startSession(undefined, { agentPreset: 'eiot-equipment', prompt, whenDraftExists: 'append' })
      return
    }
    void (async () => {
      try {
        const sessionId = await ctx.uiWorkspace.connectWorkspace(workspaceId, { agentPreset: 'eiot-equipment' })
        await fetch('/api/thingsboard/eiot/sessions/bind', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            sessionId,
            scopeKind: target.scopeKind,
            tbEntityType: 'ASSET',
            tbEntityId: target.tbEntityId,
            code: target.code,
            label: target.label,
            ...(target.processName === undefined ? {} : { processName: target.processName }),
            ...(target.agentId === undefined ? {} : { agentId: target.agentId }),
            ...(target.presetVersionId === undefined ? {} : { presetVersionId: target.presetVersionId }),
            ...(target.createRun === true ? { createRun: true, triggerKind: 'manual', summary: description } : {}),
          }),
        })
        ctx.uiWorkspace.startSession(workspaceId, { agentPreset: 'eiot-equipment', prompt, whenDraftExists: 'replace' })
        if (target.createRun === true) void eiot.refresh(false)
      } catch (error) {
        console.warn('eiot-equipment session bind failed:', error)
        ctx.uiWorkspace.startSession(workspaceId, { agentPreset: 'eiot-equipment', prompt, whenDraftExists: 'append' })
      }
    })()
  }

  if ((globalThis as { __DSH_EIOT_SHELL__?: boolean }).__DSH_EIOT_SHELL__ === true) {
    ctx.effect(() => ctx.slots.inject('shell.chrome', () => ctx.slots.register({
      name: 'shell.chrome', id: 'eiot', locale: NS,
      children: { 'shell.settings': { kind: 'single', scope: 'root' } },
      inject: () => ({
        hooks: { account: account.observable, eiot: eiot.observable },
        select: (id: MainPanelId | null) => { ctx.layout.selectPanel(id) },
      }),
    }, EiotShell)), 'thingsboard-home: application chrome')

    ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
      name: 'main', key: AGENTS_ID, locale: NS,
      inject: () => ({
        hooks: { temperature: temperature.observable, eiot: eiot.observable },
        openPlant: () => { ctx.layout.selectPanel(PLANT_ID) },
        openCapabilities: () => { ctx.layout.selectPanel(CAPABILITIES_ID) },
        refreshEiot: () => eiot.refresh(true),
        updateAgent: eiot.updateAgent,
        deployAgent: eiot.deployAgent,
        createRun: eiot.createRun,
        loadEquipmentTelemetry: eiot.loadEquipmentTelemetry,
        loadDeviceTimeseries: eiot.loadDeviceTimeseries,
        startConversation: startAgentConversation,
      }),
    }, AgentCenter)), 'thingsboard-home: agent center')

    ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
      name: 'main', key: CAPABILITIES_ID, locale: NS,
      inject: () => ({
        hooks: { temperature: temperature.observable, eiot: eiot.observable },
        refreshTemperature: temperature.refresh,
        refreshEiot: (forceHierarchy?: boolean) => eiot.refresh(forceHierarchy),
        loadEquipmentTelemetry: eiot.loadEquipmentTelemetry,
        loadDeviceTimeseries: eiot.loadDeviceTimeseries,
        openOverview: () => { ctx.layout.selectPanel(PANEL_ID) },
        openAgents: () => { ctx.layout.selectPanel(AGENTS_ID) },
        startDraft,
      }),
    }, CapabilityCenter)), 'thingsboard-home: capability center')

    ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
      name: 'main', key: OPERATIONS_ID, locale: NS,
      inject: () => ({
        hooks: { eiot: eiot.observable },
        refreshEiot: () => eiot.refresh(false),
        createRun: eiot.createRun,
        openWorkspace: () => { ctx.layout.selectPanel(null) },
        openAgents: () => { ctx.layout.selectPanel(AGENTS_ID) },
        startDraft,
      }),
    }, OperationsCenter)), 'thingsboard-home: operations center')
  }

  ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main', key: PLANT_ID, locale: NS,
    inject: () => ({
      hooks: { temperature: temperature.observable },
      refresh: temperature.refresh,
      analyze: (data: string) => { startDraft(t('plantPrompt', { data })) },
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
