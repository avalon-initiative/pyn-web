import {
  PynAudit,
  PynHistory,
  PynInvites,
  PynLocks,
  PynMembers,
  PynBranchDialog,
  PynMyLocks,
  PynRepoDelete,
  PynRepoForm,
  PynRepoList,
  PynRepoNotFound,
  PynRoles,
  contentUrl,
  parseLockLimit,
  repoPath,
  repoShellTabs,
} from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest'
import { resetCapabilities } from '../src/state/capabilities.state'
import { createMemoryHistory } from 'vue-router'
import { ApiError } from '../src/api/client'
import { describeError } from '../src/state/error.state'
import { createRepo, fetchFiles, setMember, updateRepo } from '../src/api/repos'
import RepoBlobView from '../src/views/RepoBlobView.vue'
import RepoHistoryView from '../src/views/RepoHistoryView.vue'
import { repoKey, sessionKey } from '../src/state/context.state'
import { internalPath } from '../src/state/links.state'
import { releaseEach } from '../src/state/my-locks.state'
import { inRepoView, repoView, sortRepos } from '../src/state/repo.state'
import { makeRouter } from '../src/router'

const now = new Date('2026-10-08T12:00:00Z')
const repo = (owner: string, name: string, role?: string) => ({
  id: `repo-${owner}-${name}`,
  owner_id: `owner-${owner}`,
  owner,
  name,
  visibility: 'private' as const,
  lease_hours: 8,
  max_locks_per_user: 10,
  max_locks_set_by_policy: false,
  created_at: '2026-10-01T09:00:00Z',
  role,
})

describe('repo state', () => {
  it('builds app paths and encodes segments', () => {
    expect(repoPath({ owner: 'alice', name: 'game' })).toBe('/alice/game')
    expect(repoPath({ owner: 'alice', name: 'game' }, 'locks')).toBe('/alice/game/locks')
    expect(repoPath({ owner: 'a', name: 'b.c' })).toBe('/a/b.c')
  })

  it('shows only the tabs the permissions allow', () => {
    const labels = (p: string[], owner: boolean) => repoShellTabs(p, owner).map((t) => t.label)
    expect(labels(['read'], false)).toEqual(['Code', 'Locks', 'History'])
    expect(labels(['read', 'view_audit'], false)).toEqual(['Code', 'Locks', 'History', 'Settings'])
    expect(labels(['read'], true)).toContain('Settings')
    expect(labels(['read', 'lock'], false)).not.toContain('Settings')
  })

  it('sorts repositories by owner then name', () => {
    expect(
      sortRepos([repo('bob', 'a'), repo('alice', 'z'), repo('alice', 'b')]).map((r) => r.name),
    ).toEqual(['b', 'z', 'a'])
  })

  it('reads the Repositories view and falls back to All', () => {
    expect(repoView('admin')).toBe('admin')
    expect(repoView('forks')).toBe('all')
    expect(repoView(['yours'])).toBe('all')
    expect(repoView(undefined)).toBe('all')
  })

  it('keeps own repositories for Yours and admin roles for Admin access', () => {
    const repos = [repo('alice', 'a', 'reader'), repo('acme', 'b', 'admin'), repo('bob', 'c')]
    expect(inRepoView(repos, 'yours', 'alice').map((r) => r.name)).toEqual(['a'])
    expect(inRepoView(repos, 'admin', 'alice').map((r) => r.name)).toEqual(['b'])
    expect(inRepoView(repos, 'all', 'alice')).toHaveLength(3)
  })
})

describe('router', () => {
  const resolve = (path: string) => makeRouter(createMemoryHistory()).resolve(path)

  it('routes repository pages under /:owner/:name', () => {
    expect(resolve('/alice/game').name).toBe('files')
    expect(resolve('/alice/game/locks').name).toBe('locks')
    expect(resolve('/alice/game/settings').params).toMatchObject({ owner: 'alice', name: 'game' })
  })

  it('keeps account pages out of the repository namespace', () => {
    expect(resolve('/_/new').name).toBe('new-repo')
    expect(resolve('/_/settings/keys').name).toBe('keys')
    expect(resolve('/_/settings/identities').name).toBe('identities')
    expect(resolve('/').name).toBe('dashboard')
    expect(resolve('/_/repos').name).toBe('repos')
  })
})

describe('internalPath', () => {
  const click = (href: string, init: MouseEventInit = {}) => {
    const a = document.createElement('a')
    a.href = href
    const e = new MouseEvent('click', { button: 0, ...init })
    Object.defineProperty(e, 'target', { value: a })
    return e
  }

  it('returns same-origin paths for plain clicks only', () => {
    const o = window.location.origin
    expect(internalPath(click(`${o}/alice/game?x=1`), o)).toBe('/alice/game?x=1')
    expect(internalPath(click(`${o}/alice/game#L2-L4`), o)).toBe('/alice/game#L2-L4')
    expect(internalPath(click(`${o}/alice/game`, { ctrlKey: true }), o)).toBeNull()
    expect(internalPath(click('https://example.com/x'), o)).toBeNull()
  })

  it('leaves server addresses to the browser', () => {
    const o = window.location.origin
    const raw = contentUrl({ owner: 'alice', name: 'game' }, 'a.txt')
    expect(raw.startsWith('/v1/')).toBe(true)
    expect(internalPath(click(`${o}${raw}`), o)).toBeNull()
    expect(internalPath(click(`${o}/alice/v1`), o)).toBe('/alice/v1')
  })
})

describe('error text', () => {
  it('explains the repository error codes', () => {
    expect(describeError(new ApiError(404, 'repo_not_found', 'x'))).toContain('no role')
    expect(describeError(new ApiError(409, 'repo_exists', 'x'))).toContain('already exists')
    expect(describeError(new ApiError(400, 'invalid_repo_name', 'x'))).toContain('1 to 100 letters')
    expect(describeError(new ApiError(403, 'not_namespace_owner', 'x'))).toContain('owner')
    expect(describeError(new ApiError(409, 'lock_held', 'held by bob'))).toBe('held by bob')
    expect(describeError(new ApiError(409, 'review_required', 'x'))).toContain(
      'Approvals are required',
    )
    expect(describeError(new ApiError(409, 'policy_changed', 'x'))).toContain('Try again')
  })
})

describe('repository api', () => {
  afterEach(() => vi.unstubAllGlobals())

  const stub = (...bodies: unknown[]) => {
    const fn = vi.fn()
    for (const b of bodies) fn.mockResolvedValueOnce(new Response(JSON.stringify(b)))
    vi.stubGlobal('fetch', fn)
    return fn
  }

  it('scopes file listing to the repository and follows pages', async () => {
    const fn = stub(
      { entries: [{ path: 'a', mode: 'shared' }], next_after: 'a' },
      { entries: [{ path: 'b', mode: 'shared' }], next_after: null },
    )
    const rows = await fetchFiles({ owner: 'alice', name: 'game' })
    expect(rows.map((r) => r.path)).toEqual(['a', 'b'])
    expect(fn.mock.calls[0][0]).toBe('/v1/repos/alice/game/files?limit=1000')
    expect(fn.mock.calls[1][0]).toBe('/v1/repos/alice/game/files?after=a&limit=1000')
  })

  it('creates with the owner and patches only what is sent', async () => {
    const fn = stub(repo('alice', 'game'), repo('alice', 'g2'))
    await createRepo('alice', { name: 'game', visibility: 'private', lease_hours: 8 })
    await updateRepo({ owner: 'alice', name: 'game' }, { name: 'g2' })
    expect(fn.mock.calls[0][0]).toBe('/v1/repos')
    expect(JSON.parse(fn.mock.calls[0][1].body)).toEqual({
      owner: 'alice',
      name: 'game',
      visibility: 'private',
      lease_hours: 8,
    })
    expect(fn.mock.calls[1][1].method).toBe('PATCH')
    expect(JSON.parse(fn.mock.calls[1][1].body)).toEqual({ name: 'g2' })
  })

  it('sends the lock limit on create, omits it when empty, and null clears it on patch', async () => {
    const fn = stub(repo('alice', 'a'), repo('alice', 'b'), repo('alice', 'b'))
    const s = { name: 'a', visibility: 'private' as const, lease_hours: 8 }
    await createRepo('alice', { ...s, max_locks_per_user: 4 })
    await createRepo('alice', { ...s, max_locks_per_user: null })
    await updateRepo({ owner: 'alice', name: 'b' }, { max_locks_per_user: null })
    expect(JSON.parse(fn.mock.calls[0][1].body).max_locks_per_user).toBe(4)
    expect(JSON.parse(fn.mock.calls[1][1].body)).not.toHaveProperty('max_locks_per_user')
    expect(JSON.parse(fn.mock.calls[2][1].body)).toEqual({ max_locks_per_user: null })
  })

  it('encodes path segments', async () => {
    const fn = stub({})
    fn.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await setMember({ owner: 'a', name: 'b.c' }, 'x y', 'reader')
    expect(fn.mock.calls[0][0]).toBe('/v1/repos/a/b.c/members/x%20y')
  })

  it('turns a repo_not_found body into an ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ code: 'repo_not_found', message: 'nope' }), {
          status: 404,
        }),
      ),
    )
    await expect(fetchFiles({ owner: 'x', name: 'y' })).rejects.toMatchObject({
      status: 404,
      code: 'repo_not_found',
    })
  })
})

describe('PynRepoList', () => {
  it('lists owner, name, visibility and role with a link to the repository', () => {
    const w = mount(PynRepoList, { props: { repos: [repo('alice', 'game', 'admin')] } })
    expect(w.text()).toContain('alice/game')
    expect(w.text()).toContain('private')
    expect(w.find('[data-role]').text()).toBe('admin')
    expect(w.find('a').attributes('href')).toBe('/alice/game')
  })

  it('offers to create one when empty', () => {
    const w = mount(PynRepoList, { props: { repos: [] } })
    expect(w.find('a').attributes('href')).toBe('/_/new')
  })
})

describe('PynRepoForm', () => {
  it('emits the settings to create', async () => {
    const w = mount(PynRepoForm, { props: { owner: 'alice' } })
    await w.find('input').setValue(' game ')
    await w.find('select').setValue('public')
    await w.find('input[type=number]').setValue('24')
    await w.find('form').trigger('submit')
    expect(w.emitted('submit')?.[0]).toEqual([
      { name: 'game', visibility: 'public', lease_hours: 24 },
    ])
  })

  it('starts from the existing settings when editing', () => {
    const w = mount(PynRepoForm, {
      props: { owner: 'alice', repo: { name: 'game', visibility: 'public', lease_hours: 12 } },
    })
    expect((w.find('input').element as HTMLInputElement).value).toBe('game')
    expect(w.find('button').text()).toBe('Save changes')
  })
})

describe('PynRepoForm lock limit', () => {
  const base = { name: 'game', visibility: 'public' as const, lease_hours: 12 }
  const mountEdit = (extra: object, effective = 10) =>
    mount(PynRepoForm, {
      props: { owner: 'alice', repo: { ...base, ...extra }, effectiveMaxLocks: effective },
    })
  const limit = (w: ReturnType<typeof mount>) => w.findAll('input[type=number]')[1]

  it('emits the typed limit on create and nothing when empty', async () => {
    const w = mount(PynRepoForm, { props: { owner: 'alice' } })
    await w.find('input').setValue('game')
    await limit(w).setValue('5')
    await w.find('form').trigger('submit')
    expect(w.emitted('submit')?.[0][0]).toMatchObject({ max_locks_per_user: 5 })
    await limit(w).setValue('')
    await w.find('form').trigger('submit')
    expect(w.emitted('submit')?.[1][0]).not.toHaveProperty('max_locks_per_user')
  })

  it('shows the stored setting and clears it with null when emptied', async () => {
    const w = mountEdit({ max_locks_per_user_setting: 5 }, 5)
    expect((limit(w).element as HTMLInputElement).value).toBe('5')
    await limit(w).setValue('')
    await w.find('form').trigger('submit')
    expect(w.emitted('submit')?.[0][0]).toMatchObject({ max_locks_per_user: null })
    expect(limit(w).attributes('placeholder')).toBe('Server default (5)')
  })

  it('is read-only with a note and sends no limit while the policy file sets it', async () => {
    const w = mountEdit({ max_locks_per_user_setting: 5, max_locks_set_by_policy: true }, 3)
    expect((limit(w).element as HTMLInputElement).value).toBe('3')
    expect(limit(w).attributes('readonly')).toBeDefined()
    expect(w.text()).toContain('.pyn/pyn.toml')
    await w.find('form').trigger('submit')
    expect(w.emitted('submit')?.[0][0]).not.toHaveProperty('max_locks_per_user')
  })
})

describe('parseLockLimit', () => {
  it('reads whole numbers, empty as null and junk as NaN', () => {
    expect(parseLockLimit('7')).toBe(7)
    expect(parseLockLimit('')).toBeNull()
    expect(parseLockLimit(null)).toBeNull()
    expect(parseLockLimit('1.5')).toBeNaN()
  })
})

describe('PynRepoDelete', () => {
  it('stays disabled until the full name is typed', async () => {
    const w = mount(PynRepoDelete, { props: { slug: 'alice/game' } })
    expect(w.find('button').attributes('disabled')).toBeDefined()
    await w.find('input').setValue('alice/game')
    expect(w.find('button').attributes('disabled')).toBeUndefined()
    await w.find('form').trigger('submit')
    expect(w.emitted('remove')).toHaveLength(1)
  })
})

describe('PynRepoNotFound', () => {
  it('does not reveal whether the repository exists', () => {
    const w = mount(PynRepoNotFound, { props: { slug: 'bob/secret' } })
    expect(w.text()).toContain('bob/secret')
    expect(w.text()).toContain('no role')
  })
})

describe('PynLocks', () => {
  const locks = [
    { path: 'a.umap', owner: 'bob', acquired_at: '', expires_at: '2026-10-08T15:00:00Z' },
  ]

  it('hides force unlock without the permission', () => {
    const w = mount(PynLocks, { props: { locks, now } })
    expect(w.text()).toContain('bob')
    expect(w.text()).toContain('3h 0m')
    expect(w.text()).not.toContain('Force unlock')
  })

  it('asks for a reason before emitting', async () => {
    const w = mount(PynLocks, { props: { locks, now, canForce: true } })
    await w.find('button').trigger('click')
    await w.find('input').setValue('  left the studio ')
    await w.find('form').trigger('submit')
    expect(w.emitted('forceUnlock')?.[0]).toEqual([{ path: 'a.umap', reason: 'left the studio' }])
  })
})

describe('PynHistory', () => {
  const rev = (id: number, path = 'a.ts', restored_from?: number) => ({
    id,
    path,
    author: 'alice',
    content: '0'.repeat(64),
    commit: 'a'.repeat(40),
    file_mode: '100644' as const,
    hash: 'b'.repeat(64),
    hash_version: 1,
    message: `m${id}`,
    created_at: '2026-10-08T11:00:00Z',
    restored_from,
  })

  it('shows commit, author and message, with the changed paths in a dialog', async () => {
    const w = mount(PynHistory, { props: { revisions: [rev(3, 'x/y.ts', 1)] } })
    expect(w.text()).toContain('a'.repeat(10))
    expect(w.text()).not.toContain('x/y.ts')
    await w.find('[data-changed-files]').trigger('click')
    expect(w.text()).toContain('x/y.ts')
    expect(w.text()).toContain('alice')
    expect(w.text()).toContain('m3')
    expect(w.text()).toContain('restored from r1')
  })

  it('has loading and empty states and an inline error', () => {
    expect(mount(PynHistory, { props: { revisions: [], loading: true } }).text()).toContain(
      'Loading history',
    )
    expect(mount(PynHistory, { props: { revisions: [] } }).text()).toContain('No revisions yet')
    const w = mount(PynHistory, { props: { revisions: [], error: 'bad glob', filter: '[' } })
    expect(w.find('[role=alert]').text()).toBe('bad glob')
  })

  it('debounces the filter and emits load-more', async () => {
    vi.useFakeTimers()
    const w = mount(PynHistory, { props: { revisions: [rev(1)], hasMore: true } })
    await w.find('input').setValue(' *.ts ')
    await w.find('input').setValue(' *.uasset ')
    expect(w.emitted('filter')).toBeUndefined()
    vi.advanceTimersByTime(400)
    expect(w.emitted('filter')).toEqual([['*.uasset']])
    vi.useRealTimers()
    await w
      .findAll('button')
      .find((b) => b.text() === 'Load more')!
      .trigger('click')
    expect(w.emitted('more')).toHaveLength(1)
  })

  it('shows a per-file scope instead of the filter box', async () => {
    const w = mount(PynHistory, { props: { revisions: [rev(1)], path: 'a.ts' } })
    expect(w.find('input').exists()).toBe(false)
    await w.find('button').trigger('click')
    expect(w.emitted('clearPath')).toHaveLength(1)
  })
})

describe('history view', () => {
  beforeEach(resetCapabilities)
  const page = (ids: number[], next: string | null) => ({
    revisions: ids.map((id) => ({
      id,
      path: 'a.ts',
      author: 'alice',
      commit: 'f'.repeat(40),
      content: '0'.repeat(64),
      message: `m${id}`,
      created_at: '2026-10-08T11:00:00Z',
    })),
    next_cursor: next,
  })
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
  const historyUrls = (fn: ReturnType<typeof vi.fn>) =>
    fn.mock.calls
      .map((c) => String(c[0]))
      .filter((u) => u.includes('/history') && !u.includes('/history/authors'))

  async function mountView(fn: ReturnType<typeof vi.fn>, url = '/alice/game/history') {
    vi.stubGlobal('fetch', fn)
    const router = makeRouter(createMemoryHistory())
    await router.push(url)
    const w = mount(RepoHistoryView, {
      global: {
        plugins: [router],
        provide: {
          [repoKey as symbol]: {
            target: ref({ owner: 'alice', name: 'game' }),
            permissions: ref(['checkin']),
            frozen: ref(false),
          },
        },
      },
    })
    await flushPromises()
    return { w, router }
  }

  it('loads repository history on open and appends on load more', async () => {
    const fn = vi.fn((url: string) =>
      Promise.resolve(
        reply(
          url.includes('/authors')
            ? { authors: [] }
            : url.includes('before=')
              ? page([1], null)
              : page([3, 2], 'c1'),
        ),
      ),
    )
    const { w } = await mountView(fn)
    expect(historyUrls(fn)[0]).toBe('/v1/repos/alice/game/history')
    const files = () => w.find('[data-file-summary]').text()
    expect(files()).toContain('2+ files')
    await w
      .findAll('button')
      .find((b) => b.text() === 'Load more')!
      .trigger('click')
    await flushPromises()
    expect(historyUrls(fn)[1]).toBe('/v1/repos/alice/game/history?before=c1')
    expect(files()).toContain('3 files')
    expect(w.text()).not.toContain('Load more')
  })

  it('pages by commit where the server can, keeping the totals of every page', async () => {
    const commits = (id: string, n: number) => [{ id, subject: 's', revision_count: n }]
    const row = (id: number, commit: string) => ({ ...page([id], null).revisions[0], commit })
    const fn = vi.fn((url: string) =>
      Promise.resolve(
        reply(
          url.includes('/capabilities')
            ? { history_commit_unit: true }
            : url.includes('/authors')
              ? { authors: [] }
              : url.includes('before=')
                ? { revisions: [row(1, 'b')], commits: commits('b', 1), next_cursor: null }
                : { revisions: [row(2, 'a')], commits: commits('a', 150), next_cursor: 'c1' },
        ),
      ),
    )
    const { w } = await mountView(fn)
    await w
      .findAll('button')
      .find((b) => b.text() === 'Load more')!
      .trigger('click')
    await flushPromises()
    expect(historyUrls(fn)).toEqual([
      '/v1/repos/alice/game/history?limit=30&unit=commit',
      '/v1/repos/alice/game/history?before=c1&limit=30&unit=commit',
    ])
    expect(w.findComponent(PynHistory).props('fileCounts')).toEqual({ a: 150, b: 1 })
  })

  it("keeps a file's history newest first across pages", async () => {
    const fn = vi.fn((url: string) =>
      Promise.resolve(
        reply(
          url.includes('/authors')
            ? { authors: [] }
            : url.includes('before=')
              ? page([1], null)
              : page([3, 2], 'c1'),
        ),
      ),
    )
    const { w } = await mountView(fn, '/alice/game/history?path=a.ts')
    await w
      .findAll('button')
      .find((b) => b.text() === 'Load more')!
      .trigger('click')
    await flushPromises()
    expect(historyUrls(fn)).toEqual([
      '/v1/repos/alice/game/history?path=a.ts&order=newest',
      '/v1/repos/alice/game/history?path=a.ts&order=newest&before=c1',
    ])
  })

  it('wires the branch picker and browses each row at its commit', async () => {
    const select = vi.fn()
    const fn = vi.fn((url: string, _init?: RequestInit) =>
      Promise.resolve(reply(url.includes('/authors') ? { authors: ['alice'] } : page([1], null))),
    )
    vi.stubGlobal('fetch', fn)
    const router = makeRouter(createMemoryHistory())
    await router.push('/alice/game/history')
    const w = mount(RepoHistoryView, {
      global: {
        plugins: [router],
        provide: {
          [repoKey as symbol]: {
            target: ref({ owner: 'alice', name: 'game' }),
            permissions: ref(['checkin']),
            frozen: ref(false),
            branches: ref([{ name: 'main', isDefault: true }]),
            selectBranch: select,
            reloadBranches: vi.fn(() => Promise.resolve()),
          },
        },
      },
    })
    await flushPromises()
    const history = w.findComponent(PynHistory)
    expect(history.props('title')).toBe('History')
    expect(history.props('branch')).toBeUndefined()
    expect(history.props('newBranchButton')).toBe(true)
    expect(history.props('branchesHref')).toBe('/alice/game/branches')
    expect(history.props('users')).toEqual(['alice'])
    expect(history.props('range')).toBe('all')
    const browse = history.props('browseHref')!
    expect(browse({ id: 1, path: 'a.ts' } as never)).toBe(`/alice/game?branch=${'f'.repeat(40)}`)
    expect(history.props('commitHref')!('f'.repeat(40))).toBe(
      `/alice/game/commit/${'f'.repeat(40)}`,
    )
    history.vm.$emit('selectBranch', 'feature', 'branch')
    expect(select).toHaveBeenCalledWith('feature', 'branch')

    history.vm.$emit('newBranch')
    await flushPromises()
    const dialog = w.findComponent(PynBranchDialog)
    expect(dialog.props('open')).toBe(true)
    dialog.vm.$emit('create', { name: 'topic', from: 'main' })
    await flushPromises()
    const post = fn.mock.calls.find((c) => c[1]?.method === 'POST')!
    expect(JSON.parse(post[1]!.body as string)).toEqual({ name: 'topic', start: 'main' })
    expect(select).toHaveBeenCalledWith('topic')
  })

  it('shows only the subject of a multi-paragraph message behind a toggle until the body is expanded', async () => {
    const body = page([1], null)
    body.revisions[0].message = 'Fix the loader\n\nLonger explanation of the fix.'
    const { w } = await mountView(vi.fn(() => Promise.resolve(reply(body))))
    expect(w.find('li').text()).toContain('Fix the loader')
    const toggle = w.find('button[aria-controls]')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(w.find('#' + toggle.attributes('aria-controls')).text()).toBe(
      'Longer explanation of the fix.',
    )
  })

  it('sends the glob filter, and the path for a per-file entry point', async () => {
    vi.useFakeTimers()
    const fn = vi.fn().mockResolvedValue(reply(page([1], null)))
    const { w } = await mountView(fn)
    await w.find('input').setValue('Content/*.uasset')
    vi.advanceTimersByTime(400)
    vi.useRealTimers()
    await flushPromises()
    expect(historyUrls(fn)[1]).toBe('/v1/repos/alice/game/history?filter=Content%2F*.uasset')
    await mountView(fn, '/alice/game/history?path=a.ts')
    expect(historyUrls(fn)[2]).toBe('/v1/repos/alice/game/history?path=a.ts&order=newest')
  })

  it('filters by author and range through the route and the request', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-24T12:00:00Z'))
    const fn = vi.fn((url: string) =>
      Promise.resolve(
        reply(url.includes('/authors') ? { authors: ['alice', 'bob'] } : page([1], null)),
      ),
    )
    const { w, router } = await mountView(fn)
    const history = w.findComponent(PynHistory)
    expect(fn.mock.calls.map((c) => c[0])).toContain('/v1/repos/alice/game/history/authors')
    expect(history.props('users')).toEqual(['alice', 'bob'])
    expect(history.props('user')).toBe('')

    history.vm.$emit('selectUser', 'bob')
    await flushPromises()
    expect(router.currentRoute.value.query).toMatchObject({ author: 'bob' })
    expect(historyUrls(fn).at(-1)).toBe('/v1/repos/alice/game/history?author=bob')

    history.vm.$emit('selectRange', 'week')
    await flushPromises()
    expect(router.currentRoute.value.query).toMatchObject({ author: 'bob', range: 'week' })
    expect(history.props('range')).toBe('week')
    expect(historyUrls(fn).at(-1)).toBe(
      '/v1/repos/alice/game/history?author=bob&since=2026-11-17T12%3A00%3A00.000Z',
    )

    history.vm.$emit('selectUser', '')
    history.vm.$emit('selectRange', 'all')
    await flushPromises()
    expect(router.currentRoute.value.query.author).toBeUndefined()
    expect(router.currentRoute.value.query.range).toBeUndefined()
    expect(historyUrls(fn).at(-1)).toBe('/v1/repos/alice/game/history')
    vi.useRealTimers()
  })

  it('reads the filters from the address and keeps an author the list lacks', async () => {
    const fn = vi.fn((url: string) =>
      Promise.resolve(reply(url.includes('/authors') ? { authors: ['alice'] } : page([1], null))),
    )
    const { w } = await mountView(fn, '/alice/game/history?author=carol&range=bogus')
    const history = w.findComponent(PynHistory)
    expect(historyUrls(fn)[0]).toBe('/v1/repos/alice/game/history?author=carol')
    expect(history.props('users')).toEqual(['carol', 'alice'])
    expect(history.props('range')).toBe('all')
  })

  it('hides the author and range filters for one path, and the author filter without a list', async () => {
    const fn = vi.fn((url: string) =>
      Promise.resolve(
        url.includes('/authors')
          ? reply({ code: 'not_found', message: 'x' }, 404)
          : reply(page([1], null)),
      ),
    )
    const { w } = await mountView(fn, '/alice/game/history?path=a.ts&author=bob')
    const history = w.findComponent(PynHistory)
    expect(historyUrls(fn)[0]).toBe('/v1/repos/alice/game/history?path=a.ts&order=newest')
    expect(history.props('users')).toBeUndefined()
    expect(history.props('range')).toBeUndefined()
    const { w: w2 } = await mountView(fn)
    expect(w2.findComponent(PynHistory).props('users')).toBeUndefined()
    expect(w2.findComponent(PynHistory).props('range')).toBe('all')
  })

  it('shows the server message for a bad pattern', async () => {
    const fn = vi.fn(() =>
      Promise.resolve(reply({ code: 'invalid_request', message: 'bad glob: [' }, 400)),
    )
    const { w } = await mountView(fn, '/alice/game/history?filter=%5B')
    expect(w.find('[role=alert]').text()).toBe('bad glob: [')
  })
})

describe('PynAudit', () => {
  const entries = [
    {
      id: 1,
      at: '2026-10-08T11:00:00Z',
      actor: 'alice',
      hash: 'a'.repeat(64),
      action: 'repo_created',
      detail: 'alice/game',
    },
  ]

  it('shows the repository audit actions and emits the filter and load-more', async () => {
    const w = mount(PynAudit, {
      props: {
        entries,
        filter: { path: '', actor: '', action: '' },
        hasMore: true,
      },
    })
    expect(w.text()).toContain('Repo created')
    expect(w.findAll('option').map((o) => o.attributes('value'))).toEqual(
      expect.arrayContaining(['repo_created', 'repo_updated', 'repo_deleted']),
    )
    await w.find('select').setValue('repo_updated')
    await w.find('form').trigger('submit')
    expect(w.emitted('filter')?.[0]).toEqual([{ path: '', actor: '', action: 'repo_updated' }])
    await w
      .findAll('button')
      .find((b) => b.text().startsWith('Load older'))!
      .trigger('click')
    expect(w.emitted('more')).toHaveLength(1)
  })
})

describe('PynMembers', () => {
  const grantees = [
    { name: 'bob', role: 'writer', source: 'direct' as const },
    { name: 'carol', role: 'admin', source: 'org_owner' as const },
    { name: 'dave', role: 'reader', source: 'team' as const },
  ]
  const roles = ['reader', 'writer']

  it('emits a role change for a direct grant only and explains the others', async () => {
    const w = mount(PynMembers, { props: { grantees, roles } })
    expect(w.findAll('select')).toHaveLength(1)
    await w.find('select').setValue('reader')
    expect(w.emitted('setRole')?.[0]).toEqual([{ name: 'bob', role: 'reader' }])
    expect(w.findAll('[data-role]').map((e) => e.text())).toEqual(['admin', 'reader'])
    const notes = w.findAll('[data-source]').map((e) => e.text())
    expect(notes[0]).toContain('owning the organization')
    expect(notes[1]).toContain('team')
  })

  it('revokes team grants and links the team', async () => {
    const w = mount(PynMembers, {
      props: {
        grantees: [{ name: 'artists', role: 'writer', href: '/studio/-/teams/artists' }],
        roles,
        kind: 'team',
        revocable: true,
      },
    })
    expect(w.find('a').attributes('href')).toBe('/studio/-/teams/artists')
    await w.find('button').trigger('click')
    expect(w.emitted('revoke')?.[0]).toEqual(['artists'])
    expect(mount(PynMembers, { props: { grantees: [], roles, kind: 'team' } }).text()).toBe(
      'No teams.',
    )
  })
})

describe('PynRoles', () => {
  const grants = [{ role: 'reader', permissions: ['read'] }]

  it('emits the edited permissions', async () => {
    const w = mount(PynRoles, { props: { grants, canEdit: true } })
    await w.find('input[aria-label="View audit log for Reader"]').setValue(true)
    await w.find('form').trigger('submit')
    expect(w.emitted('save')?.[0]).toEqual([
      [{ role: 'reader', permissions: ['read', 'view_audit'] }],
    ])
  })

  it('is read only without manage_roles', () => {
    const w = mount(PynRoles, { props: { grants } })
    expect(w.find('input').attributes('disabled')).toBeDefined()
    expect(w.find('button').exists()).toBe(false)
  })
})

describe('PynInvites', () => {
  const invites = [
    {
      id: 'i1',
      role: 'writer',
      created_by: 'alice',
      created_at: '',
      expires_at: '2026-10-11T09:00:00Z',
    },
    {
      id: 'i2',
      role: 'reader',
      created_by: 'alice',
      created_at: '',
      expires_at: '',
      used_by: 'wendy',
    },
  ]

  it('shows the one-time code, revokes only open invitations and creates', async () => {
    const w = mount(PynInvites, {
      props: { invites, roles: ['reader', 'writer'], code: 'pyni_x', adding: true },
    })
    expect(w.find('[role=status]').text()).toContain('shown once')
    expect(w.find('code').text()).toBe('pyni_x')
    expect(w.text()).toContain('used by wendy')
    const revoke = w.findAll('button').filter((b) => b.text() === 'Revoke')
    expect(revoke).toHaveLength(1)
    await revoke[0].trigger('click')
    expect(w.emitted('revoke')?.[0]).toEqual(['i1'])
    await w.find('input[type=number]').setValue('24')
    await w.find('form').trigger('submit')
    expect(w.emitted('create')?.[0]).toEqual([{ role: 'reader', hours: 24 }])
  })
})

describe('blob view', () => {
  const reply = (body: unknown) => new Response(JSON.stringify(body))
  const listing = {
    path: '',
    entries: [{ name: 'docs', path: 'docs', kind: 'folder', mode: 'shared' }],
  }

  async function open(url: string) {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => reply(listing)),
    )
    const router = makeRouter(createMemoryHistory())
    await router.push(url)
    const w = mount(RepoBlobView, {
      global: {
        plugins: [router],
        provide: {
          [repoKey as symbol]: {
            target: ref({ owner: 'alice', name: 'game' }),
            repo: ref(null),
            locks: ref(null),
            permissions: ref(['read', 'lock']),
            frozen: ref(false),
          },
          [sessionKey as symbol]: { user: ref('alice'), admin: ref(false) },
        },
      },
    })
    await flushPromises()
    return { w, router }
  }

  it('redirects a folder opened as a file to the tree view', async () => {
    const { router } = await open('/alice/game/blob/docs')
    expect(router.currentRoute.value.path).toBe('/alice/game/tree/docs')
  })

  it('keeps the not-found state for a path that matches nothing', async () => {
    const { router, w } = await open('/alice/game/blob/missing')
    expect(router.currentRoute.value.path).toBe('/alice/game/blob/missing')
    expect(w.text()).toContain('missing')
  })
})

describe('PynMyLocks', () => {
  const mine = [
    {
      owner: 'alice',
      name: 'game',
      path: 'a.umap',
      acquired_at: '',
      expires_at: '2026-10-08T15:00:00Z',
    },
    {
      owner: 'bob',
      name: 'tools',
      path: 'b.psd',
      acquired_at: '',
      expires_at: '2026-10-08T12:20:00Z',
    },
  ]

  it('shows repository, path, time left and the full expiry on hover', () => {
    const w = mount(PynMyLocks, { props: { locks: mine, now } })
    expect(w.text()).toContain('alice/game')
    expect(w.text()).toContain('a.umap')
    expect(w.text()).toContain('3h 0m')
    expect(w.find('[title^="Expires"]').attributes('title')).toContain('Oct 08 2026')
    expect(w.find('a').attributes('href')).toBe('/alice/game')
  })

  it('emits release for one lock', async () => {
    const w = mount(PynMyLocks, { props: { locks: mine, now } })
    await w.findAll('li button')[1].trigger('click')
    expect(w.emitted('release')?.[0]).toEqual([mine[1]])
  })

  it('asks before releasing all and can be cancelled', async () => {
    const w = mount(PynMyLocks, { props: { locks: mine, now } })
    await w.find('button').trigger('click')
    expect(w.emitted('releaseAll')).toBeUndefined()
    await w
      .findAll('button')
      .find((b) => b.text() === 'Cancel')!
      .trigger('click')
    await w.find('button').trigger('click')
    await w.find('form').trigger('submit')
    expect(w.emitted('releaseAll')).toHaveLength(1)
  })

  it('shows a per-lock failure and the empty state', () => {
    const failures = [{ lock: mine[0], message: 'denied' }]
    const w = mount(PynMyLocks, { props: { locks: mine, failures, now } })
    expect(w.findAll('[role="alert"]').map((a) => a.text())).toEqual(['denied'])
    expect(mount(PynMyLocks, { props: { locks: [] } }).text()).toContain('You hold no locks')
  })
})

describe('releaseEach', () => {
  it('collects failures per lock and keeps going', async () => {
    const locks = [
      { owner: 'a', name: 'r', path: 'x', acquired_at: '', expires_at: '' },
      { owner: 'a', name: 'r', path: 'y', acquired_at: '', expires_at: '' },
      { owner: 'a', name: 'r', path: 'z', acquired_at: '', expires_at: '' },
    ]
    const seen: string[] = []
    const failures = await releaseEach(locks, async (l) => {
      seen.push(l.path)
      if (l.path === 'y') throw new ApiError(403, 'not_lock_holder', 'not the holder')
    })
    expect(seen).toEqual(['x', 'y', 'z'])
    expect(failures).toEqual([{ lock: locks[1], message: 'not the holder' }])
  })

  it('aborts on 401', async () => {
    const lock = { owner: 'a', name: 'r', path: 'x', acquired_at: '', expires_at: '' }
    await expect(
      releaseEach([lock], async () => {
        throw new ApiError(401, 'unauthorized', 'no')
      }),
    ).rejects.toBeInstanceOf(ApiError)
  })
})
