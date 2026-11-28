/** Browser reader for the fixed R-01 telemetry route. */
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'

interface Point {
  readonly ts: number
  readonly value: number
}

interface TemperatureSeries {
  readonly startTs: number
  readonly endTs: number
  readonly points: readonly Point[]
}

type TemperatureSnapshot =
  | { readonly status: 'idle' | 'loading' | 'unconfigured' | 'signed-out' | 'forbidden' | 'error' }
  | { readonly status: 'ready'; readonly series: TemperatureSeries }

interface TemperatureSource {
  readonly observable: HostObservable<TemperatureSnapshot>
  readonly refresh: () => Promise<void>
  readonly dispose: () => void
}

/** Create a reader that publishes only the latest request and aborts it on disposal. */
export function createTemperatureSource(): TemperatureSource {
  let snapshot: TemperatureSnapshot = { status: 'idle' }
  let request: AbortController | undefined
  let disposed = false
  const listeners = new Set<() => void>()
  function publish(next: TemperatureSnapshot): void {
    snapshot = next
    listeners.forEach(listener => listener())
  }
  return {
    observable: {
      getSnapshot: () => snapshot,
      subscribe(listener) {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
    },
    async refresh() {
      if (disposed) return
      request?.abort()
      const controller = new AbortController()
      request = controller
      publish({ status: 'loading' })
      try {
        const response = await fetch('/api/thingsboard/eiot/r01/temperature', { signal: controller.signal })
        if (controller.signal.aborted) return
        if (!response.ok) {
          const status = response.status === 404 ? 'unconfigured'
            : response.status === 401 ? 'signed-out'
              : response.status === 403 ? 'forbidden' : 'error'
          publish({ status })
          return
        }
        const series: TemperatureSeries = await response.json()
        if (!controller.signal.aborted) publish({ status: 'ready', series })
      } catch (error) {
        if (!controller.signal.aborted) {
          console.warn('R-01 telemetry request failed', error)
          publish({ status: 'error' })
        }
      } finally {
        if (request === controller) request = undefined
      }
    },
    dispose() {
      disposed = true
      request?.abort()
      listeners.clear()
    },
  }
}
