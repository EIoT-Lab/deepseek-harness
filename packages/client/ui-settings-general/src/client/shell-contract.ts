/**
 * Settings shell factory inputs and its view state.
 */
import type { ConnectionState } from '@deepseek-ai/dsh-client-connection/client'
import type {
  FactoryComponentPropsOf, HostObservable,
} from '@deepseek-ai/dsh-client-ui-slots'
// Type-only: pulls ui-sidebar's SlotMap merge (the 'sidebar.settings' entry)
// into every program that sees this contract.
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
// Type-only: pulls the settings slot declarations the shell renders into.
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { createSettingsShellStore } from './shell-store.ts'
import type { ShortcutCatalogEntry } from '@deepseek-ai/dsh-client-shortcuts/client'
import type { DesktopUpdateView } from '../types.ts'

/** One nav row projected from a settings.section registration's options. */
export interface SettingsSectionRow {
  id: string
  order: number
  label: string
}

/** One ordered onboarding step projected from a slot registration. */
export interface SettingsOnboardingStep {
  id: string
  order: number
}

/**
 * Registrant-private injected share of the settings shell (assembled in
 * apply): connection state and ledger projections arrive as hook-compartment
 * sources, while the reconnect command remains a plain callback.
 */
export type SettingsRootInjected = {
  /** Request the current shell-owned update action. */
  openDesktopUpdate: () => void
  /** Request a fresh logical generation and physical WebSocket immediately. */
  reconnect: () => void
  hooks: {
    /** Effective command presentation, shared with the reference. */
    shortcuts: HostObservable<readonly ShortcutCatalogEntry[]>
    /** Shared Electron status for both sidebar locations. */
    desktopUpdate: HostObservable<DesktopUpdateView>
    /** Connection-owned state for the current Host connection. */
    connectionState: HostObservable<ConnectionState | undefined>
    /** settings.section ledger projected into ordered nav rows. */
    sections: HostObservable<readonly SettingsSectionRow[]>
    /** settings.onboarding ledger projected into coordinator order. */
    onboardingSteps: HostObservable<readonly SettingsOnboardingStep[]>
  }
}

/**
 * Full component props of the settings shell root: the sidebar owner share
 * (wide/rail state) plus the declared render shares and the injected face
 * (hooks compartment bound to useSections). The declared store shares modal
 * visibility and section selection with application commands.
 */
export type SettingsRootComponentProps = Omit<FactoryComponentPropsOf<'settings.root'>, 'useFactorySlot' | 'renderFactorySlot'>

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotFactoryMap {
    /** Shared settings shell presented in the active navigation. */
    'settings.root': {
      scope: 'root'
      props: { wide: boolean }
      locale: 'settings'
      inject: SettingsRootInjected
      store: ReturnType<typeof createSettingsShellStore>
      children: {
        'settings.launcher': { kind: 'single'; scope: 'root' }
        'settings.trigger': { kind: 'single'; scope: 'root' }
        'settings.header': { kind: 'single'; scope: 'root' }
        'settings.action': { kind: 'list'; scope: 'root' }
        'settings.close': { kind: 'single'; scope: 'root' }
        'settings.section': { kind: 'list'; scope: 'root' }
        'settings.section.icon': { kind: 'list'; scope: 'root'; inline: true }
        'settings.onboarding': { kind: 'list'; scope: 'root' }
      }
    }
  }
}
