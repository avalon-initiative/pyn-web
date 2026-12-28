import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { REFRESH_MS } from '../src/state/refresh.state'
import { summaryCache } from '../src/state/summary-cache.state'
import { onMain, repo as repoInfo, rootListing, summary } from './fixtures/landing-data'
import { jsonLater as json, stubFetch } from './helpers/http'
import { mountApp } from './helpers/app'

const repo = { ...repoInfo, owner: 'acme', name: 'game' }

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('requests while browsing a repository', () => {
  it('keeps the branch list and summary between folders and files, and still refreshes locks', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    const calls: string[] = []
    stubFetch((req: string | Request) => {
      const url = typeof req === 'string' ? req : req.url
      const [route] = url.split('?')
      calls.push(route!)
      if (route === '/v1/session')
        return json({ user: 'bob', csrf_token: 't', expires_at: '2030-01-01T00:00:00Z' })
      if (route === '/v1/setup') return json({ initialised: true })
      if (route === '/v1/me') return json({ user: 'bob', admin: false })
      if (route === '/v1/repos/acme/game') return json(repo)
      if (route === '/v1/repos/acme/game/me') return json({ permissions: ['read'] })
      if (route === '/v1/repos/acme/game/summary') return json(summary)
      if (route === '/v1/repos/acme/game/tree') return json({ ...rootListing, ref: onMain })
      if (route === '/v1/repos/acme/game/content') return Promise.resolve(new Response('# Game'))
      if (route === '/v1/repos/acme/game/branches')
        return json({ branches: [{ name: 'main', default: true }] })
      return json({ code: 'not_found', message: 'x' }, 404)
    })
    const { router } = await mountApp('/acme/game')
    await flushPromises()
    for (const to of ['tree/Content', 'blob/README.md', '', 'tree/Config']) {
      await router.push(`/acme/game/${to}`)
      await flushPromises()
    }
    const count = (route: string) =>
      calls.filter((c) => c === `/v1/repos/acme/game/${route}`).length
    expect(count('branches')).toBe(1)
    expect(count('summary')).toBe(1)

    await vi.advanceTimersByTimeAsync(REFRESH_MS)
    await flushPromises()
    expect(count('summary')).toBe(2)
  })

  it('does not keep a read that finishes after the cache was cleared', async () => {
    const answers: ((v: string) => void)[] = []
    const cache = summaryCache(() => new Promise<string>((done) => answers.push(done)))
    const old = cache.get()
    cache.clear()
    answers[0]!('other repository')
    await old
    void cache.get()
    expect(answers).toHaveLength(2)
  })
})
