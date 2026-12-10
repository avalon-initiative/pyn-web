import { PynRepoInsights, PynRepoShell } from '@avalon-initiative/pyn-common-ui'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeRouter } from '../src/router'
import { createMemoryHistory } from 'vue-router'
import { COMMIT_PAGES, readCommitWindow } from '../src/state/insights.state'
import { REFRESH_MS } from '../src/state/refresh.state'
import type { ServerCommit } from '../src/types/repo.types'
import { repo as repoInfo, summary } from './fixtures/landing-data'
import { jsonLater as json, stubFetch } from './helpers/http'
import { mountApp } from './helpers/app'

const repo = { ...repoInfo, owner: 'acme', name: 'game', star_count: 4, watcher_count: 2 }
const commit = (id: string) =>
  ({
    id,
    parents: [],
    author: { name: 'bob', email: 'bob@acme.example', offset_minutes: 0 },
    created_at: new Date().toISOString(),
    message: id,
    revisions: [],
  }) as unknown as ServerCommit
const usage = { stored_bytes: 10, lfs_bytes: 5, revisions: 2, files: 1, storage_cap: null }

interface Options {
  calls?: string[]
  permissions?: string[]
  summary?: () => unknown
  usage?: () => Response | Promise<Response>
  commits?: (query: URLSearchParams) => Response | Promise<Response>
}

function stubServer(o: Options) {
  stubFetch((url: string) => {
    const [path, query] = url.split('?')
    o.calls?.push(url)
    if (path === '/v1/session')
      return json({ user: 'bob', csrf_token: 't', expires_at: '2030-01-01T00:00:00Z' })
    if (path === '/v1/setup') return json({ initialised: true })
    if (path === '/v1/me') return json({ user: 'bob', admin: false })
    if (path === '/v1/server') return json({ version: '0', revision: 'x' })
    if (path === '/v1/repos/acme/game') return json(repo)
    if (path === '/v1/repos/acme/game/me') return json({ permissions: o.permissions ?? ['read'] })
    if (path === '/v1/repos/acme/game/summary') return json(o.summary?.() ?? summary)
    if (path === '/v1/repos/acme/game/usage') return o.usage?.() ?? json(usage)
    if (path === '/v1/repos/acme/game/commits')
      return (
        o.commits?.(new URLSearchParams(query)) ??
        json({ commits: [commit('a1')], next_before: null })
      )
    if (path.startsWith('/v1/owners/')) return json({ frozen: false })
    return json({ code: 'not_found', message: 'x' }, 404)
  })
}

async function open(o: Options = {}, path = '/acme/game/insights') {
  stubServer(o)
  const { w, router } = await mountApp(path)
  await flushPromises()
  return { w, router, view: () => w.findComponent(PynRepoInsights) }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('Insights tab', () => {
  it('is a public route', () => {
    const route = makeRouter(createMemoryHistory()).resolve('/acme/game/insights')
    expect(route.name).toBe('insights')
    expect(route.meta.public).toBe(true)
  })

  it('sits after Policy in the repository tabs', async () => {
    const { w } = await open()
    const shell = w.findComponent(PynRepoShell)
    const labels = shell.props('tabs')!.map((t: { label: string }) => t.label)
    expect(labels.slice(-2)).toEqual(['Policy', 'Insights'])
    expect(shell.props('current')).toBe('insights')
  })

  it('wires the repository, summary, commits, storage and About', async () => {
    const calls: string[] = []
    const { w, view } = await open({ calls }, '/acme/game/insights?branch=feature')
    expect(view().props('repo')).toMatchObject({ owner: 'acme', name: 'game' })
    expect(view().props('summary')).toEqual(summary)
    expect(view().props('commits')).toHaveLength(1)
    expect(view().props('commitsTruncated')).toBe(false)
    expect(view().props('usage')).toEqual(usage)
    expect(view().props('me')).toBe('bob')
    expect(view().props('about')).toMatchObject({ stars: 4, watching: 2, canEdit: false })
    expect(w.findComponent(PynRepoShell).props('lockedCount')).toBe(2)
    expect(calls).toContain('/v1/repos/acme/game/summary?activity=10')
    const asked = calls.find((c) => c.startsWith('/v1/repos/acme/game/commits'))!
    const query = new URLSearchParams(asked.split('?')[1])
    expect(query.get('limit')).toBe('200')
    expect(query.get('branch')).toBeNull()
    const weeks = (Date.now() - Date.parse(query.get('since')!)) / (7 * 24 * 3_600_000)
    expect(weeks).toBeCloseTo(12, 1)
  })

  it('follows next_before for the older commits of the window', async () => {
    const { view } = await open({
      commits: (q) =>
        q.get('before')
          ? json({ commits: [commit('a1')], next_before: null })
          : json({ commits: [commit('b2')], next_before: 'b2' }),
    })
    expect(
      view()
        .props('commits')
        ?.map((c: { id: string }) => c.id),
    ).toEqual(['b2', 'a1'])
    expect(view().props('commitsTruncated')).toBe(false)
  })

  it('shows loading until the answers arrive', async () => {
    const never = () => new Promise<Response>(() => {})
    const { view } = await open({ commits: never, usage: never })
    expect(view().props('commits')).toBeNull()
    expect(view().props('usage')).toBeNull()
    expect(view().props('usageError')).toBeUndefined()
  })

  it('passes each failure to its own panel', async () => {
    const refused = () => json({ code: 'boom', message: 'broke' }, 500)
    const { view } = await open({ commits: refused, usage: refused })
    expect(view().props('commitsError')).toBeTruthy()
    expect(view().props('usageError')).toBeTruthy()
    expect(view().props('summaryError')).toBeUndefined()
    expect(view().props('summary')).toEqual(summary)
  })

  it('reads commits and storage again only once the branch has moved', async () => {
    vi.useFakeTimers()
    const calls: string[] = []
    let updated = summary.updated_at
    await open({ calls, summary: () => ({ ...summary, updated_at: updated }) })
    const count = (part: string) => calls.filter((c) => c.includes(part)).length
    await vi.advanceTimersByTimeAsync(REFRESH_MS)
    expect([count('/summary?activity'), count('/commits?'), count('/usage')]).toEqual([2, 1, 1])
    updated = '2030-01-01T00:00:00Z'
    await vi.advanceTimersByTimeAsync(REFRESH_MS)
    expect([count('/summary?activity'), count('/commits?'), count('/usage')]).toEqual([3, 2, 2])
  })
})

describe('commit window', () => {
  it('stops at the page cap and says so', async () => {
    const page = vi.fn(async () => ({
      commits: [commit('a1')],
      next_before: 'a1',
    }))
    const found = await readCommitWindow(page)
    expect(page).toHaveBeenCalledTimes(COMMIT_PAGES)
    expect(found.truncated).toBe(true)
    expect(found.commits).toHaveLength(COMMIT_PAGES)
  })
})
