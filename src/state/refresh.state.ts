import { getCurrentInstance, onUnmounted } from 'vue'
import { outsideOperation } from './operation.state'

export const REFRESH_MS = 15_000
export const FOCUS_GAP_MS = 30_000
export const BACKOFF_CAP_MS = 300_000

export type RefreshOptions = {
  /** Timer period; without one the refresh runs only on focus and on a return to the tab. */
  every?: number
  /** Also refresh on window focus, at most once per `focusGap`. */
  focus?: boolean
  focusGap?: number
  /** Longest wait after repeated failures. */
  cap?: number
}

export type Refresher = {
  /** Refreshes now, whatever the timer says, and restarts the timer from here. */
  run: () => Promise<void>
  stop: () => void
}

const hidden = () => document.visibilityState === 'hidden'

/** Polling paused while the tab is hidden (a return refreshes once if a tick is due); a failure,
 *  thrown or `false`, doubles the wait up to `cap` and a success resets it. */
export function startRefresh(
  refresh: () => Promise<unknown>,
  { every, focus = false, focusGap = FOCUS_GAP_MS, cap = BACKOFF_CAP_MS }: RefreshOptions = {},
): Refresher {
  let timer: ReturnType<typeof setTimeout> | undefined
  let last = -Infinity
  let failures = 0
  let running = 0
  let stopped = false

  const backoff = () => (failures ? Math.min((every ?? focusGap) * 2 ** failures, cap) : 0)

  function cancel() {
    clearTimeout(timer)
    timer = undefined
  }

  function schedule(ms: number) {
    cancel()
    if (!stopped && every !== undefined && !hidden()) timer = setTimeout(tick, ms)
  }

  async function run() {
    running++
    let ok = false
    try {
      ok = (await refresh()) !== false
    } catch {
      ok = false
    } finally {
      running--
      last = Date.now()
      failures = ok ? 0 : failures + 1
      schedule(Math.max(every ?? 0, backoff()))
    }
  }

  // A refresh nobody asked for is not part of the last user action.
  function unprompted() {
    void outsideOperation(run)
  }

  function tick() {
    timer = undefined
    if (!hidden() && !running) unprompted()
  }

  function wake(gap: number) {
    if (stopped || running || hidden()) return
    const left = last + Math.max(gap, backoff()) - Date.now()
    if (left <= 0) unprompted()
    else if (!timer) schedule(left)
  }

  const onVisibility = () => (hidden() ? cancel() : wake(every ?? focusGap))
  const onFocus = () => wake(focusGap)
  document.addEventListener('visibilitychange', onVisibility)
  if (focus) window.addEventListener('focus', onFocus)

  return {
    run,
    stop() {
      stopped = true
      cancel()
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', onFocus)
    },
  }
}

/** `startRefresh` stopped when the calling component unmounts. */
export function useRefresh(refresh: () => Promise<unknown>, options?: RefreshOptions): Refresher {
  const r = startRefresh(refresh, options)
  if (getCurrentInstance()) onUnmounted(r.stop)
  return r
}
