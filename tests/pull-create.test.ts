import {
  PynDiffView,
  PynViewError,
  PynPullRequestForm,
  PynPullRequestList,
  PynRepoShell,
} from '@avalon-initiative/pyn-common-ui'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { diffCounts } from '../src/state/pull.state'
import { repo as repoInfo, rootListing, summary } from './fixtures/landing-data'
import { jsonLater as json, stubFetch } from './helpers/http'
import { mountApp } from './helpers/app'

const repo = { ...repoInfo, owner: 'acme', name: 'game' }
const branch = (name: string, isDefault = false) => ({
  name,
  commit: 'a'.repeat(40),
  default: isDefault,
  created_at: '2026-10-01T09:00:00Z',
  created_by: 'bob',
})
const pull = (number: number, extra: object = {}) => ({
  number,
  title: `Change ${number}`,
  state: 'open',
  draft: false,
  author: { user: 'bob' },
  base: 'main',
  head: 'feature',
  opened_at: '2026-11-01T10:00:00Z',
  comments: 0,
  ...extra,
})
const detail = (number: number) => ({
  ...pull(number),
  body: '',
  commits: 1,
  changed_files: 1,
  additions: 1,
  deletions: 0,
  locks: [],
  participants: [],
  base_commit: 'b'.repeat(40),
  head_commit: 'h'.repeat(40),
  review: {
    rule: {
      required_approvals: 0,
      dismiss_stale_approvals: false,
      block_on_requested_changes: false,
    },
    approvals: 0,
    stale_approvals: 0,
    changes_requested_by: [],
    reviewers: [],
    requested_reviewers: [],
    unresolved_threads: 0,
    blocked_by: null,
  },
})
const diffFile = (path: string, additions: number, deletions: number) => ({
  path,
  status: 'modified',
  additions,
  deletions,
  binary: false,
  too_large: false,
  mode: 'shared',
  hunks: [],
})
const diff = {
  base: 'main',
  base_commit: 'b'.repeat(40),
  head: 'feature',
  head_commit: 'h'.repeat(40),
  from_commit: 'b'.repeat(40),
  files: [diffFile('a.txt', 3, 1), diffFile('b.txt', 2, 0)],
  truncated: false,
}

type Call = { url: string; method: string; body?: unknown }
type Reply = (path: string, method: string, url: string) => Promise<Response> | undefined

function stubServer(calls: Call[], reply: Reply, permissions = ['read', 'checkin']) {
  stubFetch((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    const [path] = url.split('?') as [string]
    const own = reply(path, method, url)
    if (own) return own
    if (path === '/v1/session')
      return json({ user: 'bob', csrf_token: 't', expires_at: '2030-01-01T00:00:00Z' })
    if (path === '/v1/setup') return json({ initialised: true })
    if (path === '/v1/me') return json({ user: 'bob', admin: false })
    if (path === '/v1/server') return json({ version: '0', revision: 'x' })
    if (path === '/v1/repos/acme/game') return json(repo)
    if (path === '/v1/repos/acme/game/me') return json({ permissions })
    if (path === '/v1/repos/acme/game/branches')
      return json({ branches: [branch('main', true), branch('feature')], next_after: null })
    if (path === '/v1/repos/acme/game/tags') return json([])
    if (path === '/v1/repos/acme/game/locks') return json({ locks: [], next_after: null })
    if (path === '/v1/repos/acme/game/pulls' && method === 'GET')
      return json({ pulls: [pull(1)], next_before: 1, total: 140 })
    if (path === '/v1/repos/acme/game/diff') return json(diff)
    if (path === '/v1/repos/acme/game/tree') return json(rootListing)
    if (path === '/v1/repos/acme/game/summary') return json(summary)
    if (path === '/v1/orgs/acme') return json({ code: 'org_not_found' }, 404)
    if (path.startsWith('/v1/owners/')) return json({ frozen: false })
    return json({ code: 'not_found', message: 'x' }, 404)
  })
}

async function openApp(path: string, reply: Reply = () => undefined, permissions?: string[]) {
  const calls: Call[] = []
  stubServer(calls, reply, permissions)
  const { w, router } = await mountApp(path)
  await flushPromises()
  return { w, router, calls }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('open pull request count', () => {
  it('takes the tab count from the server total', async () => {
    const { w, calls } = await openApp('/acme/game')
    expect(w.findComponent(PynRepoShell).props('pullCount')).toBe(140)
    expect(
      calls.filter((c) => c.url.startsWith('/v1/repos/acme/game/pulls')).map((c) => c.url),
    ).toEqual(['/v1/repos/acme/game/pulls?state=open&limit=1'])
  })

  it('counts a comparison', () => {
    expect(diffCounts(diff as never)).toEqual({
      files: 2,
      additions: 5,
      deletions: 1,
      truncated: false,
    })
  })
})

describe('new pull request', () => {
  it('links the list to the create page for a checkin only', async () => {
    const { w } = await openApp('/acme/game/pulls')
    expect(w.findComponent(PynPullRequestList).props('newHref')).toBe('/acme/game/pulls/new')
    const reader = await openApp('/acme/game/pulls', undefined, ['read'])
    expect(reader.w.findComponent(PynPullRequestList).props('newHref')).toBeUndefined()
  })

  it('compares the branches and opens the new pull request', async () => {
    const { w, router, calls } = await openApp('/acme/game/pulls/new?head=feature', (p, m) =>
      p === '/v1/repos/acme/game/pulls' && m === 'POST'
        ? json(detail(9))
        : p === '/v1/repos/acme/game/pulls/9'
          ? json(detail(9))
          : undefined,
    )
    const form = w.findComponent(PynPullRequestForm)
    expect(form.props('branches').map((b: { name: string }) => b.name)).toEqual(['main', 'feature'])
    expect(form.props('head')).toBe('feature')
    expect(form.props('cancelHref')).toBe('/acme/game/pulls')
    expect(
      calls.some((c) => c.url === '/v1/repos/acme/game/diff?head=feature&merge_base=true'),
    ).toBe(true)
    expect(form.text()).toContain('2 files changed')
    form.vm.$emit('submit', { title: 'T', body: 'B', draft: true, base: '', head: 'feature' })
    await flushPromises()
    const post = calls.find((c) => c.method === 'POST')!
    expect(post.url).toBe('/v1/repos/acme/game/pulls')
    expect(post.body).toEqual({ title: 'T', body: 'B', draft: true, head: 'feature' })
    expect(router.currentRoute.value.path).toBe('/acme/game/pulls/9')
  })

  it('links the open pull request the server says already exists', async () => {
    const { w, calls } = await openApp('/acme/game/pulls/new', (p, m) =>
      p === '/v1/repos/acme/game/pulls' && m === 'POST'
        ? json({ code: 'pull_request_exists', message: 'exists', pull_request: 4 }, 409)
        : undefined,
    )
    w.findComponent(PynPullRequestForm).vm.$emit('submit', {
      title: 'T',
      body: '',
      draft: false,
      base: '',
      head: 'feature',
    })
    await flushPromises()
    expect(calls.at(-1)!.method).toBe('POST')
    expect(w.text()).toContain('A pull request already exists')
    expect(w.find('a[href="/acme/game/pulls/4"]').exists()).toBe(true)
    expect(w.findComponent(PynPullRequestForm).props('error')).toBeUndefined()
  })

  it('shows another refusal on the form', async () => {
    const { w } = await openApp('/acme/game/pulls/new', (p, m) =>
      p === '/v1/repos/acme/game/pulls' && m === 'POST'
        ? json({ code: 'invalid_request', message: 'nothing to merge' }, 400)
        : undefined,
    )
    const form = w.findComponent(PynPullRequestForm)
    form.vm.$emit('submit', { title: 'T', body: '', draft: false, base: '', head: 'feature' })
    await flushPromises()
    expect(form.props('error')).toBeTruthy()
    expect(w.text()).not.toContain('A pull request already exists')
  })
})

describe('new pull request files', () => {
  const diffUrl = '/v1/repos/acme/game/diff'
  const withHunk = (path: string) => ({
    ...diffFile(path, 1, 0),
    hunks: [
      {
        header: '@@ -1,1 +1,2 @@',
        old_start: 1,
        old_lines: 1,
        new_start: 1,
        new_lines: 2,
        hidden_before: 0,
        hidden_after: 0,
        lines: [{ kind: 'add', old_no: null, new_no: 1, text: 'x' }],
      },
    ],
  })
  const deferred = () => {
    let done!: (r: Response) => void
    const promise = new Promise<Response>((r) => (done = r))
    return {
      promise,
      reject: () => done(new Response('{"code":"internal","message":"late"}', { status: 500 })),
      resolve: (body: unknown) =>
        done(
          new Response(JSON.stringify(body), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        ),
    }
  }

  it('shows the diff below the form without review actions', async () => {
    const { w } = await openApp('/acme/game/pulls/new?head=feature')
    const view = w.findComponent(PynDiffView)
    expect(view.props('files').map((f: { path: string }) => f.path)).toEqual(['a.txt', 'b.txt'])
    expect(view.props('discussion')).toBeUndefined()
    expect(view.props('loading')).toBe(false)
    expect(w.findComponent(PynPullRequestForm).element.compareDocumentPosition(view.element)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })

  it('shows no diff until a compare branch is chosen', async () => {
    const { w, calls } = await openApp('/acme/game/pulls/new')
    expect(w.findComponent(PynDiffView).exists()).toBe(false)
    expect(calls.some((c) => c.url.startsWith(diffUrl))).toBe(false)
  })

  it('submits while the diff is still loading', async () => {
    const slow = deferred()
    const { w, router, calls } = await openApp('/acme/game/pulls/new?head=feature', (p, m) =>
      p === diffUrl
        ? slow.promise
        : p === '/v1/repos/acme/game/pulls' && m === 'POST'
          ? json(detail(9))
          : p === '/v1/repos/acme/game/pulls/9'
            ? json(detail(9))
            : undefined,
    )
    expect(w.findComponent(PynDiffView).props('loading')).toBe(true)
    w.findComponent(PynPullRequestForm).vm.$emit('submit', {
      title: 'T',
      body: '',
      draft: false,
      base: '',
      head: 'feature',
    })
    await flushPromises()
    expect(calls.some((c) => c.method === 'POST')).toBe(true)
    expect(router.currentRoute.value.path).toBe('/acme/game/pulls/9')
  })

  it('keeps the form usable when the diff fails', async () => {
    const { w, calls } = await openApp('/acme/game/pulls/new?head=feature', (p, m) =>
      p === diffUrl
        ? json({ code: 'internal', message: 'boom' }, 500)
        : p === '/v1/repos/acme/game/pulls' && m === 'POST'
          ? json(detail(9))
          : p === '/v1/repos/acme/game/pulls/9'
            ? json(detail(9))
            : undefined,
    )
    expect(w.findComponent(PynDiffView).props('error')).toBe('boom')
    expect(w.findComponent(PynPullRequestForm).props('error')).toBeUndefined()
    w.findComponent(PynPullRequestForm).vm.$emit('submit', {
      title: 'T',
      body: '',
      draft: false,
      base: '',
      head: 'feature',
    })
    await flushPromises()
    expect(calls.some((c) => c.method === 'POST')).toBe(true)
  })

  it('never shows the diff of the previous branches', async () => {
    const first = deferred()
    const second = deferred()
    const { w } = await openApp('/acme/game/pulls/new?head=feature', (p, _m, url) =>
      p !== diffUrl ? undefined : url.includes('head=other') ? second.promise : first.promise,
    )
    const form = w.findComponent(PynPullRequestForm)
    form.vm.$emit('update:head', 'other')
    await flushPromises()
    second.resolve({ ...diff, head: 'other', files: [withHunk('new.txt')] })
    await flushPromises()
    first.resolve({ ...diff, files: [withHunk('old.txt')] })
    await flushPromises()
    const paths = w
      .findComponent(PynDiffView)
      .props('files')
      .map((f: { path: string }) => f.path)
    expect(paths).toEqual(['new.txt'])
  })

  it('clears the old diff while the next one loads', async () => {
    const next = deferred()
    const { w } = await openApp('/acme/game/pulls/new?head=feature', (p, _m, url) =>
      p === diffUrl && url.includes('head=other') ? next.promise : undefined,
    )
    expect(w.findComponent(PynDiffView).props('files')).toHaveLength(2)
    w.findComponent(PynPullRequestForm).vm.$emit('update:head', 'other')
    await flushPromises()
    expect(w.findComponent(PynDiffView).props('files')).toHaveLength(0)
    expect(w.findComponent(PynDiffView).props('loading')).toBe(true)
  })

  it('drops a diff that arrives after moving to another repository', async () => {
    const late = deferred()
    const other = { ...repo, name: 'other' }
    const { w, router } = await openApp('/acme/game/pulls/new?head=feature', (p) => {
      if (p === diffUrl) return late.promise
      if (p === '/v1/repos/acme/other') return json(other)
      if (p === '/v1/repos/acme/other/me') return json({ permissions: ['read', 'checkin'] })
      if (p === '/v1/repos/acme/other/branches')
        return json({ branches: [branch('main', true), branch('feature')], next_after: null })
      if (p === '/v1/repos/acme/other/diff')
        return json({ ...diff, files: [withHunk('other.txt')] })
      if (p.startsWith('/v1/repos/acme/other/')) return json([])
      return undefined
    })
    await router.push('/acme/other/pulls/new?head=feature')
    await flushPromises()
    late.resolve({ ...diff, files: [withHunk('game.txt')] })
    await flushPromises()
    const paths = w
      .findComponent(PynDiffView)
      .props('files')
      .map((f: { path: string }) => f.path)
    expect(paths).toEqual(['other.txt'])
  })

  it('reads the lines of an expand from the repository the diff came from', async () => {
    const { w, calls } = await openApp('/acme/game/pulls/new?head=feature', (p) =>
      p === diffUrl
        ? json({
            ...diff,
            files: [
              {
                ...withHunk('a.txt'),
                hunks: [{ ...withHunk('a.txt').hunks[0]!, hidden_after: 5 }],
              },
            ],
          })
        : p === '/v1/repos/acme/game/lines'
          ? json({ start: 2, lines: ['b', 'c'] })
          : undefined,
    )
    w.findComponent(PynDiffView).vm.$emit('expand', {
      path: 'a.txt',
      hunk: 0,
      position: 'after',
      direction: 'down',
    })
    await flushPromises()
    const call = calls.find((c) => c.url.startsWith('/v1/repos/acme/game/lines'))!
    expect(call.url).toContain(`rev=${'h'.repeat(40)}`)
    expect(w.findComponent(PynDiffView).props('files')[0]!.hunks[0]!.lines).toHaveLength(3)
  })

  it('sends one comparison when the page opens with a branch', async () => {
    const { calls } = await openApp('/acme/game/pulls/new?head=feature')
    expect(calls.filter((c) => c.url.startsWith(diffUrl))).toHaveLength(1)
  })

  it('waits for the branch list before comparing', async () => {
    const slow = deferred()
    const { w, calls } = await openApp('/acme/game/pulls/new?head=feature', (p) =>
      p === '/v1/repos/acme/game/branches' ? slow.promise : undefined,
    )
    expect(calls.filter((c) => c.url.startsWith(diffUrl))).toHaveLength(0)
    slow.resolve({ branches: [branch('main', true), branch('feature')], next_after: null })
    await flushPromises()
    expect(calls.filter((c) => c.url.startsWith(diffUrl))).toHaveLength(1)
    expect(w.findComponent(PynDiffView).props('files')).toHaveLength(2)
  })

  it('keeps what was typed when the diff answers 401', async () => {
    let answer!: (r: Awaited<ReturnType<typeof json>>) => void
    const slow = new Promise<Awaited<ReturnType<typeof json>>>((r) => (answer = r))
    const { w } = await openApp('/acme/game/pulls/new?head=feature', (p) =>
      p === diffUrl ? slow : undefined,
    )
    const title = () => w.findComponent(PynPullRequestForm).find('input[type="text"]')
    await title().setValue('My title')
    answer(await json({ code: 'unauthenticated', message: 'no' }, 401))
    await flushPromises()
    expect((title().element as HTMLInputElement).value).toBe('My title')
    expect(w.findComponent(PynDiffView).props('error')).toBeTruthy()
  })

  it('ignores an expand failure that arrives for other branches', async () => {
    const lines = deferred()
    const { w } = await openApp('/acme/game/pulls/new?head=feature', (p) =>
      p === diffUrl
        ? json({
            ...diff,
            files: [
              {
                ...withHunk('a.txt'),
                hunks: [{ ...withHunk('a.txt').hunks[0]!, hidden_after: 5 }],
              },
            ],
          })
        : p === '/v1/repos/acme/game/lines'
          ? lines.promise
          : undefined,
    )
    w.findComponent(PynDiffView).vm.$emit('expand', {
      path: 'a.txt',
      hunk: 0,
      position: 'after',
      direction: 'down',
    })
    await flushPromises()
    w.findComponent(PynPullRequestForm).vm.$emit('update:head', 'other')
    await flushPromises()
    lines.reject()
    await flushPromises()
    expect(w.findComponent(PynViewError).exists()).toBe(false)
  })
})
