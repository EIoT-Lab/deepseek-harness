import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'

export interface ThingsBoardUser {
  readonly id: string
  readonly authority: 'SYS_ADMIN' | 'TENANT_ADMIN' | 'CUSTOMER_USER'
  readonly email: string
  readonly displayName: string
  readonly tenantId?: string
  readonly customerId?: string
}

export type AccountSnapshot =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly user: ThingsBoardUser }
  | { readonly status: 'error' }

export interface AccountSource {
  readonly observable: HostObservable<AccountSnapshot>
  refresh(): Promise<void>
  dispose(): void
}

/** Create the browser projection of the authenticated ThingsBoard identity. */
export function createAccountSource(): AccountSource {
  let snapshot: AccountSnapshot = { status: 'loading' }
  let disposed = false
  let controller: AbortController | undefined
  const listeners = new Set<() => void>()
  const publish = (next: AccountSnapshot): void => {
    if (disposed) return
    snapshot = next
    listeners.forEach((listener) => { listener() })
  }
  const refresh = async (): Promise<void> => {
    controller?.abort()
    controller = new AbortController()
    const signal = controller.signal
    try {
      const response = await fetch('/api/thingsboard/session', { signal })
      if (!response.ok) throw new Error(`ThingsBoard session returned ${String(response.status)}`)
      const body = await response.json() as { user: ThingsBoardUser }
      publish({ status: 'ready', user: body.user })
    } catch (_error) {
      if (!signal.aborted) publish({ status: 'error' })
    } finally {
      if (controller.signal === signal) controller = undefined
    }
  }
  void refresh()
  return {
    observable: {
      getSnapshot: () => snapshot,
      subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    },
    refresh,
    dispose() { disposed = true; controller?.abort(); listeners.clear() },
  }
}
