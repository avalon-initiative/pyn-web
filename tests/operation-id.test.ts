import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { api, call, postOnUnload, staticText } from '../src/api/http'
import { ApiError } from '../src/api/client'
import { FRESH_CHECK_REQUIRED, freshPrompt, withFreshCheck } from '../src/state/fresh.state'
import { watchUserActions } from '../src/state/operation.state'
import { startRefresh } from '../src/state/refresh.state'
import { reply } from './helpers/http'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

let sent: (string | null)[] = []
const server = () =>
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    sent.push(new Headers(init.headers).get('X-Operation-Id'))
    return reply(200, {})
  })
const get = () => call(api.GET('/v1/repos'))
const click = () => document.body.click()

beforeAll(watchUserActions)
afterEach(() => {
  sent = []
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the operation id', () => {
  it('is one UUID for every API request of an action, and another for the next', async () => {
    server()
    click()
    await get()
    await postOnUnload('/v1/session', {})
    click()
    await get()
    expect(sent[0]).toMatch(UUID)
    expect(sent[1]).toBe(sent[0])
    expect(sent[2]).not.toBe(sent[0])
  })

  it('is not sent for a file served next to the app', async () => {
    server()
    await staticText('/config.json')
    expect(sent).toEqual([null])
  })

  it('stays with an action that asks for a second factor', async () => {
    server()
    click()
    let tries = 0
    const done = withFreshCheck(async () => {
      await get()
      if (!tries++) throw new ApiError(403, FRESH_CHECK_REQUIRED, 'check')
    })
    await vi.waitFor(() => expect(freshPrompt.value).not.toBeNull())
    click()
    freshPrompt.value!.settle(true)
    await done
    expect(sent[1]).toBe(sent[0])
  })

  it('is new for a refresh on a timer', async () => {
    vi.useFakeTimers()
    server()
    const refresher = startRefresh(get, { every: 1000 })
    await refresher.run()
    await vi.advanceTimersByTimeAsync(1000)
    refresher.stop()
    expect(sent[1]).not.toBe(sent[0])
  })

  it('stays with an action when a refresh ticks between its requests', async () => {
    vi.useFakeTimers()
    server()
    const refresher = startRefresh(get, { every: 1000 })
    await refresher.run()
    sent = []
    click()
    await get()
    await vi.advanceTimersByTimeAsync(1000)
    await get()
    refresher.stop()
    expect(sent).toHaveLength(3)
    expect(sent[1]).not.toBe(sent[0])
    expect(sent[2]).toBe(sent[0])
  })
})
