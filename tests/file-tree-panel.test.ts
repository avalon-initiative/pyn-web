import { PynFileView, ancestorFolders } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { toggled } from '../src/state/file-tree.state'
import { repoKey, sessionKey } from '../src/state/context.state'
import { REFRESH_MS } from '../src/state/refresh.state'
import RepoBlobView from '../src/views/RepoBlobView.vue'
import { jsonLater as json, stubFetch } from './helpers/http'

const rev = (path: string) => ({
  id: 1,
  path,
  author: 'bob',
  commit: 'a'.repeat(40),
  file_mode: '100644',
  hash: 'b'.repeat(64),
  hash_version: 1,
  message: 'm',
  content: 'c0ffee',
  created_at: '2026-10-01T00:00:00Z',
})
const file = (path: string) => ({
  name: path.split('/').pop(),
  path,
  kind: 'file',
  mode: 'shared',
  last_change: rev(path),
})
const folder = (path: string) => ({
  name: path.split('/').pop(),
  path,
  kind: 'folder',
  mode: 'shared',
})
const listings: Record<string, unknown[]> = {
  '': [folder('src'), folder('docs'), file('README.md')],
  src: [folder('src/deep'), file('src/a.ts')],
  'src/deep': [file('src/deep/b.ts')],
  docs: [file('docs/c.md')],
}
const mounted: { unmount: () => void }[] = []

async function open(
  url: string,
  permissions = ['read', 'checkin'],
  extra?: (url: string) => Promise<Response> | undefined,
) {
  const calls: { url: string; method?: string; body?: string }[] = []
  stubFetch((u: string, init?: RequestInit) => {
    calls.push({ url: u, method: init?.method, body: init?.body as string | undefined })
    const reply = extra?.(u)
    if (reply) return reply
    if (u.includes('/tree')) {
      const folderPath = new URL(u, 'http://x').searchParams.get('path') ?? ''
      return json({ path: folderPath, entries: listings[folderPath] ?? [] })
    }
    if (u.includes('/policy')) return json({ paths: [] })
    if (u.includes('/content')) return Promise.resolve(new Response('hello'))
    if (u.endsWith('/branches')) return json({ name: 'feature', default: false })
    return json({})
  })
  const selectBranch = vi.fn()
  const reloadBranches = vi.fn(() => Promise.resolve())
  const router = makeRouter(createMemoryHistory())
  await router.push(url)
  const target = ref({ owner: 'acme', name: 'game' })
  const w = mount(RepoBlobView, {
    global: {
      plugins: [router],
      provide: {
        [repoKey as symbol]: {
          target,
          repo: ref(null),
          locks: ref(null),
          permissions: ref(permissions),
          frozen: ref(false),
          branches: ref([{ name: 'main', isDefault: true }]),
          selectBranch,
          reloadBranches,
        },
        [sessionKey as symbol]: { user: ref('alice'), admin: ref(false) },
      },
    },
  })
  mounted.push(w)
  await flushPromises()
  return { w, calls, router, selectBranch, reloadBranches, target }
}

afterEach(() => {
  mounted.splice(0).forEach((w) => w.unmount())
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('file tree helpers', () => {
  it('lists the folders above a path and toggles one', () => {
    expect(ancestorFolders('a/b/c.ts')).toEqual(['a', 'a/b'])
    expect(ancestorFolders('c.ts')).toEqual([])
    expect(toggled(['a'], 'b')).toEqual(['a', 'b'])
    expect(toggled(['a', 'b'], 'a')).toEqual(['b'])
  })
})

describe('file view tree panel', () => {
  it('loads the root and the folders above the open file, expanded', async () => {
    const { w } = await open('/acme/game/blob/src/deep/b.ts')
    const view = w.findComponent(PynFileView)
    expect(view.props('expanded')).toEqual(['src', 'src/deep'])
    expect(
      view
        .props('tree')!
        .map((e: { path: string }) => e.path)
        .sort(),
    ).toEqual(['README.md', 'docs', 'src', 'src/a.ts', 'src/deep', 'src/deep/b.ts'])
  })

  it('fetches a folder on its first expansion and keeps it on collapse', async () => {
    const { w, calls } = await open('/acme/game/blob/README.md')
    const view = w.findComponent(PynFileView)
    view.vm.$emit('toggleFolder', 'docs')
    await flushPromises()
    expect(view.props('expanded')).toContain('docs')
    expect(view.props('tree')!.some((e: { path: string }) => e.path === 'docs/c.md')).toBe(true)
    const fetched = calls.filter((c) => c.url.includes('path=docs')).length
    view.vm.$emit('toggleFolder', 'docs')
    view.vm.$emit('toggleFolder', 'docs')
    await flushPromises()
    expect(calls.filter((c) => c.url.includes('path=docs')).length).toBe(fetched)
  })

  it('leaves the branch unset on the default branch', async () => {
    const { w } = await open('/acme/game/blob/README.md')
    expect(w.findComponent(PynFileView).props('branch')).toBeUndefined()
    expect(
      (await open('/acme/game/blob/README.md?branch=dev')).w
        .findComponent(PynFileView)
        .props('branch'),
    ).toBe('dev')
  })

  it('opens a file from the panel on the current branch', async () => {
    const { w, router } = await open('/acme/game/blob/README.md?branch=feature')
    w.findComponent(PynFileView).vm.$emit('open', 'src/a.ts')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/acme/game/blob/src/a.ts?branch=feature')
  })

  it('switches branch and creates one from the current branch', async () => {
    const { w, calls, selectBranch, reloadBranches } = await open('/acme/game/blob/README.md')
    const view = w.findComponent(PynFileView)
    expect(view.props('creatable')).toBe(true)
    view.vm.$emit('selectBranch', 'main', 'branch')
    expect(selectBranch).toHaveBeenCalledWith('main', 'branch')
    view.vm.$emit('createBranch', 'feature')
    await flushPromises()
    const post = calls.find((c) => c.method === 'POST')
    expect(post!.url).toBe('/v1/repos/acme/game/branches')
    expect(JSON.parse(post!.body!)).toEqual({ name: 'feature' })
    expect(reloadBranches).toHaveBeenCalled()
    expect(selectBranch).toHaveBeenLastCalledWith('feature')
  })

  it('does not offer branch creation without the checkin permission', async () => {
    const { w } = await open('/acme/game/blob/README.md', ['read'])
    expect(w.findComponent(PynFileView).props('creatable')).toBe(false)
  })
})

describe('file view refresh', () => {
  const trees = (calls: { url: string }[]) =>
    calls
      .filter((c) => c.url.includes('/tree'))
      .map((c) => new URL(c.url, 'http://x').searchParams.get('path') ?? '')
  const policies = (calls: { url: string }[]) => calls.filter((c) => c.url.includes('/policy'))

  it('rereads only the open file folder on a tick and the policy only on a path change', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const { w, calls, router } = await open('/acme/game/blob/src/deep/b.ts')
    w.findComponent(PynFileView).vm.$emit('toggleFolder', 'docs')
    await flushPromises()
    expect(policies(calls)).toHaveLength(1)
    calls.length = 0
    await vi.advanceTimersByTimeAsync(REFRESH_MS)
    await flushPromises()
    expect(trees(calls)).toEqual(['src/deep'])
    expect(policies(calls)).toHaveLength(0)
    calls.length = 0
    await router.push('/acme/game/blob/src/a.ts')
    await flushPromises()
    expect(trees(calls)).toEqual(['src'])
    expect(policies(calls)).toHaveLength(1)
  })

  it('rereads a shared file whose last commit moved without a new revision', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    let last = 'a'.repeat(40)
    const { calls } = await open('/acme/game/blob/src/a.ts', ['read'], (u) =>
      u.includes('/tree')
        ? json({ path: 'src', entries: [{ ...file('src/a.ts'), last_commit: last }] })
        : undefined,
    )
    const reads = () => calls.filter((c) => c.url.includes('/content')).length
    expect(reads()).toBe(1)
    await vi.advanceTimersByTimeAsync(REFRESH_MS)
    await flushPromises()
    expect(reads()).toBe(1)
    last = 'd'.repeat(40)
    await vi.advanceTimersByTimeAsync(REFRESH_MS)
    await flushPromises()
    expect(reads()).toBe(2)
  })

  it('makes no request while the tab is hidden', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const { calls } = await open('/acme/game/blob/src/a.ts')
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    try {
      document.dispatchEvent(new Event('visibilitychange'))
      calls.length = 0
      await vi.advanceTimersByTimeAsync(4 * REFRESH_MS)
      expect(calls).toHaveLength(0)
    } finally {
      delete (document as { visibilityState?: unknown }).visibilityState
    }
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(trees(calls)).toEqual(['src'])
  })
})

describe('file view search', () => {
  const rows = (...paths: string[]) => ({
    entries: paths.map((path) => ({ path, mode: 'shared', revision: 1 })),
    next_after: null,
  })
  const listed = (calls: { url: string }[]) => calls.filter((c) => c.url.includes('/files'))
  const held = () => {
    const answers: ((r: Response) => void)[] = []
    const reply = (u: string) =>
      u.includes('/files') ? new Promise<Response>((done) => answers.push(done)) : undefined
    return { answers, reply }
  }
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

  it('reads every file once, on the first search, without paths that have no revision', async () => {
    const { answers, reply } = held()
    const { w, calls } = await open('/acme/game/blob/README.md?branch=dev', undefined, reply)
    const view = w.findComponent(PynFileView)
    expect(listed(calls)).toHaveLength(0)
    view.vm.$emit('search', '')
    view.vm.$emit('search', 'a')
    await nextTick()
    expect(view.props('filesLoading')).toBe(true)
    view.vm.$emit('search', 'ab')
    await flushPromises()
    expect(view.props('files')).toBeUndefined()
    const body = rows('src/deep/b.ts')
    body.entries.push({ path: 'locked.bin', mode: 'exclusive', revision: null as never })
    answers[0]!(answer(body))
    await flushPromises()
    expect(view.props('files')).toEqual(['src/deep/b.ts'])
    expect(view.props('filesLoading')).toBe(false)
    view.vm.$emit('search', 'abc')
    await flushPromises()
    expect(listed(calls).map((c) => c.url)).toEqual([
      '/v1/repos/acme/game/files?ref=dev&limit=1000',
    ])
  })

  it('drops the list and a late answer on a branch or repository change', async () => {
    const { answers, reply } = held()
    const { w, router, target } = await open('/acme/game/blob/README.md', undefined, reply)
    const view = w.findComponent(PynFileView)
    view.vm.$emit('search', 'a')
    await flushPromises()
    await router.push('/acme/game/blob/README.md?branch=dev')
    await flushPromises()
    expect(view.props('filesLoading')).toBe(false)
    view.vm.$emit('search', 'a')
    await flushPromises()
    answers[1]!(answer(rows('dev.ts')))
    await flushPromises()
    answers[0]!(answer(rows('old.ts')))
    await flushPromises()
    expect(view.props('files')).toEqual(['dev.ts'])
    target.value = { owner: 'acme', name: 'other' }
    await flushPromises()
    expect(view.props('files')).toBeUndefined()
  })

  it('searches the new branch when the panel still holds a query', async () => {
    const reply = (u: string) =>
      u.includes('/files')
        ? Promise.resolve(answer(rows(u.includes('ref=dev') ? 'dev.ts' : 'main.ts')))
        : undefined
    const { w, router } = await open('/acme/game/blob/README.md', undefined, reply)
    await w.find('input[type="search"]').setValue('ts')
    await flushPromises()
    const view = w.findComponent(PynFileView)
    expect(view.props('files')).toEqual(['main.ts'])
    await router.push('/acme/game/blob/README.md?branch=dev')
    await flushPromises()
    expect(view.props('files')).toEqual(['dev.ts'])
  })

  it('reports a failed read and retries on the next search', async () => {
    const { answers, reply } = held()
    const { w } = await open('/acme/game/blob/README.md', undefined, reply)
    const view = w.findComponent(PynFileView)
    view.vm.$emit('search', 'a')
    await flushPromises()
    answers[0]!(answer({ code: 'internal', message: 'broke' }, 500))
    await flushPromises()
    expect(view.props('filesError')).toContain('broke')
    expect(view.props('files')).toBeUndefined()
    view.vm.$emit('search', 'ab')
    await flushPromises()
    answers[1]!(answer(rows('ab.ts')))
    await flushPromises()
    expect(view.props('filesError')).toBeUndefined()
    expect(view.props('files')).toEqual(['ab.ts'])
  })
})
