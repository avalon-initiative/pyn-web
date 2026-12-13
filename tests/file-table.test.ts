import { PynLockHolder, PynRowTime, PynTree } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import * as reposApi from '../src/api/repos'
import type { AgentNamed } from '../src/api/lock-agents'
import type { Schemas } from '../src/api/schema'
import { makeRouter } from '../src/router'
import { repoKey, sessionKey } from '../src/state/context.state'
import RepoFilesView from '../src/views/RepoFilesView.vue'
import { lock, now, onMain, repo, summary } from './fixtures/landing-data'

vi.mock('../src/api/repos')

type TreeEntry = AgentNamed<Schemas['TreeEntry']>

const changed = (path: string, hours: number) => ({
  id: 7,
  path,
  author: 'alex',
  commit: 'a'.repeat(40),
  file_mode: '100644' as const,
  hash: 'b'.repeat(64),
  hash_version: 1,
  message: `Edit ${path}`,
  content: 'c0ffee',
  created_at: new Date(now.getTime() - hours * 3_600_000).toISOString(),
})

const file = (name: string, mode: 'shared' | 'exclusive', extra: Partial<TreeEntry> = {}) =>
  ({ name, path: `Maps/${name}`, kind: 'file', mode, ...extra }) as TreeEntry

const entries: TreeEntry[] = [
  {
    name: 'Props',
    path: 'Maps/Props',
    kind: 'folder',
    mode: 'mixed',
    last_change: changed('Maps/Props/Crate.fbx', 5),
  },
  file('Mine.umap', 'exclusive', {
    last_change: changed('Maps/Mine.umap', 2),
    lock: lock('Maps/Mine.umap', 'jamie', 180),
  }),
  file('Theirs.umap', 'exclusive', {
    last_change: changed('Maps/Theirs.umap', 3),
    lock: lock('Maps/Theirs.umap', 'bob', 90),
  }),
  file('Free.umap', 'exclusive', { last_change: changed('Maps/Free.umap', 4) }),
  file('Notes.md', 'shared', { last_change: changed('Maps/Notes.md', 26) }),
]

async function open({
  location = '/acme/castle-quest/tree/Maps',
  path = 'Maps',
  listedEntries = entries,
}: {
  location?: string
  path?: string
  listedEntries?: TreeEntry[]
} = {}) {
  vi.mocked(reposApi.fetchTree).mockResolvedValue({ path, entries: listedEntries, ref: onMain })
  vi.mocked(reposApi.fetchSummary).mockResolvedValue(summary)
  const router = makeRouter(createMemoryHistory())
  await router.push(location)
  const w = mount(RepoFilesView, {
    global: {
      plugins: [router],
      provide: {
        [sessionKey as symbol]: { user: ref('jamie'), admin: ref(false), expire: vi.fn() },
        [repoKey as symbol]: {
          target: computed(() => ({ owner: 'acme', name: 'castle-quest' })),
          repo: ref(repo),
          permissions: ref(['read']),
          locks: ref([]),
          org: ref(null),
          frozen: ref(false),
          reload: vi.fn(),
        },
      },
    },
  })
  await flushPromises()
  return { w, router }
}

const row = (w: Awaited<ReturnType<typeof open>>, name: string) =>
  w.w.findAll('tbody tr').find((tr) => tr.find('a').text() === name)!

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(now)
})
afterEach(() => vi.useRealTimers())

describe('repository file table', () => {
  it('passes every tree entry and the signed-in user to the table', async () => {
    const tree = (await open()).w.findComponent(PynTree)
    expect(tree.props('entries')).toEqual(entries)
    expect(tree.props('me')).toBe('jamie')
    expect(tree.props('now')).toEqual(now)
  })

  it('renders encoded breadcrumbs from a direct nested-folder route', async () => {
    const path = 'Space Folder/Ünicode/Mixed+Case/Leaf'
    const branch = 'Feature/ABC'
    const location =
      '/acme/castle-quest/tree/Space%20Folder/%C3%9Cnicode/Mixed%2BCase/Leaf?branch=Feature%2FABC'
    const { w, router } = await open({ location, path, listedEntries: [] })
    const breadcrumb = w.get('nav[aria-label="Path"]')
    const hrefs = [
      '/acme/castle-quest?branch=Feature%2FABC',
      '/acme/castle-quest/tree/Space%20Folder?branch=Feature%2FABC',
      '/acme/castle-quest/tree/Space%20Folder/%C3%9Cnicode?branch=Feature%2FABC',
      '/acme/castle-quest/tree/Space%20Folder/%C3%9Cnicode/Mixed%2BCase?branch=Feature%2FABC',
    ]

    expect(router.currentRoute.value.name).toBe('tree')
    expect(router.currentRoute.value.params.path).toBe(path)
    expect(router.currentRoute.value.query.branch).toBe(branch)
    expect(reposApi.fetchTree).toHaveBeenCalledWith(
      { owner: 'acme', name: 'castle-quest' },
      path,
      branch,
    )
    expect(breadcrumb.findAll('li').map((item) => item.text())).toEqual([
      repo.name,
      'Space Folder',
      'Ünicode',
      'Mixed+Case',
      'Leaf',
    ])
    expect(breadcrumb.findAll('a').map((link) => link.attributes('href'))).toEqual(hrefs)
    expect(hrefs.map((href) => router.resolve(href).name)).toEqual([
      'files',
      'tree',
      'tree',
      'tree',
    ])
    expect(hrefs.every((href) => router.resolve(href).query.branch === branch)).toBe(true)
    expect(breadcrumb.get('[aria-current=page]').text()).toBe('Leaf')
    expect(breadcrumb.get('[aria-current=page]').element.tagName).toBe('SPAN')
  })

  it('shows "you" and the lease end on a file locked by the signed-in user', async () => {
    const r = row(await open(), 'Mine.umap')
    expect(r.find('[data-mode=exclusive]').exists()).toBe(true)
    expect(r.findComponent(PynLockHolder).props('me')).toBe('jamie')
    expect(r.find('[data-holder=mine]').text()).toContain('you')
    expect(r.findComponent(PynRowTime).props('time')).toMatchObject({
      datetime: entries[1].lock!.expires_at,
      lease: true,
    })
  })

  it('names the holder and the lease end on a file someone else locked', async () => {
    const r = row(await open(), 'Theirs.umap')
    expect(r.find('[data-holder=locked]').text()).toContain('bob')
    expect(r.findComponent(PynRowTime).props('time')).toMatchObject({
      datetime: entries[2].lock!.expires_at,
      lease: true,
    })
  })

  it('shows the last change and no holder on an unlocked exclusive file', async () => {
    const r = row(await open(), 'Free.umap')
    expect(r.find('[data-mode=exclusive]').exists()).toBe(true)
    expect(r.find('[data-holder]').exists()).toBe(false)
    expect(r.findComponent(PynRowTime).props('time')).toMatchObject({
      datetime: entries[3].last_change!.created_at,
      lease: false,
    })
    expect(r.text()).toContain('4 hours ago')
  })

  it('shows the mode and last change on a shared file', async () => {
    const r = row(await open(), 'Notes.md')
    expect(r.find('[data-mode=shared]').exists()).toBe(true)
    expect(r.find('[data-holder]').exists()).toBe(false)
    expect(r.text()).toContain('Edit Maps/Notes.md')
  })

  it('leaves the folder lock count to the server', async () => {
    const r = row(await open(), 'Props')
    expect(r.find('[data-mode=mixed]').exists()).toBe(true)
    expect(r.findComponent(PynLockHolder).props('count')).toBeUndefined()
    expect(r.find('[data-holder]').exists()).toBe(false)
    expect(r.text()).toContain('5 hours ago')
  })
})
