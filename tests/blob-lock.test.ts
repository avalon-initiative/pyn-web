import { PynFileView, PynViewError, PynViewNotice } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { takeOver } from '../src/api/repos'
import { makeRouter } from '../src/router'
import { repoKey, sessionKey } from '../src/state/context.state'
import { resetTopBar, useTopBar } from '../src/state/top-bar.state'
import RepoBlobView from '../src/views/RepoBlobView.vue'
import { jsonLater as json, stubFetch } from './helpers/http'

const entry = {
  name: 'a.bin',
  path: 'a.bin',
  kind: 'file',
  mode: 'exclusive',
  last_change: {
    id: 7,
    path: 'a.bin',
    author: 'bob',
    commit: 'a'.repeat(40),
    file_mode: '100644',
    hash: 'b'.repeat(64),
    hash_version: 1,
    message: 'm',
    content: 'c0ffee',
    created_at: '2026-10-01T00:00:00Z',
  },
}

async function open(
  permissions: string[],
  frozen = false,
  at = '/acme/game/blob/a.bin',
  lockReply: () => Promise<Response> = () => json({ path: 'a.bin', owner: 'alice' }),
  shared: {
    repo?: unknown
    locks?: unknown[] | null
    live?: unknown[]
    tag?: boolean
    entry?: unknown
    releaseReply?: () => Promise<Response>
    renewReply?: () => Promise<Response>
  } = {},
) {
  const calls: { url: string; body?: string }[] = []
  stubFetch((url: string, init?: RequestInit) => {
    calls.push({ url, body: init?.body as string | undefined })
    if (url.includes('/tree')) return json({ path: '', entries: [shared.entry ?? entry] })
    if (url.includes('/policy')) return json({ paths: [] })
    if (url.includes('/content')) return Promise.resolve(new Response(new Uint8Array([1])))
    if (url.endsWith('/checkout')) return lockReply()
    if (url.endsWith('/renew'))
      return shared.renewReply?.() ?? json({ renewed: [{ path: 'a.bin' }], at_limit: [] })
    if (url.endsWith('/release'))
      return shared.releaseReply?.() ?? Promise.resolve(new Response(null, { status: 204 }))
    if (url.endsWith('/me/locks/summary'))
      return json({ held: (shared.live ?? []).length, expiring_within_hour: 0 })
    if (url.endsWith('/locks/summary')) return json({ live: (shared.live ?? []).length })
    if (url.includes('/locks?path='))
      return json({
        locks: (shared.live ?? []).filter((l) =>
          url.includes(`path=${(l as { path: string }).path}&`),
        ),
        next_after: null,
      })
    return json({})
  })
  const router = makeRouter(createMemoryHistory())
  await router.push(at)
  const w = mount(RepoBlobView, {
    global: {
      plugins: [router],
      provide: {
        [repoKey as symbol]: {
          target: ref({ owner: 'acme', name: 'game' }),
          repo: ref(shared.repo ?? null),
          locks: ref(shared.locks ?? null),
          lockCount: ref(undefined),
          permissions: ref(permissions),
          frozen: ref(frozen),
          viewing: shared.tag
            ? { kind: ref('tag'), onBranch: ref(false), see: () => {}, fail: () => false }
            : undefined,
        },
        [sessionKey as symbol]: { user: ref('alice'), admin: ref(false) },
      },
    },
  })
  await flushPromises()
  return { w, calls }
}

afterEach(() => vi.unstubAllGlobals())

describe('file view locking', () => {
  it('offers Lock with the lock permission and checks the file out at its commit', async () => {
    const { w, calls } = await open(['read', 'lock'])
    const view = w.findComponent(PynFileView)
    expect(view.props('lockable')).toBe(true)
    view.vm.$emit('lock')
    await flushPromises()
    const post = calls.find((c) => c.url.endsWith('/checkout'))
    expect(JSON.parse(post!.body!)).toEqual({ path: 'a.bin', base_commit: 'a'.repeat(40) })
  })

  it('takes a lock over from the own agent in one checkout', async () => {
    const { w, calls } = await open(['read', 'lock'])
    const view = w.findComponent(PynFileView)
    expect(view.props('takeable')).toBe(true)
    view.vm.$emit('takeOver')
    await flushPromises()
    const post = calls.find((c) => c.url.endsWith('/checkout'))
    expect(JSON.parse(post!.body!)).toMatchObject({ path: 'a.bin', take_over: true })
  })

  const unnumbered = { ...entry, last_change: undefined, last_commit: 'd'.repeat(40) }

  it('bases a lock on the last commit of a file with no revision', async () => {
    const { w, calls } = await open(['read', 'lock'], false, undefined, undefined, {
      entry: unnumbered,
    })
    w.findComponent(PynFileView).vm.$emit('lock')
    await flushPromises()
    const post = calls.find((c) => c.url.endsWith('/checkout'))
    expect(JSON.parse(post!.body!)).toEqual({ path: 'a.bin', base_commit: 'd'.repeat(40) })
  })

  it.each([
    ['its revision', { ...entry, last_commit: 'd'.repeat(40) }, 'a'.repeat(40)],
    ['the last commit when it has no revision', unnumbered, 'd'.repeat(40)],
  ])('takes over from the own agent with a base from %s', async (_, held, base) => {
    let body: unknown
    stubFetch((url: string, init?: RequestInit) => {
      if (url.includes('/tree')) return json({ path: '', entries: [held] })
      body = JSON.parse(init!.body as string)
      return json({ path: 'a.bin', owner: 'alice' })
    })
    await takeOver({ owner: 'acme', name: 'game' }, 'a.bin')
    expect(body).toEqual({ path: 'a.bin', base_commit: base, take_over: true })
  })

  it('locks on the viewed branch', async () => {
    const { w, calls } = await open(['read', 'lock'], false, '/acme/game/blob/a.bin?branch=dev')
    w.findComponent(PynFileView).vm.$emit('lock')
    await flushPromises()
    const post = calls.find((c) => c.url.endsWith('/checkout'))
    expect(JSON.parse(post!.body!)).toEqual({
      path: 'a.bin',
      base_commit: 'a'.repeat(40),
      branch: 'dev',
    })
  })

  it.each([
    [409, 'stale_base', 'The file changed since this copy was loaded.'],
    [404, 'commit_not_found', 'No commit matches that id.'],
    [400, 'ambiguous_commit', 'That id matches several commits.'],
  ])('shows a %i %s from the lock and reloads the file', async (status, code, message) => {
    const reply = () => Promise.resolve(new Response(JSON.stringify({ code, message }), { status }))
    const { w, calls } = await open(['read', 'lock'], false, undefined, reply)
    const before = calls.filter((c) => c.url.includes('/tree')).length
    w.findComponent(PynFileView).vm.$emit('lock')
    await flushPromises()
    expect(w.findComponent(PynViewError).text()).toBe(message)
    expect(calls.filter((c) => c.url.includes('/tree')).length).toBeGreaterThan(before)
  })

  it('is not lockable without the permission or when the owner is frozen', async () => {
    expect((await open(['read'])).w.findComponent(PynFileView).props('lockable')).toBe(false)
    expect(
      (await open(['read', 'lock'], true)).w.findComponent(PynFileView).props('lockable'),
    ).toBe(false)
  })

  it("passes the viewer's live locks against the limit and rereads them after locking", async () => {
    const held = (path: string, owner: string, expires_at: string) => ({ path, owner, expires_at })
    const { w, calls } = await open(['read', 'lock'], false, undefined, undefined, {
      repo: { max_locks_per_user: 2 },
      locks: [
        held('b.bin', 'alice', '2099-01-01T00:00:00Z'),
        held('old.bin', 'alice', '2000-01-01T00:00:00Z'),
        held('c.bin', 'bob', '2099-01-01T00:00:00Z'),
      ],
      live: [
        held('a.bin', 'alice', '2099-01-01T00:00:00Z'),
        held('b.bin', 'alice', '2099-01-01T00:00:00Z'),
      ],
    })
    const view = w.findComponent(PynFileView)
    expect(view.props('lockLimit')).toEqual({
      limit: 2,
      held: [{ path: 'b.bin', href: '/acme/game/blob/b.bin' }],
      locksHref: '/acme/game/locks?view=mine',
    })
    view.vm.$emit('lock')
    await flushPromises()
    expect(calls.some((c) => c.url.includes('/locks?path=a.bin'))).toBe(true)
    expect(calls.every((c) => !c.url.endsWith('/locks'))).toBe(true)
    expect(view.props('lockLimit')?.held.map((h: { path: string }) => h.path)).toEqual([
      'b.bin',
      'a.bin',
    ])
  })

  it('passes no lock limit before the locks are read', async () => {
    const { w } = await open(['read', 'lock'], false, undefined, undefined, {
      repo: { max_locks_per_user: 2 },
    })
    expect(w.findComponent(PynFileView).props('lockLimit')).toBeUndefined()
  })
})

describe('file view releasing', () => {
  const mine = { path: 'a.bin', owner: 'alice', expires_at: '2099-01-01T00:00:00Z' }
  const releasable = async (...args: Parameters<typeof open>) =>
    (await open(...args)).w.findComponent(PynFileView).props('releasable')

  it('is releasable only on a branch, with the lock permission, frozen or not', async () => {
    expect(await releasable(['read', 'lock'])).toBe(true)
    expect(await releasable(['read'])).toBe(false)
    expect(await releasable(['read', 'lock'], true)).toBe(true)
    expect(await releasable(['read', 'lock'], false, undefined, undefined, { tag: true })).toBe(
      false,
    )
  })

  it('updates the top bar count after locking and releasing', async () => {
    resetTopBar()
    const live = [mine]
    const { w } = await open(['read', 'lock'], false, undefined, undefined, { live })
    const { locksHeld } = useTopBar()
    w.findComponent(PynFileView).vm.$emit('lock')
    await flushPromises()
    expect(locksHeld.value).toBe(1)
    live.length = 0
    w.findComponent(PynFileView).vm.$emit('release')
    await flushPromises()
    expect(locksHeld.value).toBe(0)
  })

  it('releases the file, then rereads it and its lock', async () => {
    const { w, calls } = await open(['read', 'lock'], false, undefined, undefined, {
      repo: { max_locks_per_user: 2 },
      locks: [mine],
    })
    expect(w.findComponent(PynFileView).props('lockLimit')?.held).toHaveLength(1)
    const before = calls.length
    w.findComponent(PynFileView).vm.$emit('release')
    await flushPromises()
    const after = calls.slice(before)
    expect(JSON.parse(after.find((c) => c.url.endsWith('/release'))!.body!)).toEqual({
      path: 'a.bin',
    })
    expect(after.some((c) => c.url.includes('/tree'))).toBe(true)
    expect(after.some((c) => c.url.includes('/locks?path=a.bin'))).toBe(true)
    expect(w.findComponent(PynFileView).props('lockLimit')?.held).toEqual([])
  })

  it('renews the lock, rereads it, and shows a refusal or the lease limit', async () => {
    const { w, calls } = await open(['read', 'lock'], false, undefined, undefined, {
      locks: [mine],
    })
    expect(w.findComponent(PynFileView).props('renewable')).toBe(true)
    const before = calls.length
    w.findComponent(PynFileView).vm.$emit('renew')
    await flushPromises()
    const after = calls.slice(before)
    expect(JSON.parse(after.find((c) => c.url.endsWith('/renew'))!.body!)).toEqual({
      paths: ['a.bin'],
    })
    expect(after.some((c) => c.url.includes('/locks?path=a.bin'))).toBe(true)
    expect(w.findComponent(PynViewError).exists()).toBe(false)

    const message = 'You do not hold this lock.'
    const refused = await open(['read', 'lock'], false, undefined, undefined, {
      renewReply: () =>
        Promise.resolve(
          new Response(JSON.stringify({ code: 'not_lock_holder', message }), { status: 403 }),
        ),
    })
    refused.w.findComponent(PynFileView).vm.$emit('renew')
    await flushPromises()
    expect(refused.w.findComponent(PynViewError).text()).toBe(message)
  })

  it('shows a refused release and reloads the file', async () => {
    const message = 'You do not hold this lock.'
    const { w, calls } = await open(['read', 'lock'], false, undefined, undefined, {
      releaseReply: () =>
        Promise.resolve(
          new Response(JSON.stringify({ code: 'not_lock_holder', message }), { status: 403 }),
        ),
    })
    const before = calls.filter((c) => c.url.includes('/tree')).length
    w.findComponent(PynFileView).vm.$emit('release')
    await flushPromises()
    expect(w.findComponent(PynViewError).text()).toBe(message)
    expect(calls.filter((c) => c.url.includes('/tree')).length).toBeGreaterThan(before)
  })
})

describe('unmerged changes on another branch', () => {
  const change = {
    branch: 'feature/sky',
    revision: 3,
    author: 'dave',
    at: '2020-01-02T12:00:00Z',
  }
  const taken = () => json({ path: 'a.bin', owner: 'alice', unmerged_changes: [change] })
  const notice = (w: Awaited<ReturnType<typeof open>>['w']) => w.findComponent(PynViewNotice)

  it('says who changed the file where, and goes with the lock', async () => {
    const { w } = await open(['read', 'lock'], false, undefined, taken)
    expect(notice(w).exists()).toBe(false)
    w.findComponent(PynFileView).vm.$emit('lock')
    await flushPromises()
    expect(notice(w).text()).toContain('feature/sky has an unmerged change to this file by dave (')
    expect(notice(w).text()).toContain('2020')
    expect(notice(w).get('[role="status"]').text()).toContain('warning only')
    w.findComponent(PynFileView).vm.$emit('release')
    await flushPromises()
    expect(notice(w).exists()).toBe(false)
  })

  it('can be closed', async () => {
    const { w } = await open(['read', 'lock'], false, undefined, taken)
    w.findComponent(PynFileView).vm.$emit('lock')
    await flushPromises()
    notice(w).vm.$emit('dismiss')
    await flushPromises()
    expect(notice(w).exists()).toBe(false)
  })

  it('stays away when the server names no branch', async () => {
    const { w } = await open(['read', 'lock'])
    w.findComponent(PynFileView).vm.$emit('lock')
    await flushPromises()
    expect(notice(w).exists()).toBe(false)
  })
})
