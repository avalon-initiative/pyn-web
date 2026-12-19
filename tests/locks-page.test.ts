import { PynEmptyState, PynLocksPage, PynViewNotice } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { repoKey, sessionKey } from '../src/state/context.state'
import MyLocksView from '../src/views/MyLocksView.vue'
import RepoLocksView from '../src/views/RepoLocksView.vue'
import { jsonLater as json, stubFetch } from './helpers/http'

const lock = (path: string, owner: string) => ({
  path,
  owner,
  acquired_at: '2026-10-08T10:00:00Z',
  expires_at: '2099-10-08T18:00:00Z',
})
const refused = (code: string, status = 409) =>
  Promise.resolve(new Response(JSON.stringify({ code, message: 'x' }), { status }))

afterEach(() => vi.unstubAllGlobals())

const LEASE_LIMIT_NOTE = 'Held as long as the policy allows; commit or unlock.'

describe('repository locks page', () => {
  async function open(url = '/acme/game/locks') {
    const calls: { url: string; method?: string; body?: string }[] = []
    stubFetch((u: string, init?: RequestInit) => {
      calls.push({ url: u, method: init?.method, body: init?.body as string | undefined })
      return json(
        init?.method === 'POST'
          ? {}
          : { locks: [lock('a.umap', 'alice'), lock('b.umap', 'bob')], next_after: null },
      )
    })
    const router = makeRouter(createMemoryHistory())
    await router.push(url)
    const w = mount(RepoLocksView, {
      global: {
        plugins: [router],
        provide: {
          [sessionKey as symbol]: { user: ref('alice'), admin: ref(false), expire: vi.fn() },
          [repoKey as symbol]: {
            target: computed(() => ({ owner: 'acme', name: 'game' })),
            permissions: ref(['read', 'lock', 'force_unlock']),
            frozen: ref(false),
            locks: ref(null),
          },
        },
      },
    })
    await flushPromises()
    return { w, calls, page: w.findComponent(PynLocksPage) }
  }

  it('passes the locks, the viewer, the view and the view links', async () => {
    const { page } = await open('/acme/game/locks?view=mine')
    expect(page.props('locks')).toHaveLength(2)
    expect(page.props('me')).toBe('alice')
    expect(page.props('view')).toBe('mine')
    expect(page.props('canForce')).toBe(true)
    expect(page.props('hrefs')).toEqual({
      all: '/acme/game/locks',
      mine: '/acme/game/locks?view=mine',
      expiring: '/acme/game/locks?view=expiring',
      stale: '/acme/game/locks?view=stale',
    })
  })

  it('counts the person and their agents together against the limit', async () => {
    const mine = { ...lock('a.umap', 'alice'), yours: true }
    const agent = { ...lock('c.umap', 'alice'), yours: false, agent: 'builder' }
    stubFetch(() => json({ locks: [mine, agent, lock('b.umap', 'bob')], next_after: null }))
    const router = makeRouter(createMemoryHistory())
    await router.push('/acme/game/locks')
    const w = mount(RepoLocksView, {
      global: {
        plugins: [router],
        provide: {
          [sessionKey as symbol]: { user: ref('alice'), admin: ref(false), expire: vi.fn() },
          [repoKey as symbol]: {
            target: computed(() => ({ owner: 'acme', name: 'game' })),
            permissions: ref(['read', 'lock']),
            frozen: ref(false),
            locks: ref(null),
          },
        },
      },
    })
    await flushPromises()
    expect(w.findComponent(PynLocksPage).props('heldCount')).toBe(2)
  })

  it('falls back to all for an unknown view', async () => {
    expect((await open('/acme/game/locks?view=x')).page.props('view')).toBe('all')
  })

  it('releases a lock and force-releases another with a reason', async () => {
    const { page, calls } = await open()
    page.vm.$emit('release', lock('a.umap', 'alice'))
    await flushPromises()
    const release = calls.find((c) => c.url.endsWith('/release'))!
    expect(JSON.parse(release.body!)).toEqual({ path: 'a.umap' })
    page.vm.$emit('forceRelease', { lock: lock('b.umap', 'bob'), reason: 'left the studio' })
    await flushPromises()
    const force = calls.find((c) => c.url.endsWith('/force-unlock'))!
    expect(JSON.parse(force.body!)).toEqual({ path: 'b.umap', reason: 'left the studio' })
    expect(calls.filter((c) => c.url.endsWith('/me/locks/summary'))).toHaveLength(2)
  })

  it('turns on bulk selection and releases each chosen lock once, reporting failures per row', async () => {
    const calls: string[] = []
    stubFetch((u: string, init?: RequestInit) => {
      if (init?.method !== 'POST')
        return json({
          locks: [lock('a.umap', 'alice'), lock('c.umap', 'alice')],
          next_after: null,
        })
      const path = JSON.parse(init.body as string).path
      calls.push(path)
      return path === 'c.umap'
        ? Promise.resolve(
            new Response(JSON.stringify({ code: 'not_found', message: 'gone' }), { status: 404 }),
          )
        : json({})
    })
    const router = makeRouter(createMemoryHistory())
    await router.push('/acme/game/locks')
    const w = mount(RepoLocksView, {
      global: {
        plugins: [router],
        provide: {
          [sessionKey as symbol]: { user: ref('alice'), admin: ref(false), expire: vi.fn() },
          [repoKey as symbol]: {
            target: computed(() => ({ owner: 'acme', name: 'game' })),
            permissions: ref(['read', 'lock']),
            frozen: ref(false),
            locks: ref(null),
          },
        },
      },
    })
    await flushPromises()
    const page = w.findComponent(PynLocksPage)
    expect(page.props('bulk')).toBe(true)
    page.vm.$emit('releaseMany', page.props('locks'))
    await flushPromises()
    expect(calls.sort()).toEqual(['a.umap', 'c.umap'])
    expect(
      page.props('locks').find((l: { path: string }) => l.path === 'c.umap')?.error,
    ).toBeTruthy()
    expect(
      page.props('locks').find((l: { path: string }) => l.path === 'a.umap')?.error,
    ).toBeUndefined()
  })
})

describe('renewing on the repository locks page', () => {
  async function open(renew: () => Promise<Response>, frozen = false) {
    const posts: { url: string; body: unknown }[] = []
    stubFetch((u: string, init?: RequestInit) => {
      if (init?.method !== 'POST')
        return json({
          locks: [lock('a.umap', 'alice'), lock('b.umap', 'alice')],
          next_after: null,
        })
      posts.push({ url: u, body: JSON.parse(init.body as string) })
      return renew()
    })
    const router = makeRouter(createMemoryHistory())
    await router.push('/acme/game/locks')
    const w = mount(RepoLocksView, {
      global: {
        plugins: [router],
        provide: {
          [sessionKey as symbol]: { user: ref('alice'), admin: ref(false), expire: vi.fn() },
          [repoKey as symbol]: {
            target: computed(() => ({ owner: 'acme', name: 'game' })),
            repo: ref({ max_locks_per_user: 5 }),
            permissions: ref(['read', 'lock']),
            frozen: ref(frozen),
            locks: ref(null),
          },
        },
      },
    })
    await flushPromises()
    return { posts, page: w.findComponent(PynLocksPage) }
  }
  const noteOf = (page: Awaited<ReturnType<typeof open>>['page'], path: string) =>
    page.props('locks').find((l) => l.path === path)?.error

  it('offers Renew with the lock limit and renews the one lock', async () => {
    const { page, posts } = await open(() =>
      json({ renewed: [lock('a.umap', 'alice')], at_limit: [] }),
    )
    expect(page.props('renewable')).toBe(true)
    expect(page.props('lockLimit')).toBe(5)
    page.vm.$emit('renew', lock('a.umap', 'alice'))
    await flushPromises()
    expect(posts).toEqual([{ url: '/v1/repos/acme/game/renew', body: { paths: ['a.umap'] } }])
    expect(noteOf(page, 'a.umap')).toBeUndefined()
  })

  it('notes a lock held back by the lease limit, refused or left at the limit', async () => {
    const limited = await open(() => refused('lease_limit_reached'))
    limited.page.vm.$emit('renew', lock('a.umap', 'alice'))
    await flushPromises()
    expect(noteOf(limited.page, 'a.umap')).toBe(LEASE_LIMIT_NOTE)
    expect(noteOf(limited.page, 'b.umap')).toBeUndefined()

    const atLimit = await open(() => json({ renewed: [], at_limit: [lock('b.umap', 'alice')] }))
    atLimit.page.vm.$emit('renew', lock('b.umap', 'alice'))
    await flushPromises()
    expect(noteOf(atLimit.page, 'b.umap')).toBe(LEASE_LIMIT_NOTE)
  })

  it('does not offer Renew while the owner is frozen', async () => {
    const { page } = await open(() => json({}), true)
    expect(page.props('renewable')).toBe(false)
  })
})

describe('a renewal the server refuses', () => {
  const T2 = '2026-10-09T10:00:00Z'
  let rows: unknown[]
  let reply: () => Promise<Response>
  const expire = vi.fn()
  const urls: string[] = []

  async function open(mine = false) {
    urls.length = 0
    expire.mockClear()
    stubFetch((u: string, init?: RequestInit) => {
      urls.push(u)
      if (init?.method === 'POST') return reply()
      if (u.includes('/summary')) return json({ held: 1, expiring_within_hour: 0 })
      return json({ locks: rows, next_after: null })
    })
    const router = makeRouter(createMemoryHistory())
    await router.push(mine ? '/_/locks' : '/acme/game/locks')
    const w = mount(mine ? MyLocksView : RepoLocksView, {
      global: {
        plugins: [router],
        provide: {
          [sessionKey as symbol]: { user: ref('alice'), admin: ref(false), expire },
          [repoKey as symbol]: {
            target: computed(() => ({ owner: 'acme', name: 'game' })),
            repo: ref({ max_locks_per_user: 5 }),
            permissions: ref(['read', 'lock']),
            frozen: ref(false),
            locks: ref(null),
          },
        },
      },
    })
    await flushPromises()
    return w
  }
  const renewButton = (w: Awaited<ReturnType<typeof open>>, path: string) =>
    w.find(`button[aria-label="Renew ${path}"]`)
  const named = (path: string, owner = 'acme') => ({ ...lock(path, owner), name: 'game' })

  for (const mine of [false, true]) {
    const where = mine ? 'personal page' : 'repository page'
    const make = (path: string, owner: string) => (mine ? named(path) : lock(path, owner))

    it(`shows the reason on the lock's row and keeps the rows (${where})`, async () => {
      rows = [make('a.umap', 'alice'), make('b.umap', 'alice')]
      reply = () => refused('not_lock_holder', 403)
      const w = await open(mine)
      await renewButton(w, 'a.umap').trigger('click')
      await flushPromises()
      expect(w.text()).toContain('a.umap')
      expect(w.text()).toContain('b.umap')
      const alerts = w.findAll('[role="alert"]')
      expect(alerts).toHaveLength(1)
      expect(alerts[0]!.element.closest('tr')?.textContent).toContain('a.umap')
    })

    it(`shows a dismissible notice above the list when the lock is gone (${where})`, async () => {
      rows = [make('a.umap', 'alice'), make('b.umap', 'alice')]
      reply = () => {
        rows = [make('b.umap', 'alice')]
        return refused('not_lock_holder', 403)
      }
      const w = await open(mine)
      await renewButton(w, 'a.umap').trigger('click')
      await flushPromises()
      const notice = w.findComponent(PynViewNotice)
      expect(notice.exists()).toBe(true)
      expect(notice.text()).not.toBe('')
      expect(w.text()).toContain('b.umap')
      expect(w.text()).not.toContain('a.umap')
      expect(w.find('[role="alert"]').exists()).toBe(false)
      await notice.find('button').trigger('click')
      await flushPromises()
      expect(w.findComponent(PynViewNotice).exists()).toBe(false)
    })

    it(`never puts a note on a lock someone else took after (${where})`, async () => {
      rows = [make('a.umap', 'alice')]
      reply = () => {
        rows = [{ ...make('a.umap', 'bob'), acquired_at: T2 }]
        return refused('lease_limit_reached')
      }
      const w = await open(mine)
      await renewButton(w, 'a.umap').trigger('click')
      await flushPromises()
      expect(w.text()).toContain('a.umap')
      expect(w.find('[role="alert"]').exists()).toBe(false)
    })

    it(`clears the old note before renewing again (${where})`, async () => {
      rows = [make('a.umap', 'alice')]
      reply = () => refused('lease_limit_reached')
      const w = await open(mine)
      await renewButton(w, 'a.umap').trigger('click')
      await flushPromises()
      expect(w.findAll('[role="alert"]')).toHaveLength(1)
      reply = () => json({ renewed: [make('a.umap', 'alice')], at_limit: [] })
      await renewButton(w, 'a.umap').trigger('click')
      await flushPromises()
      expect(w.find('[role="alert"]').exists()).toBe(false)
    })

    it(`skips the re-reads on a 401 (${where})`, async () => {
      rows = [make('a.umap', 'alice')]
      reply = () => refused('unauthenticated', 401)
      const w = await open(mine)
      const before = urls.length
      await renewButton(w, 'a.umap').trigger('click')
      await flushPromises()
      expect(urls.slice(before).filter((u) => !u.includes('/renew'))).toEqual([])
      expect(expire).toHaveBeenCalled()
    })

    it(`refreshes the lock count after a renewal (${where})`, async () => {
      rows = [make('a.umap', 'alice')]
      reply = () => json({ renewed: [make('a.umap', 'alice')], at_limit: [] })
      const w = await open(mine)
      const before = urls.length
      await renewButton(w, 'a.umap').trigger('click')
      await flushPromises()
      expect(urls.slice(before).some((u) => u.includes('/locks/summary'))).toBe(true)
    })
  }
})

describe('personal locks page', () => {
  async function openMine(url: string, locks: unknown[]) {
    stubFetch(() => json({ locks, next_after: null }))
    const router = makeRouter(createMemoryHistory())
    await router.push(url)
    const w = mount(MyLocksView, {
      global: {
        plugins: [router],
        provide: { [sessionKey as symbol]: { user: ref('alice'), admin: ref(false) } },
      },
    })
    await flushPromises()
    return { w, router }
  }

  it('takes the view from the address and gives each view its own link', async () => {
    const { w, router } = await openMine('/_/locks?view=expiring', [
      { ...lock('hero.png', 'acme'), name: 'game' },
    ])
    const page = w.findComponent(PynLocksPage)
    expect(page.props('view')).toBe('expiring')
    expect(page.props('hrefs')).toEqual({
      all: '/_/locks',
      mine: '/_/locks?view=mine',
      expiring: '/_/locks?view=expiring',
      stale: '/_/locks?view=stale',
    })
    await router.push('/_/locks?view=stale')
    await flushPromises()
    expect(page.props('view')).toBe('stale')
  })

  it('falls back to all for an unknown view', async () => {
    const { w } = await openMine('/_/locks?view=x', [
      { ...lock('hero.png', 'acme'), name: 'game' },
    ])
    expect(w.findComponent(PynLocksPage).props('view')).toBe('all')
  })

  it('sends the empty state to Explore', async () => {
    const { w } = await openMine('/_/locks', [])
    expect(w.findComponent(PynEmptyState).props('primaryHref')).toBe('/_/explore')
  })

  it('lists the held locks as rows with their repository and releases one', async () => {
    const calls: { url: string; body?: string }[] = []
    stubFetch((u: string, init?: RequestInit) => {
      calls.push({ url: u, body: init?.body as string | undefined })
      if (init?.method === 'POST') return json({})
      return json({ locks: [{ ...lock('hero.png', 'acme'), name: 'game' }], next_after: null })
    })
    const router = makeRouter(createMemoryHistory())
    await router.push('/_/locks')
    const w = mount(MyLocksView, {
      global: {
        plugins: [router],
        provide: { [sessionKey as symbol]: { user: ref('alice'), admin: ref(false) } },
      },
    })
    await flushPromises()
    const page = w.findComponent(PynLocksPage)
    expect(page.props('title')).toBe('Your Locks')
    expect(page.props('me')).toBe('alice')
    expect(page.props('locks')).toEqual([
      expect.objectContaining({
        path: 'hero.png',
        owner: 'alice',
        repo: 'acme/game',
        repoHref: '/acme/game',
      }),
    ])
    page.vm.$emit('release', page.props('locks')[0])
    await flushPromises()
    const post = calls.find((c) => c.url === '/v1/repos/acme/game/release')!
    expect(JSON.parse(post.body!)).toEqual({ path: 'hero.png' })
  })

  it('releases the chosen locks once each from the bulk bar', async () => {
    const posts: string[] = []
    stubFetch((u: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        posts.push(`${u} ${init.body}`)
        return json({})
      }
      return json({
        locks: [
          { ...lock('a.png', 'acme'), name: 'game' },
          { ...lock('b.png', 'acme'), name: 'game' },
        ],
        next_after: null,
      })
    })
    const router = makeRouter(createMemoryHistory())
    await router.push('/_/locks')
    const w = mount(MyLocksView, {
      global: {
        plugins: [router],
        provide: { [sessionKey as symbol]: { user: ref('alice'), admin: ref(false) } },
      },
    })
    await flushPromises()
    const page = w.findComponent(PynLocksPage)
    expect(page.props('bulk')).toBe(true)
    page.vm.$emit('releaseMany', page.props('locks'))
    await flushPromises()
    expect(posts.sort()).toEqual([
      '/v1/repos/acme/game/release {"path":"a.png"}',
      '/v1/repos/acme/game/release {"path":"b.png"}',
    ])
  })

  it('renews a held lock and notes one the lease limit holds back', async () => {
    const posts: { url: string; body: unknown }[] = []
    stubFetch((u: string, init?: RequestInit) => {
      if (init?.method !== 'POST')
        return json({
          locks: [
            { ...lock('a.png', 'acme'), name: 'game' },
            { ...lock('b.png', 'acme'), name: 'game' },
          ],
          next_after: null,
        })
      const body = JSON.parse(init.body as string)
      posts.push({ url: u, body })
      return body.paths[0] === 'b.png'
        ? refused('lease_limit_reached')
        : json({ renewed: [], at_limit: [] })
    })
    const router = makeRouter(createMemoryHistory())
    await router.push('/_/locks')
    const w = mount(MyLocksView, {
      global: {
        plugins: [router],
        provide: { [sessionKey as symbol]: { user: ref('alice'), admin: ref(false) } },
      },
    })
    await flushPromises()
    const page = w.findComponent(PynLocksPage)
    expect(page.props('renewable')).toBe(true)
    const [a, b] = page.props('locks')
    page.vm.$emit('renew', a)
    page.vm.$emit('renew', b)
    await flushPromises()
    expect(posts).toEqual([
      { url: '/v1/repos/acme/game/renew', body: { paths: ['a.png'] } },
      { url: '/v1/repos/acme/game/renew', body: { paths: ['b.png'] } },
    ])
    const notes = page.props('locks').map((l: { error?: string }) => l.error)
    expect(notes).toEqual([undefined, LEASE_LIMIT_NOTE])
  })
})
