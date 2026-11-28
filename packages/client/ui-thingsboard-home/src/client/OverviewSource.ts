import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'

export interface DashboardSummary {
  readonly id: string
  readonly title: string
  readonly createdTime: number | null
}

export type UsageValue = Readonly<Record<string, number>>

export type OverviewSnapshot =
  | { readonly status: 'loading' }
  | {
    readonly status: 'ready'
    readonly usage?: UsageValue
    readonly usageError?: true
    readonly dashboards?: readonly DashboardSummary[]
    readonly dashboardTotal?: number
    readonly dashboardsError?: true
    readonly updatedAt: number
    readonly staleError?: true
  }
  | { readonly status: 'error' }

interface OverviewResponse {
  readonly usage: { readonly status: 'error' } | { readonly status: 'ready'; readonly value: UsageValue }
  readonly dashboards: { readonly status: 'error' } | {
    readonly status: 'ready'
    readonly total: number
    readonly value: readonly DashboardSummary[]
  }
}

export interface OverviewSource {
  readonly observable: HostObservable<OverviewSnapshot>
  refresh(): Promise<void>
  dispose(): Promise<void>
}

/** Create the dashboard overview reader and its visibility-aware refresh timer. */
export function createOverviewSource(): OverviewSource {
  let snapshot: OverviewSnapshot = { status: 'loading' }
  let controller: AbortController | undefined
  let pending: Promise<void> | undefined
  let disposed = false
  const listeners = new Set<() => void>()
  const publish = (next: OverviewSnapshot): void => {
    snapshot = next
    listeners.forEach((listener) => { listener() })
  }
  const refresh = (): Promise<void> => {
    if (disposed) return Promise.resolve()
    controller?.abort()
    controller = new AbortController()
    const signal = controller.signal
    const previous = snapshot.status === 'ready' ? snapshot : undefined
    if (previous === undefined) publish({ status: 'loading' })
    pending = fetch('/api/thingsboard/dashboard/overview', { signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`overview ${String(response.status)}`)
        const body = await response.json() as OverviewResponse
        publish({
          status: 'ready',
          ...(body.usage.status === 'ready' ? { usage: body.usage.value } : { usageError: true }),
          ...(body.dashboards.status === 'ready'
            ? { dashboards: body.dashboards.value, dashboardTotal: body.dashboards.total }
            : { dashboardsError: true }),
          updatedAt: Date.now(),
        })
      })
      .catch(() => {
        if (signal.aborted) return
        publish(previous === undefined ? { status: 'error' } : { ...previous, staleError: true })
      })
      .finally(() => { if (controller?.signal === signal) controller = undefined })
    return pending
  }
  const timer = window.setInterval(() => {
    if (document.visibilityState === 'visible') void refresh()
  }, 60_000)
  void refresh()
  return {
    observable: {
      getSnapshot: () => snapshot,
      subscribe: (listener) => {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
    },
    refresh,
    async dispose() {
      disposed = true
      window.clearInterval(timer)
      controller?.abort()
      await pending?.catch(() => undefined)
    },
  }
}
