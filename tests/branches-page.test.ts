import { pullForBranch } from '../src/state/branch-pulls.state'
import { PynBranchDialog, PynBranchesPage } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { repoKey, sessionKey } from '../src/state/context.state'
import RepoBranchesView from '../src/views/RepoBranchesView.vue'
import { jsonLater as json, stubFetch } from './helpers/http'

const branch = (name: string, def = false, extra: Record<string, unknown> = {}) => ({
  name,
  default: def,
  commit: 'a'.repeat(40),
  created_at: '2026-10-01T09:00:00Z',
  created_by: 'bob',
  updated_at: '2026-10-02T09:00:00Z',
  updated_by: 'bob',
  ahead: 0,
  behind: 0,
  counts_capped: false,
  yours: false,
  active: true,
  stale: false,
  ...extra,
})

async function open(
  opts: {
    permissions?: string[]
    frozen?: boolean
    url?: string
    deleteReply?: Response[]
    postReply?: Promise<Response>[]
    gateListAfterPost?: Promise<void>
    user?: string
    list?: unknown[]
    pulls?: unknown[]
  } = {},
) {
  const calls: { url: string; method: string; body?: string }[] = []
  let posted = false
  const replies = [...(opts.deleteReply ?? [new Response(null, { status: 204 })])]
  stubFetch((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    calls.push({ url, method, body: init?.body as string | undefined })
    if (method === 'PATCH') return json(branch('feature/y'))
    if (method === 'DELETE') return Promise.resolve(replies.shift()!)
    if (method === 'POST') posted = true
    if (method === 'POST') return opts.postReply?.shift() ?? json(branch('new'))
    if (posted && opts.gateListAfterPost && url.includes('/branches'))
      return opts.gateListAfterPost.then(() =>
        json({ branches: [branch('main', true), branch('topic')], next_after: null }),
      )
    if (url.includes('/pulls'))
      return json({ pulls: opts.pulls ?? [], next_before: null, total: opts.pulls?.length ?? 0 })
    return json({
      branches: opts.list ?? [branch('main', true), branch('feature/x')],
      next_after: null,
    })
  })
  const reloadBranches = vi.fn(() => Promise.resolve())
  const router = makeRouter(createMemoryHistory())
  await router.push(opts.url ?? '/acme/game/branches')
  const w = mount(RepoBranchesView, {
    global: {
      plugins: [router],
      provide: {
        [sessionKey as symbol]: { user: ref(opts.user ?? 'ann'), admin: ref(false) },
        [repoKey as symbol]: {
          target: ref({ owner: 'acme', name: 'game' }),
          permissions: ref(opts.permissions ?? ['read', 'checkin']),
          frozen: ref(opts.frozen ?? false),
          reloadBranches,
        },
      },
    },
  })
  await flushPromises()
  return { w, calls, reloadBranches }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('branches page', () => {
  it('links the views and picks the view from the address', async () => {
    const page = (await open({ url: '/acme/game/branches?view=all' })).w.findComponent(
      PynBranchesPage,
    )
    expect(page.props('view')).toBe('all')
    expect(page.props('hrefs')).toEqual({
      branches: '/acme/game/branches',
      yours: '/acme/game/branches?view=yours',
      active: '/acme/game/branches?view=active',
      stale: '/acme/game/branches?view=stale',
      all: '/acme/game/branches?view=all',
    })
    const stale = (await open({ url: '/acme/game/branches?view=stale' })).w
    expect(stale.findComponent(PynBranchesPage).props('view')).toBe('stale')
  })

  it('fills the views, author and counts from the one list call and one pulls call', async () => {
    const { w, calls } = await open({
      list: [
        branch('main', true),
        branch('mine', false, { yours: true, ahead: 2, behind: 1000, counts_capped: true }),
        branch('old', false, { active: false, stale: true, updated_by: null }),
      ],
    })
    expect(calls.map((c) => c.url)).toEqual([
      '/v1/repos/acme/game/branches',
      '/v1/repos/acme/game/pulls?limit=100',
    ])
    const page = w.findComponent(PynBranchesPage)
    expect(page.props('yours')).toEqual(['mine'])
    expect(page.props('active')).toEqual(['main', 'mine'])
    expect(page.props('stale')).toEqual(['old'])
    const rows = page.props('branches')
    expect(rows[0]).not.toHaveProperty('ahead')
    expect(rows[1]).toMatchObject({
      ahead: 2,
      behind: 1000,
      countsCapped: true,
      updatedBy: { username: 'bob' },
    })
    expect(rows[2].updatedBy).toBeUndefined()
  })

  it('shows the newest pull request of each branch from one pulls request', async () => {
    const pull = (number: number, head: string, state: string, draft = false) => ({
      number,
      head,
      state,
      draft,
    })
    const { w, calls } = await open({
      pulls: [
        pull(5, 'feature/x', 'open', true),
        pull(3, 'feature/x', 'merged'),
        pull(2, 'old', 'closed'),
      ],
      list: [branch('main', true), branch('feature/x'), branch('old'), branch('plain')],
    })
    expect(calls.filter((c) => c.url.includes('/pulls'))).toHaveLength(1)
    const rows = w.findComponent(PynBranchesPage).props('branches')
    expect(rows[0].pull).toBeUndefined()
    expect(rows[1].pull).toEqual({
      number: 5,
      state: 'open',
      draft: true,
      href: '/acme/game/pulls/5',
    })
    expect(rows[2].pull).toMatchObject({ number: 2, state: 'closed' })
    expect(rows[3].pull).toBeUndefined()
  })

  it('hides the Yours view without a sign-in', async () => {
    const page = (await open({ user: '' })).w.findComponent(PynBranchesPage)
    expect(page.props('yours')).toBeUndefined()
    expect(page.props('active')).toEqual(['main', 'feature/x'])
  })

  it('offers New branch and Delete only with checkin on an unfrozen owner', async () => {
    const writer = (await open()).w.findComponent(PynBranchesPage)
    expect(writer.props('canCreate')).toBe(true)
    expect(writer.props('canDelete')).toBe(true)
    expect(writer.props('canRename')).toBe(true)
    for (const o of [{ permissions: ['read'] }, { frozen: true }]) {
      const page = (await open(o)).w.findComponent(PynBranchesPage)
      expect(page.props('canCreate')).toBe(false)
      expect(page.props('canDelete')).toBe(false)
    }
  })

  const dialog = (w: Awaited<ReturnType<typeof open>>['w']) =>
    w.findAllComponents(PynBranchDialog).at(-1)!

  it('opens the create dialog and creates a branch from the chosen start', async () => {
    const { w, calls, reloadBranches } = await open()
    expect(dialog(w).props('open')).toBe(false)
    w.findComponent(PynBranchesPage).vm.$emit('newBranch')
    await flushPromises()
    expect(dialog(w).props('open')).toBe(true)
    expect(dialog(w).props('mode')).toBe('create')
    dialog(w).vm.$emit('create', { name: 'topic', from: 'feature/x' })
    await flushPromises()
    const post = calls.find((c) => c.method === 'POST')!
    expect(post.url).toBe('/v1/repos/acme/game/branches')
    expect(JSON.parse(post.body!)).toEqual({ name: 'topic', start: 'feature/x' })
    expect(reloadBranches).toHaveBeenCalled()
    expect(dialog(w).props('open')).toBe(false)
  })

  it('closes the dialog once the branch exists, before the list holding its name arrives', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const { w } = await open({ gateListAfterPost: gate })
    w.findComponent(PynBranchesPage).vm.$emit('newBranch')
    await flushPromises()
    dialog(w).vm.$emit('create', { name: 'topic', from: 'main' })
    await flushPromises()
    expect(dialog(w).props('open')).toBe(false)
    expect(
      dialog(w)
        .props('branches')
        .map((b: { name: string }) => b.name),
    ).not.toContain('topic')
    release()
    await flushPromises()
    expect(dialog(w).props('error')).toBeUndefined()
  })

  it('keeps the dialog open and shows the server message when create fails', async () => {
    const { w } = await open({
      postReply: [json({ code: 'branch_exists', message: 'taken' }, 409)],
    })
    w.findComponent(PynBranchesPage).vm.$emit('newBranch')
    dialog(w).vm.$emit('create', { name: 'topic', from: 'main' })
    await flushPromises()
    expect(dialog(w).props('open')).toBe(true)
    expect(dialog(w).props('error')).toBeTruthy()
  })

  it('renames through PATCH with the new name', async () => {
    const { w, calls, reloadBranches } = await open()
    const page = w.findComponent(PynBranchesPage)
    expect(page.props('canRename')).toBe(true)
    page.vm.$emit('rename', 'feature/x', 'feature/y')
    await flushPromises()
    const patch = calls.find((c) => c.method === 'PATCH')!
    expect(patch.url).toBe('/v1/repos/acme/game/branches/feature%2Fx')
    expect(JSON.parse(patch.body!)).toEqual({ name: 'feature/y' })
    expect(reloadBranches).toHaveBeenCalled()
  })

  it('deletes through the dialog', async () => {
    const { w, calls } = await open()
    w.findComponent(PynBranchesPage).vm.$emit('delete', 'feature/x')
    await flushPromises()
    expect(dialog(w).props('mode')).toBe('delete')
    expect(dialog(w).props('name')).toBe('feature/x')
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false)
    dialog(w).vm.$emit('delete', { name: 'feature/x', force: false })
    await flushPromises()
    const del = calls.find((c) => c.method === 'DELETE')!
    expect(del.url).toBe('/v1/repos/acme/game/branches/feature%2Fx')
    expect(dialog(w).props('open')).toBe(false)
  })

  it('asks for the force step when the branch is not merged, then deletes with force', async () => {
    const { w, calls } = await open({
      deleteReply: [
        new Response(JSON.stringify({ code: 'branch_not_merged', message: 'x' }), { status: 409 }),
        new Response(null, { status: 204 }),
      ],
    })
    w.findComponent(PynBranchesPage).vm.$emit('delete', 'feature/x')
    dialog(w).vm.$emit('delete', { name: 'feature/x', force: false })
    await flushPromises()
    expect(dialog(w).props('open')).toBe(true)
    expect(dialog(w).props('unmerged')).toBe(true)
    expect(dialog(w).props('error')).toBeUndefined()
    dialog(w).vm.$emit('delete', { name: 'feature/x', force: true })
    await flushPromises()
    const dels = calls.filter((c) => c.method === 'DELETE')
    expect(dels).toHaveLength(2)
    expect(dels[1].url).toContain('force=true')
    expect(dialog(w).props('open')).toBe(false)
  })
})

describe('pull requests of recreated branches', () => {
  it('keeps an open one and drops an ended one the branch has changed since', () => {
    const open = { number: 1, state: 'open', draft: false, href: '/p/1' } as const
    const merged = { ...open, state: 'merged', endedAt: '2026-12-01T00:00:00Z' } as const
    expect(pullForBranch(open, '2026-12-05T00:00:00Z')).toEqual(open)
    expect(pullForBranch(merged, '2026-11-30T00:00:00Z')).toMatchObject({ number: 1 })
    expect(pullForBranch(merged, '2026-12-05T00:00:00Z')).toBeUndefined()
  })
})
