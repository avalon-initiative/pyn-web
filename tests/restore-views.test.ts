import { PynFileView, PynHistory } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest'
import { resetCapabilities } from '../src/state/capabilities.state'
import { computed, ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { repoKey, sessionKey } from '../src/state/context.state'
import RepoBlobView from '../src/views/RepoBlobView.vue'
import RepoHistoryView from '../src/views/RepoHistoryView.vue'
import { jsonLater as json, stubFetch } from './helpers/http'

const rev = (id: number, path: string, commit: string) => ({
  id,
  path,
  author: 'bob',
  message: `m${id}`,
  created_at: '2026-10-01T00:00:00Z',
  commit,
})

const shared = (path: string, commit: string) => ({
  ...rev(0, path, commit),
  id: null,
  hash: null,
  hash_version: null,
})

afterEach(() => vi.unstubAllGlobals())

describe('restore in history', () => {
  beforeEach(resetCapabilities)

  async function open(
    permissions: string[],
    url = '/alice/game/history',
    revisions: object[] = [rev(5, 'a.bin', 'c5'), rev(4, 'b.txt', 'c4'), rev(2, 'a.bin', 'c2')],
    commits?: object[],
  ) {
    const calls: { url: string; method?: string; body?: string }[] = []
    stubFetch((u: string, init?: RequestInit) => {
      calls.push({ url: u, method: init?.method, body: init?.body as string | undefined })
      if (u.includes('/capabilities')) return json({ history_commit_unit: !!commits })
      if (u.includes('/history/authors')) return json({ authors: [] })
      if (u.includes('/history'))
        return json({
          revisions,
          commits,
          next_cursor: null,
          ref: { kind: 'branch', name: 'main' },
        })
      if (u.includes('/policy'))
        return json({
          paths: [
            { path: 'a.bin', mode: 'exclusive' },
            { path: 'b.txt', mode: 'shared' },
            { path: 'd.bin', mode: 'exclusive' },
          ],
          rules: [],
          default_mode: 'shared',
          source: 'file',
        })
      if (u.endsWith('/restore')) return json(rev(6, 'a.bin', 'c6'))
      return json({})
    })
    const reloadLocks = vi.fn(() => Promise.resolve())
    const router = makeRouter(createMemoryHistory())
    await router.push(url)
    const w = mount(RepoHistoryView, {
      global: {
        plugins: [router],
        provide: {
          [repoKey as symbol]: {
            target: ref({ owner: 'alice', name: 'game' }),
            permissions: ref(permissions),
            frozen: ref(false),
            locks: ref([]),
            branches: computed(() => [{ name: 'main', isDefault: true }]),
            reloadLocks,
          },
        },
      },
    })
    await flushPromises()
    return { w, calls, reloadLocks }
  }

  it('offers restore only on older versions of exclusive paths, and sends the head shown', async () => {
    const { w, calls, reloadLocks } = await open(['read', 'restore'])
    const history = w.findComponent(PynHistory)
    const offered = (id: number, path: string) =>
      history.props('restorable')!({ id, path } as never)
    expect(offered(2, 'a.bin')).toBe(true)
    expect(offered(5, 'a.bin')).toBe(false)
    expect(offered(4, 'b.txt')).toBe(false)
    history.vm.$emit('restore', { id: 2, path: 'a.bin' })
    await flushPromises()
    const post = calls.find((c) => c.url.endsWith('/restore'))!
    expect(JSON.parse(post.body!)).toMatchObject({
      path: 'a.bin',
      revision: 2,
      base_revision: 5,
      confirm: 'a.bin@r5',
    })
    expect(reloadLocks).toHaveBeenCalled()
  })

  it('offers no restore on a path a capped commit may have changed unlisted', async () => {
    const rows = [rev(5, 'a.bin', 'c5'), rev(9, 'c.bin', 'c9'), rev(2, 'a.bin', 'c2')]
    const older = [rev(8, 'd.bin', 'c8'), rev(7, 'd.bin', 'c7')]
    const commits = [
      { id: 'c5', revision_count: 1 },
      { id: 'c9', revision_count: 101 },
      { id: 'c2', revision_count: 1 },
    ]
    const { w } = await open(
      ['read', 'restore'],
      '/alice/game/history',
      [...rows, ...older],
      commits,
    )
    const offered = (id: number, path: string) =>
      w.findComponent(PynHistory).props('restorable')!({ id, path } as never)
    // a.bin is listed before the capped commit; d.bin only after it.
    expect(offered(2, 'a.bin')).toBe(true)
    expect(offered(7, 'd.bin')).toBe(false)
  })

  it('links each version without a number to its own commit', async () => {
    const rows = [{ ...shared('b.txt', 'c9'), deleted: true }, shared('b.txt', 'c8')]
    const { w } = await open(['read'], '/alice/game/history?path=b.txt', rows)
    const history = w.findComponent(PynHistory)
    const hrefs = history.props('revisions').map((r) => history.props('browseHref')!(r))
    expect(hrefs[0]).toContain('c9')
    expect(hrefs[1]).toContain('c8')
    expect(hrefs[1]).toContain('b.txt')
  })

  it('lists versions without a number or hash, and offers no restore on them', async () => {
    const rows = [
      shared('b.txt', 'c'.repeat(40)),
      shared('a.bin', 'd'.repeat(40)),
      { ...rev(2, 'a.bin', 'e'.repeat(40)), hash: 'f'.repeat(64), hash_version: 1 },
    ]
    const { w } = await open(['read', 'restore'], '/alice/game/history', rows)
    const history = w.findComponent(PynHistory)
    expect(history.text()).toContain('c'.repeat(10))
    expect(history.text()).toContain('d'.repeat(10))
    expect(history.text()).not.toMatch(/\br0\b|null/)
    const offered = history.props('revisions').map((r) => history.props('restorable')!(r))
    expect(offered).toEqual([false, false, false])
  })

  it('offers nothing without the restore permission', async () => {
    const { w, calls } = await open(['read'])
    expect(
      w.findComponent(PynHistory).props('restorable')!({ id: 2, path: 'a.bin' } as never),
    ).toBe(false)
    expect(calls.some((c) => c.url.includes('/policy'))).toBe(false)
  })
})

describe('restore on the file view', () => {
  const entry = (id: number, commit: string) => ({
    name: 'a.bin',
    path: 'a.bin',
    kind: 'file',
    mode: 'exclusive',
    last_change: { ...rev(id, 'a.bin', commit), file_mode: '100644', hash: 'b'.repeat(64) },
  })

  async function open(at: string) {
    stubFetch((u: string) => {
      if (u.includes('/tree'))
        return json({ path: '', entries: [entry(2, 'c2')], ref: { kind: 'commit', name: 'c2' } })
      if (u.includes('/policy')) return json({ paths: [{ path: 'a.bin', mode: 'exclusive' }] })
      if (u.includes('/history'))
        return json({ revisions: [rev(5, 'a.bin', 'c5')], next_cursor: null })
      if (u.includes('/content')) return Promise.resolve(new Response(new Uint8Array([1])))
      return json({})
    })
    const router = makeRouter(createMemoryHistory())
    await router.push(at)
    const w = mount(RepoBlobView, {
      global: {
        plugins: [router],
        provide: {
          [repoKey as symbol]: {
            target: ref({ owner: 'alice', name: 'game' }),
            repo: ref(null),
            locks: ref(null),
            lockCount: ref(undefined),
            permissions: ref(['read', 'restore']),
            frozen: ref(false),
            viewing: {
              kind: ref('commit'),
              onBranch: ref(false),
              see: () => {},
              fail: () => false,
            },
          },
          [sessionKey as symbol]: { user: ref('alice'), admin: ref(false) },
        },
      },
    })
    await flushPromises()
    return w
  }

  it('offers restore only when the link names the branch, and says which', async () => {
    const without = await open('/alice/game/blob/a.bin?branch=c2')
    expect(without.findComponent(PynFileView).props('restorable')).toBeFalsy()
    const from = await open('/alice/game/blob/a.bin?branch=c2&from=dev')
    const view = from.findComponent(PynFileView)
    expect(view.props('restorable')).toBe(true)
    expect(view.props('version')).toContain('onto dev')
  })
})
