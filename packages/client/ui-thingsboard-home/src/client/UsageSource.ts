import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'

export const METRICS = ['activeDevicesCountHourly', 'transportMsgCountHourly', 'storageDataPointsCountHourly'] as const
export type Metric = typeof METRICS[number]
export interface Point { readonly ts: number; readonly value: number }
export type UsageSnapshot =
  | { readonly status: 'loading'; readonly series: Partial<Record<Metric, readonly Point[]>> }
  | { readonly status: 'ready'; readonly series: Record<Metric, readonly Point[]>; readonly updatedAt: number; readonly staleError?: true }
  | { readonly status: 'error'; readonly series: Partial<Record<Metric, readonly Point[]>> }
export interface UsageSource {
  readonly observable: HostObservable<UsageSnapshot>
  refresh(): Promise<void>
  dispose(): Promise<void>
}

export function createUsageSource(): UsageSource {
  let snapshot: UsageSnapshot = { status: 'loading', series: {} }
  const listeners = new Set<() => void>()
  let controller: AbortController | undefined
  let pending: Promise<void> | undefined
  let disposed = false
  const publish = (next: UsageSnapshot): void => {
    snapshot = next
    listeners.forEach((listener) => { listener() })
  }
  const refresh = (): Promise<void> => {
    if (disposed) return Promise.resolve()
    controller?.abort()
    controller = new AbortController()
    const previous = snapshot.status === 'ready' ? snapshot : undefined
    if (previous === undefined) publish({ status: 'loading', series: snapshot.series })
    const signal = controller.signal
    pending = Promise.all(METRICS.map(async (metric) => {
      const response = await fetch(`/api/thingsboard/dashboard/usage?metric=${encodeURIComponent(metric)}`, { signal })
      if (!response.ok) throw new Error(`usage ${String(response.status)}`)
      const body = await response.json() as { points?: [number, number][] }
      return [metric, (body.points ?? []).map(([ts, value]) => ({ ts, value }))] as const
    })).then((entries) => { publish({
      status: 'ready',
      series: Object.fromEntries(entries) as unknown as Record<Metric, readonly Point[]>,
      updatedAt: Date.now(),
    }) })
      .catch(() => { if (signal.aborted) return; publish(previous === undefined ? { status: 'error', series: snapshot.series } : { ...previous, staleError: true }) })
      .finally(() => { if (controller?.signal === signal) controller = undefined })
    return pending
  }
  const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh() }, 60_000)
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
    async dispose() { disposed = true; window.clearInterval(timer); controller?.abort(); await pending?.catch(() => undefined) },
  }
}
