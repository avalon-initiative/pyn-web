import { PynLoading, PynSignIn } from '@avalon-initiative/pyn-common-ui'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { translate } from '../src/state/i18n.state'
import { SLOW_START_MS } from '../src/state/start.state'
import { jsonLater as json, stubFetch } from './helpers/http'
import { mountApp } from './helpers/app'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('start-up', () => {
  it('shows a loading page before any answer, then says the server is slow', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const calls: string[] = []
    stubFetch((url: string) => {
      calls.push(url.split('?')[0]!)
      return new Promise<Response>(() => {})
    })
    const { w } = await mountApp('/')
    expect(w.findComponent(PynLoading).exists()).toBe(true)
    expect(calls).toEqual(expect.arrayContaining(['/v1/setup', '/v1/session']))
    expect(w.text()).not.toContain(translate('app.start.slow'))
    await vi.advanceTimersByTimeAsync(SLOW_START_MS)
    expect(w.text()).toContain(translate('app.start.slow'))
  })

  it('does not show the signed-out page when the session check fails', async () => {
    stubFetch((url: string) => {
      if (url.startsWith('/v1/setup')) return json({ initialised: true })
      return json({ code: 'internal', message: 'x' }, 503)
    })
    const { w } = await mountApp('/login')
    await flushPromises()
    expect(w.text()).toContain(translate('app.start.unreachable'))
    expect(w.findComponent(PynSignIn).exists()).toBe(false)
  })
})
