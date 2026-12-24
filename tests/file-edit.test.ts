import {
  PynFileEditor,
  PynFileView,
  PynViewAction,
  PynViewNotice,
} from '@avalon-initiative/pyn-common-ui'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { repo as repoInfo, summary } from './fixtures/landing-data'
import { mountApp } from './helpers/app'
import { json, refuse, stubFetch } from './helpers/http'

const COMMIT = 'c'.repeat(40)
const LATER = 'd'.repeat(40)
const FUTURE = '2099-01-01T00:00:00Z'
const REPO = '/v1/repos/acme/game'
const ALL = ['read', 'checkin', 'lock']

type Call = { method: string; path: string; query: string; body?: unknown; keepalive?: boolean }
type Answer = () => Response | Promise<Response>

interface Server {
  permissions: string[]
  mode: 'shared' | 'exclusive'
  fileMode: string
  files: string[]
  revision: number | null
  /** The tree entry's own fields, when the server sends them. */
  entry: { file_mode?: string; last_commit?: string }
  bytes: Uint8Array
  locks: Record<string, unknown>[]
  approvals: number
  refKind: string
  restriction: unknown
  /** Replaces the answer to `METHOD /path`. */
  on: Record<string, Answer>
}

const text = (s: string) => new TextEncoder().encode(s)

function server(over: Partial<Server> = {}) {
  const s: Server = {
    permissions: ALL,
    mode: 'shared',
    fileMode: '100644',
    files: ['a.txt'],
    revision: 7,
    entry: {},
    bytes: text('one\n'),
    locks: [],
    approvals: 0,
    refKind: 'branch',
    restriction: null,
    on: {},
    ...over,
  }
  const calls: Call[] = []
  const entry = (path: string) => ({
    name: path.split('/').pop(),
    path,
    kind: 'file',
    mode: s.mode,
    ...s.entry,
    last_change: {
      id: s.revision,
      path,
      author: 'bob',
      commit: COMMIT,
      file_mode: s.fileMode,
      content: 'c0ffee',
      hash: 'b'.repeat(64),
      hash_version: 1,
      message: 'm',
      created_at: '2026-10-01T00:00:00Z',
    },
  })
  stubFetch((url: string, init?: RequestInit) => {
    const [path, query = ''] = url.split('?')
    const method = init?.method ?? 'GET'
    const raw = init?.body
    const body = typeof raw === 'string' ? JSON.parse(raw) : raw
    calls.push({ method, path, query, body, keepalive: init?.keepalive })
    const own = s.on[`${method} ${path}`]
    if (own) return Promise.resolve(own())
    const done = (b: unknown, status = 200) => Promise.resolve(json(b, status))
    if (path === '/v1/session')
      return done({ user: 'ann', csrf_token: 't', expires_at: '2030-01-01T00:00:00Z' })
    if (path === '/v1/setup') return done({ initialised: true })
    if (path === '/v1/me') return done({ user: 'ann', admin: false })
    if (path === '/v1/server') return done({ version: '0', revision: 'x' })
    if (path === REPO)
      return done({
        ...repoInfo,
        owner: 'acme',
        name: 'game',
        default_branch: 'main',
        restriction: s.restriction,
      })
    if (path === `${REPO}/me`) return done({ permissions: s.permissions })
    if (path === `${REPO}/branches` && method === 'GET')
      return done({
        branches: [{ name: 'main', default: true, commit: COMMIT, created_by: 'bob' }],
        next_after: null,
      })
    if (path === `${REPO}/branches`) return done({ name: body.name, default: false })
    if (path.startsWith(`${REPO}/branches/`))
      return Promise.resolve(new Response(null, { status: 204 }))
    if (path === `${REPO}/tree`) {
      const folder = new URLSearchParams(query).get('path') ?? ''
      const here = s.files.filter((f) => f.split('/').slice(0, -1).join('/') === folder)
      if (folder && !here.length) return Promise.resolve(refuse(404, 'path_not_found'))
      return done({
        path: folder,
        entries: here.map(entry),
        ref: { kind: s.refKind, name: 'main', commit: COMMIT },
      })
    }
    if (path === `${REPO}/content`) return Promise.resolve(new Response(s.bytes.slice().buffer))
    if (path === `${REPO}/summary`) return done(summary)
    if (path === `${REPO}/policy`) return done({ default_mode: 'shared', rules: [], paths: [] })
    if (path === `${REPO}/policy/preview`)
      return done({ to_shared: [], to_exclusive: ['x'], released_locks: [] })
    if (path === `${REPO}/review-rule`) return done({ required_approvals: s.approvals })
    if (path === `${REPO}/locks/summary`) return done({ live: s.locks.length })
    if (path === `${REPO}/locks`) return done({ locks: s.locks, next_after: null })
    if (path === `${REPO}/checkout`) return done({ path: body.path, owner: 'ann' })
    if (path === `${REPO}/release`) return Promise.resolve(new Response(null, { status: 204 }))
    if (path === `${REPO}/objects`) return done({ content: 'blob1' })
    if (path === `${REPO}/checkin`) return done({ id: 8 })
    if (path === `${REPO}/pulls` && method === 'POST') return done({ number: 5 })
    if (path === '/v1/orgs/acme') return done({ code: 'org_not_found' }, 404)
    if (path.startsWith('/v1/owners/')) return done({ frozen: false })
    return done({ code: 'not_found', message: 'x' }, 404)
  })
  const sent = (method: string, path: string) =>
    calls.filter((c) => c.method === method && c.path === `${REPO}/${path}`)
  return { s, calls, sent }
}

async function open(over: Partial<Server> = {}, at = '/acme/game/edit/a.txt') {
  const srv = server(over)
  const { w, router } = await mountApp(at)
  mounted.push(w)
  await flushPromises()
  const editor = () => w.findComponent(PynFileEditor)
  const type = async (value: string) => {
    editor().vm.$emit('update:text', value)
    await flushPromises()
  }
  const commit = async (target: 'direct' | 'branch' = 'direct', branch?: string) => {
    editor().vm.$emit('commit', {
      text: editor().props('text'),
      message: 'Update a.txt',
      description: 'why',
      fullMessage: 'Update a.txt\n\nwhy',
      target,
      ...(branch ? { branch } : {}),
    })
    await flushPromises()
  }
  const leave = async (to = '/acme/game/locks') => {
    await router.push(to)
    await flushPromises()
  }
  const path = () => router.currentRoute.value.fullPath
  return { ...srv, w, router, editor, type, commit, leave, path }
}

const confirm = vi.fn(() => true)
const mounted: Awaited<ReturnType<typeof mountApp>>['w'][] = []

beforeEach(() => {
  confirm.mockReset().mockReturnValue(true)
  vi.stubGlobal('confirm', confirm)
})
afterEach(async () => {
  // A left page must not answer the next test's window events.
  mounted.splice(0).forEach((w) => w.unmount())
  await flushPromises()
  sessionStorage.clear()
  vi.unstubAllGlobals()
})

describe('opening a file', () => {
  it('keeps the BOM and CRLF endings through the upload', async () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...text('one\r\ntwo\r\n')])
    const e = await open({ bytes })
    const loaded = e.editor().props('text')
    expect(loaded).toBe('﻿one\r\ntwo\r\n')
    await e.type(`${loaded}three\r\n`)
    await e.commit()
    const upload = e.sent('PUT', 'objects')[0].body as ArrayBuffer
    expect(Array.from(new Uint8Array(upload))).toEqual([...bytes, ...text('three\r\n')])
  })

  it('takes no lock on a shared file', async () => {
    const e = await open()
    expect(e.editor().props('mode')).toBe('shared')
    expect(e.sent('POST', 'checkout')).toHaveLength(0)
    await e.leave()
    expect(e.sent('POST', 'release')).toHaveLength(0)
  })

  it.each([
    ['a symbolic link', { fileMode: '120000' }, 'symbolic link'],
    ['binary content', { bytes: new Uint8Array([1, 0, 2]) }, 'not text'],
    ['invalid UTF-8', { bytes: new Uint8Array([0xff, 0xfe]) }, 'not text'],
    ['an oversized file', { bytes: new Uint8Array(1024 * 1024 + 1).fill(97) }, 'too large'],
    ['a missing file', { files: [] }, 'no file'],
  ])('refuses %s without taking the lock', async (_, over, message) => {
    const e = await open({ mode: 'exclusive', ...over })
    expect(e.editor().props('loadError')).toContain(message)
    expect(e.sent('POST', 'checkout')).toHaveLength(0)
  })

  it.each([
    ['no checkin permission', { permissions: ['read', 'lock'] }, 'permission to commit'],
    ['a tag', { refKind: 'tag' }, 'read-only'],
    ['a restricted repository', { restriction: { mode: 'read_only', reason: 'moved' } }, 'moved'],
    ['no lock permission', { permissions: ['read', 'checkin'] }, 'permission to lock'],
  ])('is read-only with %s and takes no lock', async (_, over, message) => {
    const e = await open({ mode: 'exclusive', ...over })
    expect(e.editor().props('readonlyReason')).toContain(message)
    expect(e.sent('POST', 'checkout')).toHaveLength(0)
  })

  it('does not commit while read-only', async () => {
    const e = await open({ permissions: ['read'] })
    await e.type('x')
    await e.commit()
    expect(e.sent('PUT', 'objects')).toHaveLength(0)
  })
})

describe('the lock of an exclusive file', () => {
  const mine = { path: 'a.txt', owner: 'ann', expires_at: FUTURE }
  const theirs = { path: 'a.txt', owner: 'bob', expires_at: FUTURE }

  it('warns of an unmerged change on another branch when the editor takes the lock', async () => {
    const change = {
      branch: 'feature/sky',
      revision: 3,
      author: 'dave',
      at: '2020-01-02T12:00:00Z',
    }
    const e = await open({
      mode: 'exclusive',
      on: {
        [`POST ${REPO}/checkout`]: () =>
          json({ path: 'a.txt', owner: 'ann', unmerged_changes: [change] }),
      },
    })
    expect(e.w.findComponent(PynViewNotice).text()).toContain(
      'feature/sky has an unmerged change to this file by dave (',
    )
  })

  it('is taken at the opened commit and released on cancel', async () => {
    const e = await open({ mode: 'exclusive' })
    expect(e.sent('POST', 'checkout')[0].body).toEqual({ path: 'a.txt', base_commit: COMMIT })
    expect(e.editor().props('lock')).toMatchObject({ owner: 'ann' })
    e.editor().vm.$emit('cancel')
    await flushPromises()
    expect(e.sent('POST', 'release')).toHaveLength(1)
    expect(e.path()).toBe('/acme/game/blob/a.txt')
  })

  it('is released when leaving with the edits discarded, and kept when the person stays', async () => {
    const e = await open({ mode: 'exclusive' })
    await e.type('changed')
    confirm.mockReturnValue(false)
    await e.leave()
    expect(e.path()).toBe('/acme/game/edit/a.txt')
    expect(e.editor().props('text')).toBe('changed')
    expect(e.sent('POST', 'release')).toHaveLength(0)
    confirm.mockReturnValue(true)
    await e.leave()
    expect(e.path()).toBe('/acme/game/locks')
    expect(e.sent('POST', 'release')).toHaveLength(1)
  })

  it('does not ask twice when cancel drops edits', async () => {
    const e = await open({ mode: 'exclusive' })
    await e.type('changed')
    e.editor().vm.$emit('cancel')
    await flushPromises()
    expect(confirm).not.toHaveBeenCalled()
    expect(e.path()).toBe('/acme/game/blob/a.txt')
  })

  it('is neither retaken nor released when the person held it already', async () => {
    const e = await open({ mode: 'exclusive', locks: [mine] })
    expect(e.editor().props('lock')).toEqual(mine)
    expect(e.sent('POST', 'checkout')).toHaveLength(0)
    await e.leave()
    expect(e.sent('POST', 'release')).toHaveLength(0)
  })

  it('is taken again, and released, once the lease has lapsed', async () => {
    const e = await open({
      mode: 'exclusive',
      locks: [{ ...mine, expires_at: '2000-01-01T00:00:00Z' }],
    })
    expect(e.sent('POST', 'checkout')).toHaveLength(1)
    await e.leave()
    expect(e.sent('POST', 'release')).toHaveLength(1)
  })

  it("does not open for editing on a lock of the person's own agent, and takes it over on request", async () => {
    const agent = { ...mine, yours: false, agent: 'builder' }
    const e = await open({ mode: 'exclusive', locks: [agent] })
    expect(e.editor().props('readonlyReason')).toContain('builder')
    expect(e.sent('POST', 'checkout')).toHaveLength(0)
    e.w.findComponent({ name: 'PynButton' }).vm.$emit('click')
    await flushPromises()
    expect(e.sent('POST', 'checkout')[0].body).toMatchObject({
      take_over: true,
      base_commit: COMMIT,
    })
    expect(e.editor().props('readonlyReason')).toBeUndefined()
  })

  it('shows who holds it and leaves it alone', async () => {
    const e = await open({ mode: 'exclusive', locks: [theirs] })
    expect(e.editor().props('lock')).toEqual(theirs)
    expect(e.editor().text()).toContain('bob holds the lock')
    await e.leave()
    expect(e.sent('POST', 'checkout')).toHaveLength(0)
    expect(e.sent('POST', 'release')).toHaveLength(0)
  })

  it('shows the holder who took it first', async () => {
    const e = await open({ mode: 'exclusive', on: {} })
    e.s.on[`POST ${REPO}/checkout`] = () => {
      e.s.locks = [theirs]
      return refuse(409, 'lock_held')
    }
    e.s.locks = []
    e.editor().vm.$emit('takeLock')
    await flushPromises()
    expect(e.editor().props('lock')).toEqual(theirs)
    await e.leave()
    expect(e.sent('POST', 'release')).toHaveLength(0)
  })

  it.each([
    [409, 'stale_base', { kind: 'stale_base' }],
    [409, 'lock_limit_reached', { kind: 'error', message: 'refused' }],
    [403, 'forbidden', { kind: 'error', message: 'refused' }],
  ])('reports %i %s from the checkout', async (status, code, problem) => {
    const e = await open({
      mode: 'exclusive',
      on: { [`POST ${REPO}/checkout`]: () => refuse(status, code, 'refused') },
    })
    expect(e.editor().props('problem')).toEqual(problem)
    expect(e.editor().props('lock')).toBeNull()
    await e.leave()
    expect(e.sent('POST', 'release')).toHaveLength(0)
  })

  it.each(['owner_frozen', 'repo_read_only', 'repo_disabled'])(
    'opens read-only on 403 %s from the checkout',
    async (code) => {
      const e = await open({
        mode: 'exclusive',
        on: { [`POST ${REPO}/checkout`]: () => refuse(403, code, `server says ${code}`) },
      })
      expect(e.editor().props('readonlyReason')).toMatch(/frozen|server says/)
      expect(e.editor().props('problem')).toBeNull()
    },
  )

  it('does not check out when the existing lock cannot be read', async () => {
    const e = await open({
      mode: 'exclusive',
      on: { [`GET ${REPO}/locks`]: () => refuse(500, 'internal', 'boom') },
    })
    expect(e.editor().props('problem')).toMatchObject({ kind: 'error' })
    expect(e.sent('POST', 'checkout')).toHaveLength(0)
  })

  it('is released when it is granted after the page was left', async () => {
    let grant: (r: Response) => void = () => {}
    const e = await open({
      mode: 'exclusive',
      on: { [`POST ${REPO}/checkout`]: () => new Promise<Response>((r) => (grant = r)) },
    })
    expect(e.editor().props('locking')).toBe(true)
    await e.leave()
    expect(e.sent('POST', 'release')).toHaveLength(0)
    grant(json({ path: 'a.txt', owner: 'ann' }))
    await flushPromises()
    expect(e.sent('POST', 'release')).toHaveLength(1)
  })

  it.each([
    ['succeeds', () => json({ id: 8 }), 0],
    ['fails', () => refuse(409, 'stale_base'), 1],
  ])('waits for a commit in flight that %s', async (_, answer, releases) => {
    let settle: () => void = () => {}
    const e = await open({
      mode: 'exclusive',
      on: {
        [`POST ${REPO}/checkin`]: () => new Promise<Response>((r) => (settle = () => r(answer()))),
      },
    })
    await e.type('changed')
    await e.commit()
    await e.leave()
    expect(e.sent('POST', 'release')).toHaveLength(0)
    settle()
    await flushPromises()
    expect(e.sent('POST', 'release')).toHaveLength(releases)
    expect(e.path()).toBe('/acme/game/locks')
  })
})

describe('closing or reloading the tab', () => {
  const mine = { path: 'a.txt', owner: 'ann', expires_at: FUTURE }
  const hide = async () => {
    window.dispatchEvent(new Event('pagehide'))
    await flushPromises()
  }
  const exclusive = (over: Partial<Server> = {}) => open({ mode: 'exclusive', ...over })

  it('releases the lock it took with a request that outlives the page', async () => {
    const e = await exclusive()
    window.dispatchEvent(new Event('pagehide'))
    // Sent before anything is awaited.
    expect(e.sent('POST', 'release')).toMatchObject([{ keepalive: true, body: { path: 'a.txt' } }])
    await flushPromises()
    await e.leave()
    expect(e.sent('POST', 'release')).toHaveLength(1)
  })

  it.each([
    ['a shared file', { mode: 'shared' }],
    ['a lock held already', { locks: [mine] }],
  ] as const)('sends nothing for %s', async (_, over) => {
    const e = await exclusive(over as Partial<Server>)
    await hide()
    expect(e.sent('POST', 'release')).toHaveLength(0)
  })

  it('releases a lock still being granted', async () => {
    let grant: () => void = () => {}
    const e = await exclusive({
      on: {
        [`POST ${REPO}/checkout`]: () =>
          new Promise<Response>((r) => (grant = () => r(json({ path: 'a.txt', owner: 'ann' })))),
      },
    })
    await hide()
    expect(e.sent('POST', 'release')).toHaveLength(1)
    grant()
  })

  it('leaves the lock to a check-in already sent', async () => {
    let settle: () => void = () => {}
    const e = await exclusive({
      on: {
        [`POST ${REPO}/checkin`]: () =>
          new Promise<Response>((r) => (settle = () => r(json({ id: 8 })))),
      },
    })
    await e.type('two\n')
    await e.commit()
    await hide()
    expect(e.sent('POST', 'release')).toHaveLength(0)
    settle()
  })

  it('takes the lock again when the page is restored', async () => {
    const e = await exclusive()
    await hide()
    expect(e.editor().props('lock')).toBeNull()
    window.dispatchEvent(new Event('pageshow'))
    await flushPromises()
    expect(e.sent('POST', 'checkout')).toHaveLength(2)
    expect(e.editor().props('lock')).toMatchObject({ owner: 'ann' })
  })

  it('releases before reading the lock after a reload', async () => {
    await exclusive()
    await hide()
    mounted.splice(0).forEach((w) => w.unmount())
    await flushPromises()
    // The unload release has not landed yet, so the lock still reads as held.
    const next = server({ mode: 'exclusive', locks: [mine] })
    next.s.on[`POST ${REPO}/release`] = () => {
      next.s.locks = []
      return new Response(null, { status: 204 })
    }
    const { w, router } = await mountApp('/acme/game/edit/a.txt')
    mounted.push(w)
    await flushPromises()
    expect(next.sent('POST', 'checkout')).toHaveLength(1)
    await router.push('/acme/game/locks')
    await flushPromises()
    expect(next.sent('POST', 'release')).toHaveLength(2)
  })
})

describe('leaving and coming back before the lock settles', () => {
  const EDIT = '/acme/game/edit/a.txt'

  it('waits for the release, then takes the lock again', async () => {
    const e = await open({ mode: 'exclusive' })
    let released: () => void = () => {}
    e.s.on[`POST ${REPO}/release`] = () =>
      new Promise<Response>((r) => {
        released = () => {
          e.s.locks = []
          r(new Response(null, { status: 204 }))
        }
      })
    e.s.locks = [{ path: 'a.txt', owner: 'ann', expires_at: FUTURE }]
    await e.leave()
    await e.leave(EDIT)
    expect(e.sent('POST', 'checkout')).toHaveLength(1)
    expect(e.editor().props('locking')).toBe(true)
    released()
    await flushPromises()
    expect(e.sent('POST', 'checkout')).toHaveLength(2)
    expect(e.sent('POST', 'release')).toHaveLength(1)
    delete e.s.on[`POST ${REPO}/release`]
  })

  it('waits for a checkout of the edit that was left', async () => {
    const grants: (() => void)[] = []
    const e = await open({
      mode: 'exclusive',
      on: {
        [`POST ${REPO}/checkout`]: () =>
          new Promise<Response>((r) => grants.push(() => r(json({ path: 'a.txt', owner: 'ann' })))),
      },
    })
    await e.leave()
    await e.leave(EDIT)
    expect(grants).toHaveLength(1)
    grants[0]()
    await flushPromises()
    expect(e.sent('POST', 'release')).toHaveLength(1)
    expect(grants).toHaveLength(2)
    grants[1]()
    await flushPromises()
    expect(e.sent('POST', 'release')).toHaveLength(1)
    expect(e.editor().props('lock')).toMatchObject({ owner: 'ann' })
  })
})

describe('committing to the branch', () => {
  it('sends the base revision and file mode, then shows the file', async () => {
    const e = await open({ mode: 'exclusive', fileMode: '100755' })
    await e.type('two\n')
    await e.commit()
    expect(e.sent('POST', 'checkin')[0].body).toEqual({
      path: 'a.txt',
      content: 'blob1',
      message: 'Update a.txt\n\nwhy',
      base_revision: 7,
      file_mode: '100755',
    })
    expect(e.path()).toBe('/acme/game/blob/a.txt')
    expect(confirm).not.toHaveBeenCalled()
    // The check-in released it.
    expect(e.sent('POST', 'release')).toHaveLength(0)
  })

  it('names a shared file base by commit, with the revision an older server needs', async () => {
    const e = await open()
    await e.type('two\n')
    await e.commit()
    expect(e.sent('POST', 'checkin')[0].body).toMatchObject({
      base_revision: 7,
      base_commit: COMMIT,
    })
  })

  it('reads and commits a shared file that has no revision by its commit', async () => {
    const e = await open({ revision: null })
    expect(e.sent('GET', 'content')[0].query).toBe(`path=a.txt&ref=${COMMIT}`)
    await e.type('two\n')
    await e.commit()
    const body = e.sent('POST', 'checkin')[0].body
    expect(body).toMatchObject({ base_commit: COMMIT })
    expect(body).not.toHaveProperty('base_revision')
  })

  it('bases a shared file on its last commit when the revision is older', async () => {
    const e = await open({ entry: { last_commit: LATER, file_mode: '100755' } })
    expect(e.sent('GET', 'content')[0].query).toBe(`path=a.txt&ref=${LATER}`)
    await e.type('two\n')
    await e.commit('branch', 'ann-patch-1')
    expect(e.sent('POST', 'branches')[0].body).toMatchObject({ start: LATER })
    const body = e.sent('POST', 'checkin')[0].body
    expect(body).toMatchObject({ base_commit: LATER, file_mode: '100755' })
    expect(body).not.toHaveProperty('base_revision')
  })

  it("keeps an exclusive file on its revision's commit", async () => {
    const e = await open({ mode: 'exclusive', entry: { last_commit: LATER } })
    expect(e.sent('GET', 'content')[0].query).toBe('path=a.txt&revision=7')
    expect(e.sent('POST', 'checkout')[0].body).toMatchObject({ base_commit: COMMIT })
    await e.type('two\n')
    await e.commit()
    const body = e.sent('POST', 'checkin')[0].body
    expect(body).toMatchObject({ base_revision: 7 })
    expect(body).not.toHaveProperty('base_commit')
  })

  it('commits on the branch the file was opened on', async () => {
    const e = await open({ mode: 'exclusive' }, '/acme/game/edit/a.txt?branch=dev')
    expect(e.sent('POST', 'checkout')[0].body).toMatchObject({ branch: 'dev' })
    expect(e.editor().props('branch')).toBe('dev')
    await e.type('two\n')
    await e.commit()
    expect(e.sent('POST', 'checkin')[0].body).toMatchObject({ branch: 'dev' })
    expect(e.path()).toBe('/acme/game/blob/a.txt?branch=dev')
  })

  it.each([
    [409, 'stale_base', { kind: 'stale_base' }],
    [409, 'review_required', { kind: 'review_required' }],
    [400, 'invalid_rules', { kind: 'invalid_rules', message: 'refused' }],
    [409, 'lock_required', { kind: 'error', message: 'refused' }],
    [409, 'lock_held', { kind: 'error', message: 'refused' }],
    [409, 'policy_changed', { kind: 'error' }],
  ])('keeps the edits on %i %s', async (status, code, problem) => {
    const e = await open({
      on: { [`POST ${REPO}/checkin`]: () => refuse(status, code, 'refused') },
    })
    await e.type('two\n')
    await e.commit()
    expect(e.editor().props('problem')).toMatchObject(problem)
    expect(e.editor().props('text')).toBe('two\n')
    expect(e.editor().props('dirty')).toBe(true)
    expect(e.path()).toBe('/acme/game/edit/a.txt')
    e.editor().vm.$emit('dismiss')
    await flushPromises()
    expect(e.editor().props('problem')).toBeNull()
  })

  it.each([
    ['lock_required', []],
    ['lock_held', [{ path: 'a.txt', owner: 'bob', expires_at: FUTURE }]],
  ])('forgets its lock on %s', async (code, after) => {
    const e = await open({ mode: 'exclusive' })
    e.s.on[`POST ${REPO}/checkin`] = () => {
      e.s.locks = after
      return refuse(409, code)
    }
    await e.type('two\n')
    await e.commit()
    expect(e.editor().props('lock')).toEqual(after[0] ?? null)
    await e.leave()
    expect(e.sent('POST', 'release')).toHaveLength(0)
  })

  it('blocks direct commits once the server asks for a review', async () => {
    const e = await open({
      on: { [`POST ${REPO}/checkin`]: () => refuse(409, 'review_required') },
    })
    await e.type('two\n')
    expect(e.editor().props('directBlocked')).toBeUndefined()
    await e.commit()
    expect(e.editor().props('directBlocked')).toContain('main')
  })

  it('turns read-only on 403 repo_read_only', async () => {
    const e = await open({
      on: { [`POST ${REPO}/checkin`]: () => refuse(403, 'repo_read_only', 'archived') },
    })
    await e.type('two\n')
    await e.commit()
    expect(e.editor().props('readonlyReason')).toBe('archived')
  })

  it('reports a refused upload and checks nothing in', async () => {
    const e = await open({ on: { [`PUT ${REPO}/objects`]: () => refuse(413, 'too_large', 'big') } })
    await e.type('two\n')
    await e.commit()
    expect(e.editor().props('problem')).toEqual({ kind: 'error', message: 'big' })
    expect(e.sent('POST', 'checkin')).toHaveLength(0)
  })

  it('reloads the latest version after a stale base', async () => {
    const e = await open({ on: { [`POST ${REPO}/checkin`]: () => refuse(409, 'stale_base') } })
    await e.type('two\n')
    await e.commit()
    e.s.bytes = text('theirs\n')
    e.editor().vm.$emit('reload')
    await flushPromises()
    expect(e.editor().props('text')).toBe('theirs\n')
    expect(e.editor().props('problem')).toBeNull()
  })
})

describe('the review rule', () => {
  it('blocks direct commits on the default branch', async () => {
    const e = await open({ approvals: 1 })
    expect(e.editor().props('directBlocked')).toContain('approving review')
    expect(e.editor().props('canBranch')).toBe(true)
  })

  it.each([
    ['a role manager', { permissions: [...ALL, 'manage_roles'] }, '/acme/game/edit/a.txt'],
    ['another branch', {}, '/acme/game/edit/a.txt?branch=dev'],
  ])('does not block %s', async (_, over, at) => {
    const e = await open({ approvals: 1, ...over }, at)
    expect(e.editor().props('directBlocked')).toBeUndefined()
  })
})

describe('committing to a new branch', () => {
  const NEW = 'ann-patch-1'

  it('branches at the opened commit, checks in there and opens a pull request', async () => {
    const e = await open({ mode: 'exclusive' })
    await e.type('two\n')
    await e.commit('branch', NEW)
    expect(e.sent('POST', 'branches')[0].body).toEqual({ name: NEW, start: COMMIT })
    expect(e.sent('POST', 'checkin')[0].body).toMatchObject({ branch: NEW, base_revision: 7 })
    expect(e.sent('POST', 'pulls')[0].body).toEqual({
      title: 'Update a.txt',
      body: 'why',
      head: NEW,
    })
    expect(e.path()).toBe('/acme/game/pulls/5')
    expect(e.sent('POST', 'release')).toHaveLength(0)
  })

  it('opens the new pull request page when only the pull request fails', async () => {
    const e = await open({ on: { [`POST ${REPO}/pulls`]: () => refuse(500, 'internal') } })
    await e.type('two\n')
    await e.commit('branch', NEW)
    expect(e.path()).toBe(`/acme/game/pulls/new?head=${NEW}`)
  })

  it.each(['branch_exists', 'invalid_branch_name'])(
    'names a refused branch name (%s) and goes on with another',
    async (code) => {
      const e = await open({
        on: { [`POST ${REPO}/branches`]: () => refuse(409, code, 'bad name') },
      })
      await e.type('two\n')
      await e.commit('branch', NEW)
      expect(e.editor().props('branchError')).toBeTruthy()
      expect(e.sent('POST', 'checkin')).toHaveLength(0)
      delete e.s.on[`POST ${REPO}/branches`]
      await e.commit('branch', 'other')
      expect(e.path()).toBe('/acme/game/pulls/5')
    },
  )

  it('deletes the empty branch when the check-in is refused', async () => {
    const e = await open({ on: { [`POST ${REPO}/checkin`]: () => refuse(409, 'stale_base') } })
    await e.type('two\n')
    await e.commit('branch', NEW)
    expect(e.sent('DELETE', `branches/${NEW}`)[0].query).toBe('force=true')
    expect(e.editor().props('problem')).toEqual({ kind: 'stale_base' })
    expect(e.sent('POST', 'pulls')).toHaveLength(0)
    expect(e.editor().props('text')).toBe('two\n')
  })

  it('reuses a branch it could not delete', async () => {
    const e = await open({
      on: {
        [`POST ${REPO}/checkin`]: () => refuse(500, 'internal'),
        [`DELETE ${REPO}/branches/${NEW}`]: () => refuse(500, 'internal'),
      },
    })
    await e.type('two\n')
    await e.commit('branch', NEW)
    delete e.s.on[`POST ${REPO}/checkin`]
    await e.commit('branch', NEW)
    expect(e.sent('POST', 'branches')).toHaveLength(1)
    expect(e.path()).toBe('/acme/game/pulls/5')
  })

  it('keeps the branch when the check-in answer is lost', async () => {
    const e = await open({
      on: { [`POST ${REPO}/checkin`]: () => Promise.reject(new Error('offline')) },
    })
    await e.type('two\n')
    await e.commit('branch', NEW)
    expect(e.sent('DELETE', `branches/${NEW}`)).toHaveLength(0)
    expect(e.editor().props('problem')).toMatchObject({ kind: 'error' })
  })
})

describe('the policy file', () => {
  const AT = '/acme/game/edit/.pyn/pyn.toml'
  const PERMS = [...ALL, 'edit_policy']

  it('starts empty when the repository has none and is created without a base', async () => {
    const e = await open({ files: ['a.txt'], permissions: PERMS }, AT)
    expect(e.editor().props('loadError')).toBeUndefined()
    expect(e.editor().props('text')).toBe('')
    expect(e.sent('POST', 'checkout')).toHaveLength(0)
    await e.type('[meta]\n')
    await e.commit()
    expect(e.sent('POST', 'checkin')[0].body).toEqual({
      path: '.pyn/pyn.toml',
      content: 'blob1',
      message: 'Update a.txt\n\nwhy',
    })
  })

  it('needs edit_policy', async () => {
    const e = await open({ files: ['.pyn/pyn.toml'], mode: 'exclusive' }, AT)
    expect(e.editor().props('readonlyReason')).toContain('edit_policy')
    expect(e.sent('POST', 'checkout')).toHaveLength(0)
  })

  it('previews the change, dropping the old preview first', async () => {
    const e = await open({ files: ['.pyn/pyn.toml'], permissions: PERMS }, AT)
    e.editor().vm.$emit('preview', 'new')
    await flushPromises()
    expect(e.sent('POST', 'policy/preview')[0].body).toEqual({ content: 'new' })
    expect(e.editor().props('policyPreview')).toMatchObject({ to_exclusive: ['x'] })
    e.s.on[`POST ${REPO}/policy/preview`] = () => refuse(400, 'invalid_rules', 'bad glob')
    e.editor().vm.$emit('preview', 'worse')
    await flushPromises()
    expect(e.editor().props('policyPreview')).toBeNull()
    expect(e.editor().props('problem')).toEqual({ kind: 'invalid_rules', message: 'bad glob' })
    expect(e.editor().props('problems')).toEqual([{ message: 'bad glob' }])
  })

  it('shows another preview failure in the preview', async () => {
    const e = await open(
      {
        files: ['.pyn/pyn.toml'],
        permissions: PERMS,
        on: { [`POST ${REPO}/policy/preview`]: () => refuse(500, 'internal', 'boom') },
      },
      AT,
    )
    e.editor().vm.$emit('preview', 'new')
    await flushPromises()
    expect(e.editor().props('previewError')).toBe('boom')
    expect(e.editor().props('previewLoading')).toBe(false)
  })
})

describe('the file view pencil', () => {
  const AT = '/acme/game/blob/a.txt'
  const view = async (over: Partial<Server> = {}, at = AT) => {
    const e = await open(over, at)
    return { ...e, view: e.w.findComponent(PynFileView) }
  }

  it('opens the editor on the same branch', async () => {
    const e = await view({}, `${AT}?branch=dev`)
    expect(e.view.props('editable')).toBe(true)
    await e.w.find('[data-edit]').trigger('click')
    await flushPromises()
    expect(e.path()).toBe('/acme/game/edit/a.txt?branch=dev')
    expect(e.editor().exists()).toBe(true)
  })

  it.each([
    ['without checkin', { permissions: ['read', 'lock'] }],
    ['for a symbolic link', { fileMode: '120000' }],
    ['for a restricted repository', { restriction: { mode: 'read_only', reason: 'moved' } }],
    ['on a tag', { refKind: 'tag' }],
    ['for an exclusive file without lock', { mode: 'exclusive', permissions: ['read', 'checkin'] }],
  ] as const)('is hidden %s', async (_, over) => {
    const e = await view(over as Partial<Server>)
    expect(e.view.props('editable')).toBe(false)
    expect(e.w.find('[data-edit]').exists()).toBe(false)
  })

  it('is absent on a binary file', async () => {
    const e = await view({ bytes: new Uint8Array([0, 1]) })
    expect(e.w.find('[data-edit]').exists()).toBe(false)
  })

  it('needs edit_policy on the policy file', async () => {
    const at = '/acme/game/blob/.pyn/pyn.toml'
    expect((await view({ files: ['.pyn/pyn.toml'] }, at)).view.props('editable')).toBe(false)
    const editor = await view(
      { files: ['.pyn/pyn.toml'], permissions: [...ALL, 'edit_policy'] },
      at,
    )
    expect(editor.view.props('editable')).toBe(true)
  })

  it('offers to create a missing policy file', async () => {
    const e = await view({ files: [], permissions: [...ALL, 'edit_policy'] }, '/acme/game/policy')
    const create = e.w.findComponent(PynViewAction)
    expect(create.props('href')).toBe('/acme/game/edit/.pyn/pyn.toml')
    const reader = await view({ files: [] }, '/acme/game/policy')
    expect(reader.w.find('[data-no-policy]').exists()).toBe(true)
    expect(reader.w.findComponent(PynViewAction).exists()).toBe(false)
  })

  it("shows the server's warning about the policy file", async () => {
    const e = await view(
      {
        files: ['.pyn/pyn.toml'],
        on: {
          [`GET ${REPO}/policy`]: () =>
            json({ default_mode: 'shared', rules: [], warning: 'pyn.toml is invalid' }),
        },
      },
      '/acme/game/blob/.pyn/pyn.toml',
    )
    expect(e.w.find('[data-policy-warning]').text()).toBe('pyn.toml is invalid')
  })
})
