import { PynRepoLanding } from '@avalon-initiative/pyn-common-ui'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { REFRESH_MS } from '../src/state/refresh.state'
import { onMain, repo as repoInfo, rootListing, summary } from './fixtures/landing-data'
import { jsonLater as json, stubFetch } from './helpers/http'
import { mountApp } from './helpers/app'

const repo = { ...repoInfo, owner: 'acme', name: 'game' }
const commit = {
  id: 'a1',
  parents: [],
  author: { name: 'bob', email: 'bob@acme.example', offset_minutes: 0 },
  created_at: new Date().toISOString(),
  message: 'a1',
  revisions: [],
}

interface Options {
  calls?: string[]
  updated?: () => string
  commits?: () => Response | Promise<Response>
}

async function open(o: Options = {}, path = '/acme/game') {
  stubFetch((url: string) => {
    const [route, query] = url.split('?')
    o.calls?.push(url)
    if (route === '/v1/session')
      return json({ user: 'bob', csrf_token: 't', expires_at: '2030-01-01T00:00:00Z' })
    if (route === '/v1/setup') return json({ initialised: true })
    if (route === '/v1/me') return json({ user: 'bob', admin: false })
    if (route === '/v1/server') return json({ version: '0', revision: 'x' })
    if (route === '/v1/repos/acme/game') return json(repo)
    if (route === '/v1/repos/acme/game/me') return json({ permissions: ['read'] })
    if (route === '/v1/repos/acme/game/summary') {
      const on = new URLSearchParams(query).get('branch')
      return json({ ...summary, updated_at: on ? '2020-01-01T00:00:00Z' : o.updated?.() })
    }
    if (route === '/v1/repos/acme/game/tree') return json({ ...rootListing, ref: onMain })
    if (route === '/v1/repos/acme/game/commits')
      return o.commits?.() ?? json({ commits: [commit], next_before: null })
    if (route!.startsWith('/v1/owners/')) return json({ frozen: false })
    return json({ code: 'not_found', message: 'x' }, 404)
  })
  const { w, router } = await mountApp(path)
  await flushPromises()
  return { w, router, landing: () => w.findComponent(PynRepoLanding) }
}

const reads = (calls: string[]) => calls.filter((c) => c.startsWith('/v1/repos/acme/game/commits'))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('Contributors on the Code page', () => {
  it('reads one page of the default branch', async () => {
    const calls: string[] = []
    const { landing } = await open(
      { calls, commits: () => json({ commits: [commit], next_before: 'a1' }) },
      '/acme/game?branch=feature',
    )
    expect(landing().props('commits')).toHaveLength(1)
    expect(landing().props('commitsTruncated')).toBe(true)
    expect(reads(calls)).toHaveLength(1)
    const query = new URLSearchParams(reads(calls)[0]!.split('?')[1])
    expect(query.get('limit')).toBe('200')
    expect(query.get('branch')).toBeNull()
    expect(query.get('before')).toBeNull()
    const weeks = (Date.now() - Date.parse(query.get('since')!)) / (7 * 24 * 3_600_000)
    expect(weeks).toBeCloseTo(12, 1)
  })

  it('does not read again for a folder, a branch or a return to the page', async () => {
    const calls: string[] = []
    const { router, landing } = await open({ calls })
    for (const to of [
      '/acme/game/tree/Content',
      '/acme/game?branch=feature',
      '/acme/game/insights',
      '/acme/game',
    ]) {
      await router.push(to)
      await flushPromises()
    }
    // Insights reads its own window.
    expect(reads(calls)).toHaveLength(2)
    expect(landing().props('commits')).toHaveLength(1)
  })

  it('reads again only once the default branch has moved', async () => {
    vi.useFakeTimers()
    const calls: string[] = []
    let updated = summary.updated_at
    await open({ calls, updated: () => updated! })
    await vi.advanceTimersByTimeAsync(REFRESH_MS)
    expect(reads(calls)).toHaveLength(1)
    updated = '2030-01-01T00:00:00Z'
    await vi.advanceTimersByTimeAsync(REFRESH_MS)
    expect(reads(calls)).toHaveLength(2)
  })

  it('shows loading, then a failure, and tries again on the next visit', async () => {
    const calls: string[] = []
    let fail = () => {}
    const { router, landing } = await open({
      calls,
      commits: () =>
        new Promise<Response>((done) => {
          fail = () => done(new Response('{"code":"boom","message":"broke"}', { status: 500 }))
        }),
    })
    expect(landing().props('commits')).toBeNull()
    fail()
    await flushPromises()
    expect(landing().props('commitsError')).toBeTruthy()
    await router.push('/acme/game/insights')
    await router.push('/acme/game')
    await flushPromises()
    expect(reads(calls)).toHaveLength(3)
  })
})
