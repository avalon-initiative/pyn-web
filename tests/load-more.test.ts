import {
  PynBranchesPage,
  PynLocksPage,
  PynProfileLayout,
  PynRepoList,
  PynWatchedRepos,
} from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { allMembers } from '../src/api/repos'
import { makeRouter } from '../src/router'
import { orgKey, repoKey, sessionKey } from '../src/state/context.state'
import { usePagedList } from '../src/state/paged.state'
import MyLocksView from '../src/views/MyLocksView.vue'
import RepoBranchesView from '../src/views/RepoBranchesView.vue'
import RepoLocksView from '../src/views/RepoLocksView.vue'
import ReposView from '../src/views/ReposView.vue'
import WatchingView from '../src/views/WatchingView.vue'
import { sampleRepos } from './fixtures/shell-data'

const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)))
const lock = (path: string, owner = 'alice') => ({
  path,
  owner,
  acquired_at: '2026-10-08T10:00:00Z',
  expires_at: '2099-10-08T18:00:00Z',
})
const branch = (name: string, extra: Record<string, unknown> = {}) => ({
  name,
  default: name === 'main',
  commit: 'a'.repeat(40),
  created_at: '2026-10-01T09:00:00Z',
  created_by: 'bob',
  updated_at: '2026-10-02T09:00:00Z',
  active: true,
  stale: false,
  yours: false,
  ...extra,
})
const session = { user: ref('alice'), admin: ref(false), expire: vi.fn() }

afterEach(() => vi.unstubAllGlobals())

describe('usePagedList', () => {
  const pages: Record<string, { items: number[]; next: string | null }> = {
    '': { items: [1, 2], next: 'a' },
    a: { items: [3, 4], next: 'b' },
    b: { items: [5], next: null },
  }
  const reader = (seen: string[] = []) =>
    vi.fn(async (cursor?: string) => {
      seen.push(cursor ?? '')
      return pages[cursor ?? '']!
    })

  it('loads the first page, then appends the next on more', async () => {
    const list = usePagedList(reader())
    await list.load()
    expect(list.items.value).toEqual([1, 2])
    await list.more()
    expect(list.items.value).toEqual([1, 2, 3, 4])
    expect(list.next.value).toBe('b')
    await list.more()
    await list.more()
    expect(list.items.value).toEqual([1, 2, 3, 4, 5])
    expect(list.next.value).toBeNull()
  })

  it('refreshes the pages already loaded, not only the first', async () => {
    const seen: string[] = []
    const list = usePagedList(reader(seen))
    await list.load()
    await list.more()
    seen.length = 0
    await list.refresh()
    expect(seen).toEqual(['', 'a'])
    expect(list.items.value).toEqual([1, 2, 3, 4])
    expect(list.next.value).toBe('b')
  })

  it('keeps the rows and shows the error when a later page fails', async () => {
    let fail = false
    const list = usePagedList(async (cursor?: string) => {
      if (fail) throw new Error('boom')
      return pages[cursor ?? '']!
    })
    await list.load()
    fail = true
    await list.more()
    expect(list.items.value).toEqual([1, 2])
    expect(list.error.value).toContain('boom')
  })

  it('drops an answer that a newer request superseded', async () => {
    const slow: (() => void)[] = []
    let n = 0
    const list = usePagedList(
      () =>
        new Promise<{ items: number[]; next: null }>((resolve) => {
          const mine = ++n
          slow.push(() => resolve({ items: [mine], next: null }))
        }),
    )
    const first = list.load()
    list.reset()
    const second = list.load()
    slow[1]!()
    await second
    slow[0]!()
    await first
    expect(list.items.value).toEqual([2])
  })
})

describe('members', () => {
  it('follows every cursor of the paged member list', async () => {
    const urls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        urls.push(url)
        return json(
          url.includes('after=bo')
            ? { members: [{ user: 'cy', role: 'reader', source: 'direct' }], next_after: null }
            : { members: [{ user: 'bo', role: 'reader', source: 'direct' }], next_after: 'bo' },
        )
      }),
    )
    const all = await allMembers({ owner: 'a', name: 'b' })
    expect(all.map((m) => m.user)).toEqual(['bo', 'cy'])
    expect(urls).toEqual(['/v1/repos/a/b/members', '/v1/repos/a/b/members?after=bo'])
  })
})

describe('branches page', () => {
  async function open(url: string) {
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((u: string) => {
        calls.push(u)
        if (u.includes('after=main')) return json({ branches: [branch('zeta')], next_after: null })
        return json({ branches: [branch('main'), branch('alpha')], next_after: 'main' })
      }),
    )
    const router = makeRouter(createMemoryHistory())
    await router.push(url)
    const w = mount(RepoBranchesView, {
      global: {
        plugins: [router],
        provide: {
          [sessionKey as symbol]: session,
          [repoKey as symbol]: {
            target: ref({ owner: 'acme', name: 'game' }),
            permissions: ref(['read']),
            frozen: ref(false),
          },
        },
      },
    })
    await flushPromises()
    return { w, calls, router, page: () => w.findComponent(PynBranchesPage) }
  }

  it('loads more on request and asks the server per view', async () => {
    const { calls, page, router } = await open('/acme/game/branches')
    expect(page().props('hasMore')).toBe(true)
    expect(page().props('branches')).toHaveLength(2)
    page().vm.$emit('more', 'branches')
    await flushPromises()
    expect(page().props('branches')).toHaveLength(3)
    expect(page().props('hasMore')).toBe(false)
    expect(calls).toEqual([
      '/v1/repos/acme/game/branches',
      '/v1/repos/acme/game/branches?after=main',
    ])
    await router.push('/acme/game/branches?view=stale')
    await flushPromises()
    expect(calls.at(-1)).toBe('/v1/repos/acme/game/branches?filter=stale')
    expect(page().props('hasMore')).toBe(true)
  })
})

describe('locks pages', () => {
  async function openRepo(url: string) {
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((u: string) => {
        calls.push(u)
        return json(
          u.includes('after=a.bin')
            ? { locks: [lock('b.bin')], next_after: null }
            : { locks: [lock('a.bin')], next_after: 'a.bin' },
        )
      }),
    )
    const router = makeRouter(createMemoryHistory())
    await router.push(url)
    const w = mount(RepoLocksView, {
      global: {
        plugins: [router],
        provide: {
          [sessionKey as symbol]: session,
          [repoKey as symbol]: {
            target: computed(() => ({ owner: 'acme', name: 'game' })),
            permissions: ref(['read', 'lock']),
            frozen: ref(false),
            locks: ref(null),
            lockCount: ref(undefined),
          },
        },
      },
    })
    await flushPromises()
    return { calls, page: () => w.findComponent(PynLocksPage) }
  }

  it('pages the repository locks and filters on the server per view', async () => {
    const { calls, page } = await openRepo('/acme/game/locks?view=mine')
    expect(calls).toEqual(['/v1/repos/acme/game/locks?filter=mine'])
    expect(page().props('hasMore')).toBe(true)
    page().vm.$emit('more', 'mine')
    await flushPromises()
    expect(page().props('locks')).toHaveLength(2)
    expect(page().props('hasMore')).toBe(false)
    expect(page().props('heldCount')).toBe(2)
  })

  it('pages Your locks', async () => {
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((u: string) => {
        calls.push(u)
        const row = (path: string) => ({ ...lock(path), owner: 'alice', name: 'game' })
        return json(
          u.includes('after=')
            ? { locks: [row('b.bin')], next_after: null }
            : { locks: [row('a.bin')], next_after: 'acme/game/a.bin' },
        )
      }),
    )
    const w = mount(MyLocksView, { global: { provide: { [sessionKey as symbol]: session } } })
    await flushPromises()
    const page = () => w.findComponent(PynLocksPage)
    expect(page().props('hasMore')).toBe(true)
    page().vm.$emit('more', 'all')
    await flushPromises()
    expect(page().props('locks')).toHaveLength(2)
    expect(page().props('hasMore')).toBe(false)
    expect(calls).toEqual(['/v1/me/locks', '/v1/me/locks?after=acme%2Fgame%2Fa.bin'])
  })
})

describe('repository and watching lists', () => {
  const repoRow = (name: string) => ({ ...sampleRepos[0]!, owner: 'alice', name })

  it('pages the repositories', async () => {
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((u: string) => {
        calls.push(u)
        return json(
          u.includes('after=')
            ? { repos: [repoRow('b')], next_after: null }
            : { repos: [repoRow('a')], next_after: 'alice/a' },
        )
      }),
    )
    const router = makeRouter(createMemoryHistory())
    await router.push('/_/repos')
    const w = mount(ReposView, {
      global: { plugins: [router], provide: { [sessionKey as symbol]: session } },
    })
    await flushPromises()
    const list = () => w.findComponent(PynRepoList)
    expect(list().props('hasMore')).toBe(true)
    list().vm.$emit('more')
    await flushPromises()
    expect(list().props('repos')).toHaveLength(2)
    expect(list().props('hasMore')).toBe(false)
    expect(calls).toEqual(['/v1/repos', '/v1/repos?after=alice%2Fa'])
  })

  it('pages the watched repositories with next_before', async () => {
    const calls: string[] = []
    const watched = (name: string) => ({
      repo: repoRow(name),
      level: 'all',
      updated_at: '2026-11-20T10:00:00Z',
    })
    vi.stubGlobal(
      'fetch',
      vi.fn((u: string) => {
        calls.push(u)
        return json(
          u.includes('before=')
            ? { repos: [watched('b')], next_before: null }
            : { repos: [watched('a')], next_before: 'cur' },
        )
      }),
    )
    const w = mount(WatchingView, { global: { provide: { [sessionKey as symbol]: session } } })
    await flushPromises()
    const list = () => w.findComponent(PynWatchedRepos)
    expect(list().props('hasMore')).toBe(true)
    list().vm.$emit('more')
    await flushPromises()
    expect(list().props('repos')).toHaveLength(2)
    expect(calls).toEqual(['/v1/me/watching', '/v1/me/watching?before=cur'])
  })
})

describe('profile counts', () => {
  it('reads the repository and star counts from the profile and pages the stars', async () => {
    const { default: OwnerView } = await import('../src/views/OwnerView.vue')
    const calls: string[] = []
    const star = (name: string) => ({
      repo: { ...sampleRepos[0]!, owner: 'bob', name },
      starred_at: '2026-11-01T00:00:00Z',
    })
    vi.stubGlobal(
      'fetch',
      vi.fn((u: string) => {
        calls.push(u)
        if (u.startsWith('/v1/users/ada/starred'))
          return json(
            u.includes('before=')
              ? { repos: [star('b')], next_before: null }
              : { repos: [star('a')], next_before: 'cur' },
          )
        return json({
          user: 'ada',
          created_at: '2026-01-01T00:00:00Z',
          profile: {},
          organizations: [],
          repositories: [],
          repository_count: 40,
          starred_count: 75,
        })
      }),
    )
    const router = makeRouter(createMemoryHistory())
    await router.push('/ada/-/stars')
    const w = mount(OwnerView, {
      global: {
        plugins: [router],
        provide: {
          [sessionKey as symbol]: session,
          [orgKey as symbol]: { name: computed(() => 'ada'), org: ref(null), frozen: ref(false) },
        },
      },
    })
    await flushPromises()
    const layout = () => w.findComponent(PynProfileLayout)
    expect(layout().props('stars')).toBe(75)
    expect(layout().props('repositoryCount')).toBe(40)
    expect(layout().props('starredRepos')).toHaveLength(1)
    expect(layout().props('hasMore')).toBe(true)
    layout().vm.$emit('more', 'starred')
    await flushPromises()
    expect(layout().props('starredRepos')).toHaveLength(2)
    expect(calls.filter((c) => c.startsWith('/v1/users/ada/starred'))).toEqual([
      '/v1/users/ada/starred',
      '/v1/users/ada/starred?before=cur',
    ])
  })
})
