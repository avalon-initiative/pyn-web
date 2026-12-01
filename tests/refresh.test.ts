import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FOCUS_GAP_MS, startRefresh } from '../src/state/refresh.state'
import type { Refresher } from '../src/state/refresh.state'

let visibility: DocumentVisibilityState = 'visible'
const started: Refresher[] = []

function setVisibility(v: DocumentVisibilityState) {
  visibility = v
  document.dispatchEvent(new Event('visibilitychange'))
}

const start = (...args: Parameters<typeof startRefresh>) => {
  const r = startRefresh(...args)
  started.push(r)
  return r
}

beforeEach(() => {
  vi.useFakeTimers()
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => visibility,
  })
})
afterEach(() => {
  started.splice(0).forEach((r) => r.stop())
  delete (document as { visibilityState?: unknown }).visibilityState
  vi.useRealTimers()
})

describe('startRefresh', () => {
  it('ticks on the timer and restarts it after a manual run', async () => {
    const run = vi.fn(async () => {})
    const r = start(run, { every: 1000 })
    await vi.advanceTimersByTimeAsync(1000)
    expect(run).toHaveBeenCalledTimes(0)
    await r.run()
    await vi.advanceTimersByTimeAsync(999)
    expect(run).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(run).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(3000)
    expect(run).toHaveBeenCalledTimes(5)
  })

  it('pauses while hidden and refreshes once on return when a tick is due', async () => {
    const run = vi.fn(async () => {})
    const r = start(run, { every: 1000 })
    await r.run()
    setVisibility('hidden')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(run).toHaveBeenCalledTimes(1)
    setVisibility('visible')
    await vi.advanceTimersByTimeAsync(0)
    expect(run).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1000)
    expect(run).toHaveBeenCalledTimes(3)
  })

  it('waits out the rest of the period on a quick return', async () => {
    const run = vi.fn(async () => {})
    const r = start(run, { every: 1000 })
    await r.run()
    await vi.advanceTimersByTimeAsync(300)
    setVisibility('hidden')
    setVisibility('visible')
    await vi.advanceTimersByTimeAsync(0)
    expect(run).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(700)
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('skips a tick that fires while hidden', async () => {
    const run = vi.fn(async () => {})
    const r = start(run, { every: 1000 })
    await r.run()
    visibility = 'hidden'
    await vi.advanceTimersByTimeAsync(5000)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('throttles focus refreshes to the gap', async () => {
    const run = vi.fn(async () => {})
    const r = start(run, { focus: true })
    await r.run()
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(FOCUS_GAP_MS - 1)
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(0)
    expect(run).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(0)
    expect(run).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(10 * FOCUS_GAP_MS)
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('ignores focus unless asked', async () => {
    const run = vi.fn(async () => {})
    const r = start(run, { every: 1000 })
    await r.run()
    vi.setSystemTime(Date.now() + FOCUS_GAP_MS)
    window.dispatchEvent(new Event('focus'))
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('doubles the wait after each failure up to the cap and resets on success', async () => {
    let ok = false
    const at: number[] = []
    const t0 = Date.now()
    const run = vi.fn(async () => {
      at.push(Date.now() - t0)
      if (!ok) throw new Error('down')
    })
    const r = start(run, { every: 1000, cap: 8000 })
    await r.run()
    await vi.advanceTimersByTimeAsync(2000 + 4000 + 8000 + 8000)
    expect(at).toEqual([0, 2000, 6000, 14_000, 22_000])
    ok = true
    await vi.advanceTimersByTimeAsync(8000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(at.slice(5)).toEqual([30_000, 31_000])
  })

  it('treats a false result as a failure', async () => {
    const run = vi.fn(async () => false)
    const r = start(run, { every: 1000 })
    await r.run()
    await vi.advanceTimersByTimeAsync(1999)
    expect(run).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('keeps focus refreshes out while backing off', async () => {
    const run = vi.fn(async () => false)
    const r = start(run, { focus: true })
    await r.run()
    vi.setSystemTime(Date.now() + FOCUS_GAP_MS)
    window.dispatchEvent(new Event('focus'))
    expect(run).toHaveBeenCalledTimes(1)
    vi.setSystemTime(Date.now() + FOCUS_GAP_MS)
    window.dispatchEvent(new Event('focus'))
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('stops the timer and the listeners', async () => {
    const run = vi.fn(async () => {})
    const r = start(run, { every: 1000, focus: true })
    await r.run()
    r.stop()
    await vi.advanceTimersByTimeAsync(FOCUS_GAP_MS)
    window.dispatchEvent(new Event('focus'))
    setVisibility('hidden')
    setVisibility('visible')
    await vi.advanceTimersByTimeAsync(0)
    expect(run).toHaveBeenCalledTimes(1)
  })
})
