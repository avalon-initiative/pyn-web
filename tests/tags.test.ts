import {
  PynBranchPicker,
  PynFileView,
  PynHistory,
  PynRepoLanding,
  PynTagsPage,
} from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { createTag, deleteTag, getTag, listTags } from '../src/api/tags'
import { makeRouter } from '../src/router'
import { repoKey } from '../src/state/context.state'
import { newestFirst, tagHref, tagItem } from '../src/state/tags.state'
import RepoTagsView from '../src/views/RepoTagsView.vue'
import { repo as repoInfo, rootListing, summary } from './fixtures/landing-data'

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }))

const tag = (name: string) => ({
  name,
  commit: 'c'.repeat(40),
  message: 'First cut',
  created_at: '2026-11-01T09:00:00Z',
  created_by: 'bob',
  committed_at: '2026-10-31T09:00:00Z',
})

const branch = (name: string, isDefault = false) => ({
  name,
  commit: 'a'.repeat(40),
  default: isDefault,
  created_at: '2026-10-01T09:00:00Z',
  created_by: 'bob',
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('tags client', () => {
  it('reads, creates and deletes tags at their addresses', async () => {
    const calls: { url: string; method: string; body?: string }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        calls.push({ url, method, body: init?.body as string | undefined })
        if (method === 'DELETE') return Promise.resolve(new Response(null, { status: 204 }))
        return json(url.endsWith('/tags') && method === 'GET' ? [tag('v1')] : tag('v1'))
      }),
    )
    const r = { owner: 'acme', name: 'game' }
    expect(await listTags(r)).toEqual([tag('v1')])
    await createTag(r, { name: 'v1', target: 'main', message: 'First cut' })
    await getTag(r, 'release/v1')
    await deleteTag(r, 'release/v1')
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'GET /v1/repos/acme/game/tags',
      'POST /v1/repos/acme/game/tags',
      'GET /v1/repos/acme/game/tags/release%2Fv1',
      'DELETE /v1/repos/acme/game/tags/release%2Fv1',
    ])
    expect(JSON.parse(calls[1]!.body!)).toEqual({
      name: 'v1',
      target: 'main',
      message: 'First cut',
    })
  })

  it('orders tags newest first', () => {
    const old = { ...tag('a'), created_at: '2026-01-01T00:00:00Z' }
    const recent = { ...tag('b'), created_at: '2026-11-01T00:00:00Z' }
    expect(newestFirst([old, recent]).map((t) => t.name)).toEqual(['b', 'a'])
  })

  it('maps a tag to the camelCase row', () => {
    expect(tagItem(tag('v1'))).toEqual({
      name: 'v1',
      commit: 'c'.repeat(40),
      message: 'First cut',
      createdAt: '2026-11-01T09:00:00Z',
      createdBy: 'bob',
      committedAt: '2026-10-31T09:00:00Z',
    })
  })
})

async function openPage(
  opts: {
    permissions?: string[]
    frozen?: boolean
    url?: string
    branches?: string[]
    postReply?: () => Promise<Response>
    deleteReply?: () => Promise<Response>
  } = {},
) {
  const calls: { url: string; method: string; body?: string }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      calls.push({ url, method, body: init?.body as string | undefined })
      if (method === 'POST') return opts.postReply?.() ?? json(tag('v2'))
      if (method === 'DELETE')
        return opts.deleteReply?.() ?? Promise.resolve(new Response(null, { status: 204 }))
      return json([tag('v1')])
    }),
  )
  const reloadTags = vi.fn(() => Promise.resolve())
  const router = makeRouter(createMemoryHistory())
  await router.push(opts.url ?? '/acme/game/tags')
  const w = mount(RepoTagsView, {
    global: {
      plugins: [router],
      provide: {
        [repoKey as symbol]: {
          target: ref({ owner: 'acme', name: 'game' }),
          permissions: ref(opts.permissions ?? ['read', 'checkin']),
          frozen: ref(opts.frozen ?? false),
          branches: ref(
            (opts.branches ?? ['main']).map((name) => ({ name, isDefault: name === 'main' })),
          ),
          reloadTags,
        },
      },
    },
  })
  await flushPromises()
  return { w, page: w.findComponent(PynTagsPage), calls, reloadTags }
}

describe('tags page', () => {
  it('lists the tags in camelCase with the branches as targets', async () => {
    const { page } = await openPage()
    expect(page.props('tags')).toEqual([{ ...tagItem(tag('v1')), href: '/acme/game?branch=v1' }])
    expect(page.props('branches')).toEqual([{ name: 'main', isDefault: true }])
    expect(page.props('loading')).toBe(false)
  })

  it('offers create and delete only with checkin on an unfrozen owner', async () => {
    expect((await openPage()).page.props('canCreate')).toBe(true)
    for (const o of [{ permissions: ['read'] }, { frozen: true }]) {
      const { page } = await openPage(o)
      expect(page.props('canCreate')).toBe(false)
      expect(page.props('canDelete')).toBe(false)
    }
  })

  it('links each tag row to its tree, by commit when a branch shares the name', async () => {
    const { page } = await openPage({ branches: ['main', 'v1'] })
    expect(page.props('tags')[0]!.href).toBe(`/acme/game?branch=${'c'.repeat(40)}`)
    expect(tagHref({ owner: 'acme', name: 'game' }, tag('v2'), ['main'])).toBe(
      '/acme/game?branch=v2',
    )
  })

  it('starts filtered by the tag named in the address', async () => {
    const { page } = await openPage({ url: '/acme/game/tags?q=v1' })
    expect(page.props('query')).toBe('v1')
  })

  it('creates a tag, closes the dialog and rereads the list', async () => {
    let finish: (r: Response) => void = () => {}
    const { page, calls, reloadTags } = await openPage({
      postReply: () => new Promise((resolve) => (finish = resolve)),
    })
    await page.setValue(true, 'creating')
    page.vm.$emit('create', { name: 'v2', target: 'main', message: '' })
    await flushPromises()
    expect(page.props('busy')).toBe(true)
    finish(new Response(JSON.stringify(tag('v2')), { status: 200 }))
    await flushPromises()
    const post = calls.find((c) => c.method === 'POST')!
    expect(post.url).toBe('/v1/repos/acme/game/tags')
    expect(JSON.parse(post.body!)).toEqual({ name: 'v2', target: 'main' })
    expect(page.props('creating')).toBe(false)
    expect(page.props('busy')).toBe(false)
    expect(calls.filter((c) => c.method === 'GET')).toHaveLength(2)
    expect(reloadTags).toHaveBeenCalled()
  })

  it('keeps the dialog open with the error when create fails', async () => {
    const { page } = await openPage({
      postReply: () => json({ code: 'tag_exists', message: 'taken' }, 409),
    })
    await page.setValue(true, 'creating')
    page.vm.$emit('create', { name: 'v1', target: 'main' })
    await flushPromises()
    expect(page.props('creating')).toBe(true)
    expect(page.props('dialogError')).toMatch(/already exists/)
  })

  it('deletes a tag and closes its confirmation', async () => {
    const { page, calls } = await openPage()
    await page.setValue('release/v1', 'deleting')
    page.vm.$emit('delete', 'release/v1')
    await flushPromises()
    expect(calls.find((c) => c.method === 'DELETE')!.url).toBe(
      '/v1/repos/acme/game/tags/release%2Fv1',
    )
    expect(page.props('deleting')).toBe('')
  })

  it('keeps the confirmation open with the error when delete fails', async () => {
    const { page } = await openPage({
      deleteReply: () => json({ code: 'tag_not_found', message: 'gone' }, 404),
    })
    await page.setValue('v1', 'deleting')
    page.vm.$emit('delete', 'v1')
    await flushPromises()
    expect(page.props('deleting')).toBe('v1')
    expect(page.props('dialogError')).toMatch(/does not exist/)
  })
})

const repo = { ...repoInfo, owner: 'acme', name: 'game' }

// What the server resolves `ref` to: v1 and v2 are tags, anything else the branch.
function readRef(url: string) {
  const name = new URLSearchParams(url.split('?')[1]).get('ref') ?? 'main'
  if (name === 'nope') return null
  const kind = name.startsWith('v') ? 'tag' : 'branch'
  return { kind, name, commit: 'c'.repeat(40) }
}

function stubServer(calls: string[] = []) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      calls.push(url)
      const [path] = url.split('?')
      const at = readRef(url)
      const reads = ['tree', 'summary', 'history', 'history/authors']
      if (reads.some((r) => path === `/v1/repos/acme/game/${r}`) && !at)
        return json({ code: 'ref_not_found', message: 'x' }, 404)
      if (path === '/v1/session')
        return json({ user: 'bob', csrf_token: 't', expires_at: '2030-01-01T00:00:00Z' })
      if (path === '/v1/setup') return json({ initialised: true })
      if (path === '/v1/me') return json({ user: 'bob', admin: false })
      if (path === '/v1/server') return json({ version: '0', revision: 'x' })
      if (path === '/v1/repos/acme/game') return json(repo)
      if (path === '/v1/repos/acme/game/me')
        return json({ permissions: ['read', 'checkin', 'lock'] })
      if (path === '/v1/repos/acme/game/branches')
        return json({ branches: [branch('main', true), branch('feature')], next_after: null })
      if (path === '/v1/repos/acme/game/tags') return json([tag('v1'), tag('v2')])
      if (path === '/v1/repos/acme/game/tree') return json({ ...rootListing, ref: at })
      if (path === '/v1/repos/acme/game/summary') return json({ ...summary, ref: at })
      if (path === '/v1/repos/acme/game/history/authors') return json({ authors: [], ref: at })
      if (path === '/v1/repos/acme/game/history')
        return json({ revisions: [], next_cursor: null, ref: at })
      if (path === '/v1/orgs/acme') return json({ code: 'org_not_found' }, 404)
      if (path.startsWith('/v1/owners/')) return json({ frozen: false })
      return json({ code: 'not_found', message: 'x' }, 404)
    }),
  )
}

async function openApp(path: string) {
  const calls: string[] = []
  stubServer(calls)
  const router = makeRouter(createMemoryHistory())
  await router.push(path)
  await router.isReady()
  const { default: App } = await import('../src/App.vue')
  const w = mount(App, { global: { plugins: [router] } })
  await flushPromises()
  await flushPromises()
  return { w, router, calls }
}

const reads = (calls: string[], p: string) =>
  calls.filter((c) => c.split('?')[0] === `/v1/repos/acme/game/${p}`)

const tagOptions = [
  { name: 'v1', createdAt: '2026-11-01T09:00:00Z' },
  { name: 'v2', createdAt: '2026-11-01T09:00:00Z' },
]

describe('tags in the pickers', () => {
  it('gives the landing toolbar the tag count, link and picker tags', async () => {
    const landing = (await openApp('/acme/game')).w.findComponent(PynRepoLanding)
    expect(landing.props('tags')).toEqual(tagOptions)
    expect(landing.props('tagCount')).toBe(2)
    expect(landing.props('tagsHref')).toBe('/acme/game/tags')
    expect(landing.props('tagsLoading')).toBe(false)
  })

  it('passes the tags to the file view and history pickers', async () => {
    for (const [path, view] of [
      ['/acme/game/blob/a.txt', PynFileView],
      ['/acme/game/history', PynHistory],
    ] as const) {
      const c = (await openApp(path)).w.findComponent(view)
      expect(c.props('tags')).toEqual(tagOptions)
      expect(c.props('tagsHref')).toBe('/acme/game/tags')
    }
  })

  it('browses a chosen tag in place and switches branches as before', async () => {
    const { w, router, calls } = await openApp('/acme/game/history')
    w.findComponent(PynBranchPicker).vm.$emit('select', 'feature', 'branch')
    await flushPromises()
    expect(router.currentRoute.value.query.branch).toBe('feature')
    expect(w.findComponent(PynHistory).props('currentKind')).toBe('branch')
    w.findComponent(PynBranchPicker).vm.$emit('select', 'v1', 'tag')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/acme/game/history')
    expect(router.currentRoute.value.query).toEqual({ branch: 'v1' })
    expect(reads(calls, 'history').pop()).toContain('ref=v1')
    expect(w.findComponent(PynHistory).props('currentKind')).toBe('tag')
    expect(w.findComponent(PynHistory).props('newBranchButton')).toBe(false)
  })
})

describe('browsing at a tag', () => {
  it('reads the landing at the tag and names it as a tag', async () => {
    const { w, calls } = await openApp('/acme/game?branch=v1')
    expect(reads(calls, 'tree').every((c) => c.includes('ref=v1'))).toBe(true)
    expect(reads(calls, 'summary').every((c) => c.includes('ref=v1'))).toBe(true)
    const landing = w.findComponent(PynRepoLanding)
    expect(landing.props('currentKind')).toBe('tag')
    expect(w.findComponent(PynBranchPicker).props('current')).toBe('v1')
  })

  it('accepts the ref under ?ref= as well', async () => {
    const { w, calls } = await openApp('/acme/game/history?ref=v2')
    expect(reads(calls, 'history').pop()).toContain('ref=v2')
    expect(w.findComponent(PynHistory).props('currentKind')).toBe('tag')
  })

  it('hides locking and branching on a file at a tag, not on a branch', async () => {
    const atTag = (await openApp('/acme/game/blob/a.txt?branch=v1')).w.findComponent(PynFileView)
    expect(atTag.props('currentKind')).toBe('tag')
    expect(atTag.props('lockable')).toBe(false)
    expect(atTag.props('creatable')).toBe(false)
    expect(atTag.props('newBranchButton')).toBe(false)
    const onBranch = (await openApp('/acme/game/blob/a.txt?branch=feature')).w.findComponent(
      PynFileView,
    )
    expect(onBranch.props('currentKind')).toBe('branch')
    expect(onBranch.props('lockable')).toBe(true)
    expect(onBranch.props('creatable')).toBe(true)
    expect(onBranch.props('newBranchButton')).toBe(true)
  })

  it('reads content at the tag for the raw and download links', async () => {
    const { w } = await openApp('/acme/game/blob/Game.uproject?branch=v1')
    const links = w.findAll('a[href*="/content"]').map((a) => a.attributes('href'))
    expect(links.length).toBeGreaterThan(0)
    expect(links.every((h) => h?.includes('ref=v1'))).toBe(true)
  })

  it('shows the not-found state for a ref the server cannot find', async () => {
    const { w } = await openApp('/acme/game?branch=nope')
    expect(w.find('[data-unknown-branch]').text()).toContain('no branch, tag or commit named nope')
    expect(w.findComponent(PynRepoLanding).exists()).toBe(false)
  })
})
