import {
  PynBranchDialog,
  PynCommentForm,
  PynPullCommits,
  PynPullRequestList,
  PynPullRequestPage,
  PynReviewRuleSettings,
  personHrefKey,
} from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { repoKey, sessionKey } from '../src/state/context.state'
import {
  applyExpand,
  expandRange,
  readViewed,
  toDiffFile,
  viewedPaths,
  writeViewed,
} from '../src/state/pull-diff.state'
import {
  pullAbilities,
  pullListView,
  pullStatus,
  reviewerCandidates,
  toPull,
  toPullCommit,
  toPullEvent,
  toPullEvents,
  toPullSummary,
  withPullStatus,
} from '../src/state/pull.state'
import { profileHref } from '../src/state/links.state'
import { twoFactorDue } from '../src/state/two-factor.state'
import { withRepoTabs } from '../src/state/repo-tabs.state'
import type { ServerDiffFile, ServerDiffHunk } from '../src/types/pull.types'
import { resetPreferences } from '../src/state/preferences.state'
import { fetchPreferences } from '../src/api/preferences'
import RepoPullView from '../src/views/RepoPullView.vue'
import RepoPullsView from '../src/views/RepoPullsView.vue'
import RepoRulesView from '../src/views/RepoRulesView.vue'
import { mountApp } from './helpers/app'
import { jsonLater, stubFetch } from './helpers/http'
import { repo as landingRepo } from './fixtures/landing-data'

const who = (user: string) => ({ user })
const summary = (number: number, state = 'open', extra: object = {}) => ({
  number,
  title: `Change ${number}`,
  state,
  draft: false,
  author: who('bob'),
  base: 'main',
  head: `topic-${number}`,
  opened_at: '2026-11-01T10:00:00Z',
  comments: 0,
  ...extra,
})
const reviewStatus = (extra: object = {}) => ({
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
  ...extra,
})
const detail = (extra: object = {}) => ({
  ...summary(7),
  body: 'Why',
  commits: 2,
  changed_files: 1,
  additions: 3,
  deletions: 1,
  locks: [],
  participants: [who('bob')],
  base_commit: 'b'.repeat(40),
  head_commit: 'h'.repeat(40),
  outcome: 'merge',
  review: reviewStatus(),
  ...extra,
})

const context = (no: number, newNo: number) => ({
  kind: 'context' as const,
  old_no: no,
  new_no: newNo,
  text: `l${newNo}`,
})
const hunk = (old: number, nu: number, lines: ServerDiffHunk['lines'], extra = {}) => ({
  header: `@@ -${old},${lines.filter((l) => l.kind !== 'add').length} +${nu},${lines.filter((l) => l.kind !== 'delete').length} @@ fn`,
  old_start: old,
  old_lines: lines.filter((l) => l.kind !== 'add').length,
  new_start: nu,
  new_lines: lines.filter((l) => l.kind !== 'delete').length,
  lines,
  hidden_before: 0,
  hidden_after: 0,
  ...extra,
})
// Lines 1-9 hidden, a hunk at 10-12 (one line added after 10), 13-19 hidden, a hunk at 20-21, then 5 more.
const file = (): ServerDiffFile => ({
  path: 'src/a.rs',
  status: 'modified',
  additions: 1,
  deletions: 0,
  binary: false,
  too_large: false,
  mode: 'shared',
  file_mode: '100644',
  new_content: 'n1',
  old_content: 'o1',
  hunks: [
    hunk(10, 10, [context(10, 10), { kind: 'add', new_no: 11, text: 'new' }, context(11, 12)], {
      hidden_before: 9,
    }),
    hunk(19, 20, [context(19, 20), context(20, 21)], { hidden_before: 7, hidden_after: 5 }),
  ],
})

describe('pull request mapping', () => {
  it('maps a summary without review state or change counts', () => {
    const s = toPullSummary(summary(3, 'merged', { merged_at: '2026-11-02T10:00:00Z' }) as never)
    expect(s).toMatchObject({ number: 3, state: 'merged', review: 'none', additions: 0 })
    expect(s.href).toBeUndefined()
    expect(s.draft).toBe(false)
    expect(toPullSummary(summary(4, 'open', { draft: true }) as never).draft).toBe(true)
    expect(toPull(detail({ draft: true }) as never).draft).toBe(true)
  })

  it('maps the detail and leaves review fields unset', () => {
    const p = toPull(
      detail({
        outcome: null,
        conflicts: [
          { path: 'a', kind: 'content' },
          { path: 'b', kind: 'binary', mode: 'exclusive' },
        ],
      }) as never,
    )
    expect(p).toMatchObject({ additions: 3, deletions: 1, commits: 2, changed_files: 1 })
    expect(p.outcome).toBeUndefined()
    expect(p.conflicts).toEqual([
      { path: 'a', kind: 'content', mode: undefined },
      { path: 'b', kind: 'binary', mode: 'exclusive' },
    ])
    expect(p.approvals).toBeUndefined()
    expect(p.threads).toBeUndefined()
  })

  it('carries a commit signature verification when the server sends one', () => {
    const c = {
      id: 'c1',
      message: 'Fix',
      author: { name: 'alice' },
      committed_at: '2026-11-02T10:00:00Z',
    }
    const verification = { state: 'verified', signer: 'alice' }
    expect(toPullCommit({ ...c, verification } as never).verification).toEqual(verification)
    expect(toPullCommit(c as never).verification).toBeUndefined()
  })

  it('maps diff files to the library shape', () => {
    const f = toDiffFile({ ...file(), old_path: 'src/old.rs', too_large: true })
    expect(f).toMatchObject({ oldPath: 'src/old.rs', tooLarge: true, mode: 'shared', lock: null })
    expect(f.hunks[0]).toMatchObject({ hiddenBefore: 9, hiddenAfter: 0 })
    expect(f.hunks[0]!.lines[1]).toEqual({ kind: 'add', oldNo: undefined, newNo: 11, text: 'new' })
  })
})

describe('pull request list query', () => {
  const all = [
    toPullSummary(summary(1) as never),
    toPullSummary(summary(2, 'merged') as never),
    toPullSummary(summary(3, 'closed', { author: who('carol') }) as never),
  ]

  it('reads the tab from is: and rewrites it', () => {
    expect(pullStatus('is:open')).toBe('open')
    expect(pullStatus('is:merged fix')).toBe('closed')
    expect(pullStatus('fix')).toBe('open')
    expect(withPullStatus('fix is:open author:bob', 'closed')).toBe('is:closed fix author:bob')
    expect(withPullStatus('is:draft is:merged', 'open')).toBe('is:open is:draft')
  })

  it('filters by tab and qualifiers and counts both tabs', () => {
    expect(pullListView(all, 'is:open').rows.map((p) => p.number)).toEqual([1])
    expect(pullListView(all, 'is:closed').rows.map((p) => p.number)).toEqual([2, 3])
    const carol = pullListView(all, 'is:closed author:carol')
    expect(carol.rows.map((p) => p.number)).toEqual([3])
    expect(carol.counts).toEqual({ open: 0, closed: 1 })
  })
})

describe('pull request abilities', () => {
  it('lets the author manage and checkin merge, and nobody on a frozen owner', () => {
    expect(pullAbilities(['read'], 'bob', 'bob', false)).toMatchObject({
      canMerge: false,
      canManage: true,
      canForceUnlock: false,
      canComment: true,
    })
    expect(pullAbilities(['read', 'checkin'], 'al', 'bob', false).canMerge).toBe(true)
    expect(pullAbilities(['read'], 'al', 'bob', false).canManage).toBe(false)
    expect(pullAbilities(['read', 'checkin'], 'bob', 'bob', true)).toMatchObject({
      canMerge: false,
      canManage: false,
      canForceUnlock: false,
      canComment: false,
      canApprove: false,
      canDismiss: false,
      canRequestReviewers: false,
    })
  })

  it('lets force_unlock force unlock without checkin, and only a signed-in reader comment', () => {
    expect(pullAbilities(['read', 'force_unlock'], 'al', 'bob', false)).toMatchObject({
      canForceUnlock: true,
      canMerge: false,
    })
    expect(pullAbilities(['read', 'force_unlock'], 'al', 'bob', true).canForceUnlock).toBe(false)
    expect(pullAbilities(['read'], '', 'bob', false).canComment).toBe(false)
  })
})

describe('diff expand', () => {
  it('loads the lines above the first hunk, joining them to it', () => {
    const f = file()
    const up = { path: f.path, hunk: 0, direction: 'up' as const, position: 'before' as const }
    expect(expandRange(f, up)).toEqual({ start: 1, end: 9 })
    const next = applyExpand(f, up, 1, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'])
    expect(next.hunks[0]).toMatchObject({ old_start: 1, new_start: 1, hidden_before: 0 })
    expect(next.hunks[0]!.lines[0]).toEqual({ kind: 'context', old_no: 1, new_no: 1, text: 'a' })
    expect(next.hunks[0]!.header).toBe('@@ -1,11 +1,12 @@ fn')
  })

  it('loads part of a gap from either side with the old numbers offset', () => {
    const f = file()
    f.hunks[1]!.hidden_after = 0
    const down = { path: f.path, hunk: 1, direction: 'down' as const, position: 'before' as const }
    expect(expandRange(f, down, 3)).toEqual({ start: 13, end: 15 })
    const d = applyExpand(f, down, 13, ['x', 'y', 'z'])
    expect(d.hunks[0]!.lines.at(-1)).toEqual({ kind: 'context', old_no: 14, new_no: 15, text: 'z' })
    expect(d.hunks[1]!.hidden_before).toBe(4)
    const up = { path: f.path, hunk: 1, direction: 'up' as const, position: 'before' as const }
    expect(expandRange(d, up, 3)).toEqual({ start: 17, end: 19 })
    const u = applyExpand(d, up, 17, ['p', 'q', 'r'])
    expect(u.hunks[1]).toMatchObject({ old_start: 16, new_start: 17, hidden_before: 1 })
  })

  it('joins two hunks once the gap between them is loaded', () => {
    const f = file()
    const all = { path: f.path, hunk: 1, direction: 'all' as const, position: 'before' as const }
    expect(expandRange(f, all)).toEqual({ start: 13, end: 19 })
    const j = applyExpand(f, all, 13, ['1', '2', '3', '4', '5', '6', '7'])
    expect(j.hunks).toHaveLength(1)
    expect(j.hunks[0]).toMatchObject({ old_lines: 11, new_lines: 12, hidden_after: 5 })
    expect(j.hunks[0]!.lines.map((l) => l.new_no)).toEqual([
      10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21,
    ])
  })

  it('starts an empty side at its first line once context is added', () => {
    const f = file()
    f.hunks = [
      hunk(10, 11, [{ kind: 'add', new_no: 11, text: 'new' }], { old_start: 10, hidden_after: 5 }),
    ]
    const down = { path: f.path, hunk: 0, direction: 'down' as const, position: 'after' as const }
    const t = applyExpand(f, down, 12, ['a', 'b'])
    expect(t.hunks[0]!.lines.at(-1)).toMatchObject({ old_no: 12, new_no: 13 })
    expect(t.hunks[0]!.header).toBe('@@ -11,2 +11,3 @@ fn')
  })

  it('loads the gap above the last hunk from its own controls despite trailing lines', () => {
    const f = file()
    const down = { path: f.path, hunk: 1, direction: 'down' as const, position: 'before' as const }
    expect(expandRange(f, down, 3)).toEqual({ start: 13, end: 15 })
  })

  it('ignores an after control that is not below the last hunk or has nothing hidden', () => {
    const f = file()
    const after = { path: f.path, hunk: 0, direction: 'down' as const, position: 'after' as const }
    expect(expandRange(f, after)).toBeNull()
    expect(applyExpand(f, after, 13, ['x'])).toBe(f)
    f.hunks[1]!.hidden_after = 0
    expect(expandRange(f, { ...after, hunk: 1 })).toBeNull()
  })

  it('loads the trailing lines after the last hunk', () => {
    const f = file()
    const down = { path: f.path, hunk: 1, direction: 'down' as const, position: 'after' as const }
    expect(expandRange(f, down)).toEqual({ start: 22, end: 26 })
    const t = applyExpand(f, down, 22, ['a', 'b', 'c', 'd', 'e'])
    expect(t.hunks[1]).toMatchObject({ hidden_after: 0, new_lines: 7 })
    expect(t.hunks[1]!.lines.at(-1)).toMatchObject({ old_no: 25, new_no: 26 })
  })
})

describe('viewed marks', () => {
  afterEach(() => localStorage.clear())

  it('keeps a mark only while the file is unchanged', () => {
    const f = file()
    writeViewed('acme/game#7', [f.path], [f])
    expect(viewedPaths(readViewed('acme/game#7'), [f])).toEqual([f.path])
    expect(viewedPaths(readViewed('acme/game#7'), [{ ...f, new_content: 'n2' }])).toEqual([])
    writeViewed('acme/game#7', [], [f])
    expect(localStorage.getItem('pyn.pull-viewed.acme/game#7')).toBeNull()
  })
})

describe('repository tabs', () => {
  it('puts Pull requests after Code', () => {
    const tabs = withRepoTabs([
      { section: '', label: 'Code' },
      { section: 'locks', label: 'Locks' },
    ])
    expect(tabs[1]).toEqual({ section: 'pulls', label: 'Pull requests', icon: 'pull-request' })
  })
})

vi.mock('../src/api/preferences', () => ({
  fetchPreferences: vi.fn(() => Promise.resolve({ comment_order: 'oldest_first' })),
  updatePreferences: vi.fn(),
}))

type Reply = (url: string, init?: RequestInit) => unknown

async function mountAt(
  url: string,
  component: typeof RepoPullView | typeof RepoPullsView,
  reply: Reply,
  opts: { permissions?: string[]; user?: string; attach?: boolean } = {},
) {
  const calls: { url: string; method: string; body?: unknown }[] = []
  stubFetch((u: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    calls.push({ url: u, method, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    const out = reply(u, init)
    if (out instanceof Promise) return out
    return Promise.resolve(
      out instanceof Response ? out : new Response(JSON.stringify(out ?? {}), { status: 200 }),
    )
  })
  const router = makeRouter(createMemoryHistory())
  await router.push(url)
  const reloadBranches = vi.fn(() => Promise.resolve())
  const name = ref('game')
  const w = mount(component, {
    attachTo: opts.attach ? document.body : undefined,
    global: {
      plugins: [router],
      provide: {
        [sessionKey as symbol]: {
          user: ref(opts.user ?? 'al'),
          admin: ref(false),
          expire: vi.fn(),
        },
        [personHrefKey as symbol]: profileHref,
        [repoKey as symbol]: {
          target: computed(() => ({ owner: 'acme', name: name.value })),
          permissions: ref(opts.permissions ?? ['read', 'checkin']),
          frozen: ref(false),
          locks: ref(null),
          reloadBranches,
          branches: computed(() => [{ name: 'main', isDefault: true }]),
        },
      },
    },
  })
  await flushPromises()
  return { w, calls, router, reloadBranches, name }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('pull request list page', () => {
  it('reads every page and shows the open ones with links', async () => {
    const { w, calls } = await mountAt('/acme/game/pulls', RepoPullsView, (u) =>
      u.includes('before=')
        ? { pulls: [summary(1, 'closed')], next_before: null, total: 3 }
        : { pulls: [summary(3), summary(2, 'merged')], next_before: 2, total: 3 },
    )
    expect(calls.map((c) => c.url)).toEqual([
      '/v1/repos/acme/game/pulls?limit=100',
      '/v1/repos/acme/game/pulls?before=2&limit=100',
    ])
    const list = w.findComponent(PynPullRequestList)
    expect(list.props('pulls').map((p: { number: number }) => p.number)).toEqual([3])
    expect(list.props('pulls')[0].href).toBe('/acme/game/pulls/3')
    expect(list.props('counts')).toEqual({ open: 1, closed: 2 })
    expect(list.props('status')).toBe('open')
  })

  it('says how many of the total it read when the pages run out', async () => {
    const { w, calls } = await mountAt('/acme/game/pulls', RepoPullsView, () => ({
      pulls: [summary(3)],
      next_before: 2,
      total: 1500,
    }))
    expect(calls).toHaveLength(10)
    expect(w.text()).toContain('Showing the newest 10 of 1500 pull requests.')
  })

  it('reloads for another repository and follows the address', async () => {
    const { w, name, router } = await mountAt('/acme/game/pulls', RepoPullsView, (u) => ({
      pulls: u.includes('/tools/') ? [summary(5)] : [summary(3)],
      next_before: null,
    }))
    name.value = 'tools'
    await flushPromises()
    const list = w.findComponent(PynPullRequestList)
    expect(list.props('pulls')[0].href).toBe('/acme/tools/pulls/5')
    await router.push('/acme/tools/pulls?q=is:closed')
    await flushPromises()
    expect(list.props('query')).toBe('is:closed')
    expect(list.props('status')).toBe('closed')
  })

  it('switches tabs through the is: qualifier in the address', async () => {
    const { w, router } = await mountAt('/acme/game/pulls?q=is:closed', RepoPullsView, () => ({
      pulls: [summary(3), summary(2, 'merged')],
      next_before: null,
    }))
    const list = w.findComponent(PynPullRequestList)
    expect(list.props('status')).toBe('closed')
    list.vm.$emit('update:status', 'open')
    await flushPromises()
    expect(list.props('query')).toBe('is:open')
    expect(router.currentRoute.value.query.q).toBeUndefined()
  })
})

describe('pull request page', () => {
  const candidatePage = (users: string[], next: string | null = null) => ({
    reviewers: users.map(who),
    teams: [],
    next_after: next,
  })
  const refusal = (status: number, code = 'error') =>
    new Response(JSON.stringify({ code, message: 'no' }), { status })
  const olderServer = (u: string) =>
    u.includes('/reviewer-candidates') ? new Response('', { status: 404 }) : undefined
  const candidateUrls = (calls: { url: string }[]) =>
    calls.map((c) => c.url).filter((u) => u.includes('/reviewer-candidates'))
  const requested = (...users: string[]) => ({
    review: reviewStatus({
      requested_reviewers: users.map((u) => ({
        reviewer: who(u),
        requested_by: who('bob'),
        requested_at: '2026-11-01T10:00:00Z',
      })),
    }),
  })

  const routes =
    (pull: object, extra: Reply = () => undefined): Reply =>
    (u, init) =>
      extra(u, init) ??
      (u.includes('/reviewer-candidates')
        ? candidatePage([])
        : u.endsWith('/threads')
          ? []
          : u.endsWith('/events?limit=100')
            ? [
                {
                  id: '1',
                  kind: 'comment',
                  actor: who('al'),
                  at: '2026-11-01T11:00:00Z',
                  body: 'ok',
                },
              ]
            : u.endsWith('/commits')
              ? [
                  {
                    id: 'c'.repeat(40),
                    message: 'Work',
                    author: who('bob'),
                    committed_at: '2026-11-01T10:00:00Z',
                  },
                ]
              : u.endsWith('/diff')
                ? {
                    base: 'main',
                    base_commit: 'b'.repeat(40),
                    head: 'topic-7',
                    head_commit: 'h'.repeat(40),
                    from_commit: 'b'.repeat(40),
                    files: [file()],
                    truncated: false,
                  }
                : u.includes('/lines?')
                  ? {
                      path: 'src/a.rs',
                      commit: 'h',
                      revision: 1,
                      total: 26,
                      start: 22,
                      lines: ['a', 'b'],
                    }
                  : pull)

  /** The whole app around one pull request; `extra` answers first. */
  const appReply = (extra: (path: string, init?: RequestInit) => unknown = () => undefined) => {
    const pullRoutes = routes(detail())
    return (url: string, init?: RequestInit) => {
      const [path] = url.split('?') as [string]
      const first = extra(path, init)
      if (first) return first as Promise<Response>
      if (path === '/v1/session') return jsonLater({ user: 'bob', csrf_token: 't' })
      if (path === '/v1/repos/acme/game') return jsonLater(landingRepo)
      if (path === '/v1/repos/acme/game/me')
        return jsonLater({ permissions: ['read', 'checkin', 'lock'] })
      if (!path.includes('/pulls/7') && !path.endsWith('/diff'))
        return jsonLater({ code: 'not_found', message: 'x' }, 404)
      const got = pullRoutes(url, init)
      return got instanceof Response ? Promise.resolve(got) : jsonLater(got)
    }
  }

  it('does not ask when an expired session or the two-factor deadline ends the page', async () => {
    const ask = vi.fn(() => false)
    vi.stubGlobal('confirm', ask)
    const refusals = [
      [401, 'unauthenticated', '/login'],
      [403, 'two_factor_enrolment_required', '/_/settings/security'],
    ] as const
    for (const [status, code, lands] of refusals) {
      stubFetch(
        appReply((path, init) => {
          if (path === '/v1/setup') return jsonLater({ initialised: true, access_mode: 'private' })
          if (path === '/v1/me/two-factor')
            return jsonLater({
              factors: [],
              recovery_codes_left: 0,
              required: { by: 'server', deadline: '2026-12-01T00:00:00Z', enforced: true },
            })
          if (init?.method === 'POST') return jsonLater({ code, message: 'x' }, status)
        }),
      )
      const { w, router } = await mountApp('/acme/game/pulls/7', document.body)
      const form = w.findComponent(PynCommentForm)
      await form.find('textarea').setValue('Looks good')
      await form.find('form').trigger('submit')
      await vi.waitFor(() => expect(router.currentRoute.value.path).toBe(lands))
      w.unmount()
    }
    expect(ask).not.toHaveBeenCalled()
    twoFactorDue.value = null
  })

  it('asks before text that was not sent is dropped, and not between its own tabs', async () => {
    const ask = vi.fn(() => false)
    vi.stubGlobal('confirm', ask)
    stubFetch(appReply())
    const { w, router } = await mountApp('/acme/game/pulls/7', document.body)
    const at = () => router.currentRoute.value.path
    await w.findComponent(PynCommentForm).find('textarea').setValue('Looks good, but')

    await router.push('/acme/game/pulls/7/files')
    expect(at()).toBe('/acme/game/pulls/7/files')
    await router.push('/acme/game/pulls/7')
    expect(ask).not.toHaveBeenCalled()

    await router.push('/al')
    expect(ask).toHaveBeenCalledTimes(1)
    expect(at()).toBe('/acme/game/pulls/7')
    await router.push('/acme/game/pulls/8')
    expect(ask).toHaveBeenCalledTimes(2)
    expect(at()).toBe('/acme/game/pulls/7')

    ask.mockReturnValue(true)
    await router.push('/al')
    expect(at()).toBe('/al')
    w.unmount()
  })

  it('asks before a reload or closed tab drops unsent text', async () => {
    stubFetch(appReply())
    const { w } = await mountApp('/acme/game/pulls/7', document.body)
    const leave = () => {
      const e = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(e)
      return e.defaultPrevented
    }
    expect(leave()).toBe(false)
    await w.findComponent(PynCommentForm).find('textarea').setValue('Looks good, but')
    expect(leave()).toBe(true)
    w.unmount()
    expect(leave()).toBe(false)
  })

  it('does not call text unsent while it is being sent', async () => {
    stubFetch(
      appReply((_path, init) =>
        init?.method === 'POST' ? new Promise<Response>(() => {}) : undefined,
      ),
    )
    const { w, router } = await mountApp('/acme/game/pulls/7', document.body)
    const ask = vi.fn(() => false)
    vi.stubGlobal('confirm', ask)
    const form = w.findComponent(PynCommentForm)
    await form.find('textarea').setValue('Looks good')
    await form.find('form').trigger('submit')
    const e = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(e)
    expect(e.defaultPrevented).toBe(false)
    await router.push('/al')
    expect(ask).not.toHaveBeenCalled()
    w.unmount()
  })

  it('keeps and guards text typed in the review, title, body, reply and dismiss fields', async () => {
    stubFetch(appReply())
    const { w } = await mountApp('/acme/game/pulls/7', document.body)
    const page = w.findComponent(PynPullRequestPage)
    const leaves = () => {
      const e = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(e)
      return e.defaultPrevented
    }
    expect(leaves()).toBe(false)
    const fields: [string, unknown][] = [
      ['reviewBody', 'Needs work'],
      ['replyDraft', 'Agreed'],
      ['dismissMessage', 'Stale'],
      ['titleDraft', 'A new title'],
      ['bodyDraft', 'New text'],
    ]
    const opens: Record<string, () => void> = {
      reviewBody: () => page.vm.$emit('update:reviewing', true),
      replyDraft: () => page.vm.$emit('replyTo', 1),
      dismissMessage: () => page.vm.$emit('update:dismissing', 5),
    }
    for (const [name, value] of fields) {
      opens[name]?.()
      await flushPromises()
      page.vm.$emit(`update:${name}`, value)
      if (name === 'titleDraft') page.vm.$emit('update:editingTitle', true)
      if (name === 'bodyDraft') page.vm.$emit('update:editingBody', true)
      await flushPromises()
      expect(leaves(), name).toBe(true)
      page.vm.$emit(`update:${name}`, '')
      page.vm.$emit('update:editingTitle', false)
      page.vm.$emit('update:editingBody', false)
      page.vm.$emit('update:reviewing', false)
      page.vm.$emit('replyTo', null)
      page.vm.$emit('update:dismissing', null)
      await flushPromises()
      expect(leaves(), name).toBe(false)
    }
    w.unmount()
  })

  it('shows the overview with the timeline and the viewer abilities', async () => {
    const { w, calls } = await mountAt('/acme/game/pulls/7', RepoPullView, routes(detail()))
    const page = w.findComponent(PynPullRequestPage)
    expect(page.props('tab')).toBe('overview')
    expect(page.props('basePath')).toBe('/acme/game/pulls/7')
    expect(page.props('events')).toHaveLength(1)
    expect(page.props('canMerge')).toBe(true)
    expect(page.props('canManage')).toBe(true)
    expect(calls.map((c) => c.url)).toEqual([
      '/v1/repos/acme/game/pulls/7',
      '/v1/repos/acme/game/pulls/7/threads',
      '/v1/repos/acme/game/pulls/7/reviewer-candidates',
      '/v1/repos/acme/game/pulls/7/events?limit=100',
      '/v1/repos/acme/game/pulls/7/diff',
    ])
  })

  const eventPage = (from: number, n: number) =>
    Array.from({ length: n }, (_, i) => ({
      id: String(from + i),
      kind: 'comment',
      actor: who('al'),
      at: '2026-11-01T11:00:00Z',
      body: 'x',
    }))
  const eventUrls = (calls: { url: string }[]) =>
    calls.map((c) => c.url).filter((u) => u.includes('/events?'))

  it('loads only the first page of events and offers more when it came back full', async () => {
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u) => (u.includes('/events?') ? eventPage(0, 100) : undefined)),
    )
    const page = w.findComponent(PynPullRequestPage)
    expect(eventUrls(calls)).toEqual(['/v1/repos/acme/game/pulls/7/events?limit=100'])
    expect(page.props('events')).toHaveLength(100)
    expect(page.props('hasMoreEvents')).toBe(true)
    expect(page.props('eventsMoreAt')).toBeUndefined()
  })

  it('offers no more after a short first page', async () => {
    const { w } = await mountAt('/acme/game/pulls/7', RepoPullView, routes(detail()))
    expect(w.findComponent(PynPullRequestPage).props('hasMoreEvents')).toBe(false)
  })

  it('loads the next page after the last event and stops after a short one', async () => {
    let release = () => {}
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u) =>
        u.includes('after=99')
          ? new Promise<Response>((done) => {
              release = () => done(new Response(JSON.stringify(eventPage(100, 30))))
            })
          : u.includes('/events?')
            ? eventPage(0, 100)
            : undefined,
      ),
    )
    const page = w.findComponent(PynPullRequestPage)
    page.vm.$emit('moreEvents')
    await flushPromises()
    expect(page.props('eventsBusy')).toBe(true)
    page.vm.$emit('moreEvents')
    release()
    await flushPromises()
    expect(eventUrls(calls)).toEqual([
      '/v1/repos/acme/game/pulls/7/events?limit=100',
      '/v1/repos/acme/game/pulls/7/events?after=99&limit=100',
    ])
    expect(page.props('events')).toHaveLength(130)
    expect(page.props('events')!.at(-1)!.id).toBe('129')
    expect(page.props('eventsBusy')).toBe(false)
    expect(page.props('hasMoreEvents')).toBe(false)
  })

  // A server holding `total` events, to which each action adds one at the end.
  function longTimeline(total: number, from: object = {}) {
    const all: Record<string, unknown>[] = eventPage(0, total)
    const add = (event: object) =>
      all.push({ id: String(all.length), actor: who('al'), at: '2026-11-01T12:00:00Z', ...event })
    return routes(detail(from), (u, init) => {
      const change = /\/(close|reopen|merge)$/.exec(u)?.[1]
      if (change) {
        const state = { close: 'closed', reopen: 'open', merge: 'merged' }[change]!
        add({ kind: change === 'close' ? 'closed' : change === 'reopen' ? 'reopened' : 'merged' })
        return detail({ state })
      }
      if (u.endsWith('/comments') && init?.method === 'POST') {
        add({ kind: 'comment', body: 'Done' })
        return all.at(-1)
      }
      if (u.endsWith('/reviews') && init?.method === 'POST') {
        add({ kind: 'reviewed', review: 3, review_state: 'approve' })
        return { id: 3 }
      }
      if (u.endsWith('/dismiss')) {
        add({ kind: 'review_dismissed', review: 3 })
        return { id: 3 }
      }
      if (u.includes('/reviewers') && init?.method !== 'GET') {
        const kind = init?.method === 'DELETE' ? 'review_request_removed' : 'review_requested'
        add({ kind, subject: who('cy') })
        return {}
      }
      if (!u.includes('/events?')) return undefined
      const after = new URLSearchParams(u.split('?')[1]).get('after')
      return all.filter((e) => after === null || Number(e.id) > Number(after)).slice(0, 100)
    })
  }
  const approve = { state: 'approve', body: '' }

  it('shows a new review on a long conversation behind Load more', async () => {
    const { w, calls } = await mountAt('/acme/game/pulls/7', RepoPullView, longTimeline(250))
    const page = w.findComponent(PynPullRequestPage)
    page.vm.$emit('review', approve)
    await flushPromises()
    expect(page.props('events')).toHaveLength(101)
    expect(page.props('events')!.at(-1)).toMatchObject({ kind: 'reviewed', review: 3 })
    expect(page.props('eventsMoreAt')).toBe(100)
    expect(page.props('hasMoreEvents')).toBe(true)
    expect(eventUrls(calls).at(-1)).toBe('/v1/repos/acme/game/pulls/7/events?after=199&limit=100')
    page.vm.$emit('moreEvents')
    await flushPromises()
    page.vm.$emit('moreEvents')
    await flushPromises()
    const ids = page.props('events')!.map((e) => e.id)
    expect(ids).toEqual(Array.from({ length: 251 }, (_, i) => String(i)))
    expect(page.props('eventsMoreAt')).toBeUndefined()
    expect(page.props('hasMoreEvents')).toBe(false)
  })

  it('keeps the pages already loaded and adds the review after them', async () => {
    const { w } = await mountAt('/acme/game/pulls/7', RepoPullView, longTimeline(150))
    const page = w.findComponent(PynPullRequestPage)
    page.vm.$emit('moreEvents')
    await flushPromises()
    page.vm.$emit('review', approve)
    await flushPromises()
    expect(page.props('events')).toHaveLength(151)
    expect(page.props('hasMoreEvents')).toBe(false)
    expect(page.props('eventsMoreAt')).toBeUndefined()
  })

  it('shows a review submitted from Files changed on the Overview', async () => {
    const { w, router } = await mountAt('/acme/game/pulls/7/files', RepoPullView, longTimeline(120))
    const page = w.findComponent(PynPullRequestPage)
    page.vm.$emit('review', approve)
    await flushPromises()
    await router.push('/acme/game/pulls/7')
    await flushPromises()
    expect(page.props('events')!.at(-1)).toMatchObject({ kind: 'reviewed', review: 3 })
  })

  it.each([
    ['dismiss', { review: 3, message: 'old' }, 'review_dismissed'],
    ['requestReviewer', 'cy', 'review_requested'],
    ['removeReviewer', 'cy', 'review_request_removed'],
  ])('shows the event of %s on a long conversation', async (action, payload, kind) => {
    const { w } = await mountAt('/acme/game/pulls/7', RepoPullView, longTimeline(130))
    const page = w.findComponent(PynPullRequestPage)
    page.vm.$emit(action, payload)
    await flushPromises()
    expect(page.props('events')).toHaveLength(101)
    expect(page.props('events')!.at(-1)).toMatchObject({ kind })
    expect(page.props('eventsMoreAt')).toBe(100)
  })

  const stateChanges = [
    [
      'merge',
      {},
      'merged',
      (w: VueWrapper) => w.findComponent(PynPullRequestPage).vm.$emit('merge', 'allow'),
    ],
    [
      'close',
      {},
      'closed',
      (w: VueWrapper) => w.findComponent(PynCommentForm).vm.$emit('close', ''),
    ],
    [
      'reopen',
      { state: 'closed' },
      'reopened',
      (w: VueWrapper) => w.findComponent(PynPullRequestPage).vm.$emit('reopen'),
    ],
  ] as const

  it.each(stateChanges)(
    'keeps the loaded pages on a long conversation after %s',
    async (_, from, kind, act) => {
      const { w } = await mountAt('/acme/game/pulls/7', RepoPullView, longTimeline(250, from))
      const page = w.findComponent(PynPullRequestPage)
      page.vm.$emit('moreEvents')
      await flushPromises()
      act(w)
      await flushPromises()
      expect(page.props('events')).toHaveLength(201)
      expect(page.props('events')!.at(-1)).toMatchObject({ kind })
      expect(page.props('eventsMoreAt')).toBe(200)
      expect(page.props('hasMoreEvents')).toBe(true)
    },
  )

  it('shows a comment and the close behind Load more on a long conversation', async () => {
    const { w } = await mountAt('/acme/game/pulls/7', RepoPullView, longTimeline(130))
    const page = w.findComponent(PynPullRequestPage)
    w.findComponent(PynCommentForm).vm.$emit('close', 'Done')
    await flushPromises()
    expect(
      page
        .props('events')!
        .slice(100)
        .map((e) => e.kind),
    ).toEqual(['comment', 'closed'])
    expect(page.props('eventsMoreAt')).toBe(100)
    page.vm.$emit('moreEvents')
    await flushPromises()
    const ids = page.props('events')!.map((e) => e.id)
    expect(ids).toEqual(Array.from({ length: 132 }, (_, i) => String(i)))
  })

  it('stops offering more when the cursor does not move', async () => {
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u) => (u.includes('/events?') ? eventPage(0, 100) : undefined)),
    )
    const page = w.findComponent(PynPullRequestPage)
    page.vm.$emit('moreEvents')
    await flushPromises()
    expect(page.props('hasMoreEvents')).toBe(false)
    page.vm.$emit('moreEvents')
    await flushPromises()
    expect(eventUrls(calls)).toHaveLength(2)
    expect(page.props('events')).toHaveLength(100)
  })

  it('lists comments in the account order, oldest first by default', async () => {
    resetPreferences()
    const first = await mountAt('/acme/game/pulls/7', RepoPullView, routes(detail()))
    expect(first.w.findComponent(PynPullRequestPage).props('order')).toBe('oldest_first')
    resetPreferences()
    vi.mocked(fetchPreferences).mockResolvedValueOnce({ comment_order: 'newest_first' })
    const { w } = await mountAt('/acme/game/pulls/7', RepoPullView, routes(detail()))
    expect(w.findComponent(PynPullRequestPage).props('order')).toBe('newest_first')
    resetPreferences()
  })

  it('hides merge and editing from a reader', async () => {
    const { w } = await mountAt('/acme/game/pulls/7', RepoPullView, routes(detail()), {
      permissions: ['read'],
    })
    const page = w.findComponent(PynPullRequestPage)
    expect(page.props('canMerge')).toBe(false)
    expect(page.props('canManage')).toBe(false)
    expect(page.props('editable')).toBe(false)
    expect(page.props('canForceUnlock')).toBe(false)
  })

  it('shows a draft in the notices and marks it ready from the merge box', async () => {
    let answer!: (r: Response) => void
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail({ draft: true }), (u, init) =>
        init?.method === 'PATCH' ? new Promise<Response>((r) => (answer = r)) : undefined,
      ),
      { user: 'bob', permissions: ['read'] },
    )
    const page = w.findComponent(PynPullRequestPage)
    expect(page.props('pull').draft).toBe(true)
    expect(page.props('canMarkReady')).toBe(true)
    expect(w.text()).toContain('This pull request is a draft')
    page.vm.$emit('ready')
    await flushPromises()
    expect(page.props('merging')).toBe(true)
    const patch = calls.find((c) => c.method === 'PATCH')!
    expect(patch.url).toBe('/v1/repos/acme/game/pulls/7')
    expect(patch.body).toEqual({ draft: false })
    answer(new Response(JSON.stringify(detail({ draft: false }))))
    await flushPromises()
    expect(page.props('merging')).toBe(false)
    expect(page.props('pull').draft).toBe(false)
    expect(w.text()).not.toContain('This pull request is a draft')
  })

  it('offers force unlock to force_unlock', async () => {
    const { w } = await mountAt('/acme/game/pulls/7', RepoPullView, routes(detail()), {
      permissions: ['read', 'checkin', 'force_unlock'],
    })
    expect(w.findComponent(PynPullRequestPage).props('canForceUnlock')).toBe(true)
  })

  const unlocks = (calls: { url: string; body?: unknown }[]) =>
    calls.filter((c) => c.url === '/v1/repos/acme/game/force-unlock').map((c) => c.body)
  const pullLoads = (calls: { url: string }[]) =>
    calls.filter((c) => c.url === '/v1/repos/acme/game/pulls/7').length

  it('force unlocks one lock, then reloads the pull request', async () => {
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u) => (u.endsWith('/force-unlock') ? {} : undefined)),
      { permissions: ['read', 'checkin', 'force_unlock'] },
    )
    const page = w.findComponent(PynPullRequestPage)
    page.vm.$emit('forceUnlock', { path: 'a.uasset', reason: 'left' })
    await flushPromises()
    expect(unlocks(calls)).toEqual([{ path: 'a.uasset', reason: 'left' }])
    expect(pullLoads(calls)).toBe(2)
    expect(page.props('unlockBusy')).toBe(false)
    expect(page.props('unlockError')).toBeUndefined()
    expect(page.props('mergeError')).toBeUndefined()
  })

  it('force unlocks every lock with one reason', async () => {
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u) => (u.endsWith('/force-unlock') ? {} : undefined)),
      { permissions: ['read', 'checkin', 'force_unlock'] },
    )
    w.findComponent(PynPullRequestPage).vm.$emit('forceUnlockAll', {
      paths: ['a.uasset', 'b.umap'],
      reason: 'stuck',
    })
    await flushPromises()
    expect(unlocks(calls)).toEqual([
      { path: 'a.uasset', reason: 'stuck' },
      { path: 'b.umap', reason: 'stuck' },
    ])
    expect(pullLoads(calls)).toBe(2)
  })

  it('shows a refused force unlock and reloads what is left', async () => {
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u) =>
        u.endsWith('/force-unlock')
          ? new Response(JSON.stringify({ code: 'forbidden', message: 'missing permission' }), {
              status: 403,
            })
          : undefined,
      ),
      { permissions: ['read', 'checkin', 'force_unlock'] },
    )
    const page = w.findComponent(PynPullRequestPage)
    page.vm.$emit('forceUnlockAll', { paths: ['a.uasset', 'b.umap'], reason: 'stuck' })
    await flushPromises()
    expect(unlocks(calls)).toHaveLength(1)
    expect(page.props('unlockError')).toBeTruthy()
    expect(pullLoads(calls)).toBe(2)
  })

  it('saves the title and the description', async () => {
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u, init) =>
        init?.method === 'PATCH'
          ? detail(JSON.parse(String(init.body)) as Record<string, string>)
          : undefined,
      ),
    )
    const page = w.findComponent(PynPullRequestPage)
    expect(page.props('editable')).toBe(true)
    page.vm.$emit('saveTitle', 'Better')
    await flushPromises()
    expect(calls.at(-1)).toMatchObject({ method: 'PATCH', body: { title: 'Better' } })
    expect(page.props('pull').title).toBe('Better')
    page.vm.$emit('saveBody', 'More')
    await flushPromises()
    expect(calls.at(-1)).toMatchObject({ method: 'PATCH', body: { body: 'More' } })
    expect(page.props('pull').body).toBe('More')
  })

  it('shows a refused title on the editor', async () => {
    const { w } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u, init) =>
        init?.method === 'PATCH'
          ? new Response(JSON.stringify({ code: 'invalid_request', message: 'bad title' }), {
              status: 400,
            })
          : undefined,
      ),
    )
    const page = w.findComponent(PynPullRequestPage)
    page.vm.$emit('saveTitle', '')
    await flushPromises()
    expect(page.props('titleError')).toBeTruthy()
    expect(page.props('titleSaving')).toBe(false)
    page.vm.$emit('editTitle')
    await flushPromises()
    expect(page.props('titleError')).toBeUndefined()
  })

  const comment = { id: '2', kind: 'comment', actor: who('al'), at: '2026-11-02T11:00:00Z' }

  it('posts a comment, adds it to the timeline and clears the form', async () => {
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u, init) =>
        init?.method === 'POST' ? { ...comment, body: 'Looks good' } : undefined,
      ),
    )
    const form = w.findComponent(PynCommentForm)
    expect(form.props('canClose')).toBe(true)
    form.vm.$emit('update:modelValue', 'Looks good')
    form.vm.$emit('submit', 'Looks good')
    await flushPromises()
    expect(calls.at(-1)).toMatchObject({
      method: 'POST',
      url: '/v1/repos/acme/game/pulls/7/comments',
      body: { body: 'Looks good' },
    })
    expect(form.props('modelValue')).toBe('')
    const page = w.findComponent(PynPullRequestPage)
    expect(page.props('events')).toHaveLength(2)
    expect(page.props('pull').comments).toBe(1)
  })

  it('keeps the draft when a comment is refused', async () => {
    const { w } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u, init) =>
        init?.method === 'POST'
          ? new Response(JSON.stringify({ code: 'invalid_request', message: 'empty' }), {
              status: 400,
            })
          : undefined,
      ),
    )
    const form = w.findComponent(PynCommentForm)
    form.vm.$emit('update:modelValue', 'x')
    form.vm.$emit('submit', 'x')
    await flushPromises()
    expect(form.props('modelValue')).toBe('x')
    expect(form.props('error')).toBeTruthy()
  })

  it('comments and then closes for close with comment', async () => {
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u, init) =>
        init?.method !== 'POST'
          ? undefined
          : u.endsWith('/comments')
            ? { ...comment, body: 'Done' }
            : detail({ state: 'closed' }),
      ),
    )
    w.findComponent(PynCommentForm).vm.$emit('close', 'Done')
    await flushPromises()
    expect(calls.filter((c) => c.method === 'POST').map((c) => c.url)).toEqual([
      '/v1/repos/acme/game/pulls/7/comments',
      '/v1/repos/acme/game/pulls/7/close',
    ])
    expect(w.findComponent(PynPullRequestPage).props('pull').state).toBe('closed')
    expect(w.findComponent(PynCommentForm).props('canClose')).toBe(false)
  })

  it('closes without a comment when the text is empty, and hides the form when signed out', async () => {
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u, init) =>
        init?.method === 'POST' ? detail({ state: 'closed' }) : undefined,
      ),
    )
    w.findComponent(PynCommentForm).vm.$emit('close', '  ')
    await flushPromises()
    expect(calls.filter((c) => c.method === 'POST').map((c) => c.url)).toEqual([
      '/v1/repos/acme/game/pulls/7/close',
    ])
    const out = await mountAt('/acme/game/pulls/7', RepoPullView, routes(detail()), { user: '' })
    expect(out.w.findComponent(PynCommentForm).exists()).toBe(false)
  })

  it.each([
    ['merging', {}, 'merge', 'never'],
    ['marking ready', { draft: true }, 'ready', undefined],
    ['reopening', { state: 'closed' }, 'reopen', undefined],
    ['reviewing', {}, 'review', { state: 'approve', body: '' }],
    ['dismissing a review', {}, 'dismiss', { review: 3, message: 'Outdated' }],
  ])('rereads the counts of your work after %s', async (_, extra, event, payload) => {
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(extra), (_u, init) =>
        (init?.method ?? 'GET') === 'GET' ? undefined : { ...detail(), id: 'e9' },
      ),
    )
    w.findComponent(PynPullRequestPage).vm.$emit(event, payload)
    await flushPromises()
    expect(calls.map((c) => c.url)).toContain(
      '/v1/me/pulls?limit=1&relation=assigned_or_review_requested&state=open',
    )
  })

  it('leaves assignment and unknown events out of the timeline', () => {
    const event = { actor: who('al'), at: '2026-12-01T00:00:00Z' }
    const kinds = ['comment', 'assigned', 'unassigned', 'unknown'] as const
    expect(toPullEvents(kinds.map((kind, i) => ({ ...event, id: `e${i}`, kind })))).toMatchObject([
      { id: 'e0' },
    ])
  })

  it('merges with the method and the commits the page loaded', async () => {
    const { w, calls, reloadBranches } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u, init) =>
        init?.method === 'POST' ? detail({ state: 'merged', merge_commit: 'm' }) : undefined,
      ),
    )
    w.findComponent(PynPullRequestPage).vm.$emit('merge', 'never')
    await flushPromises()
    const post = calls.find((c) => c.method === 'POST')!
    expect(post.url).toBe('/v1/repos/acme/game/pulls/7/merge')
    expect(post.body).toEqual({
      fast_forward: 'never',
      expect_target: 'b'.repeat(40),
      expect_head: 'h'.repeat(40),
    })
    expect(w.findComponent(PynPullRequestPage).props('pull').state).toBe('merged')
    expect(reloadBranches).toHaveBeenCalled()
  })

  it('passes the head commit and cleans up the head branch of a merged pull request', async () => {
    let gone = false
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail({ state: 'merged', merge_commit: 'm' }), (u, init) => {
        if (!u.includes('/branches')) return undefined
        if (init?.method === 'DELETE') {
          gone = true
          return new Response(null, { status: 204 })
        }
        if (init?.method === 'POST') {
          gone = false
          return { name: 'topic-7' }
        }
        return gone ? refusal(404, 'branch_not_found') : { name: 'topic-7' }
      }),
    )
    const page = () => w.findComponent(PynPullRequestPage)
    expect(page().props('pull').head_commit).toBe('h'.repeat(40))
    expect(page().props('branchDeleted')).toBe(false)
    page().vm.$emit('deleteBranch')
    await flushPromises()
    expect(page().props('branchDeleted')).toBe(true)
    expect(calls.find((c) => c.method === 'DELETE')!.url).toBe(
      '/v1/repos/acme/game/branches/topic-7',
    )
    page().vm.$emit('restoreBranch')
    await flushPromises()
    expect(page().props('branchDeleted')).toBe(false)
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
      name: 'topic-7',
      start: 'h'.repeat(40),
    })
    gone = true
    const again = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail({ state: 'merged' }), (u) =>
        u.includes('/branches') ? refusal(404, 'branch_not_found') : undefined,
      ),
    )
    expect(again.w.findComponent(PynPullRequestPage).props('branchDeleted')).toBe(true)
  })

  it('keeps an open reply through a merge, and drops a review summary once the pull request is merged', async () => {
    stubFetch(
      appReply((_path, init) =>
        init?.method === 'POST'
          ? jsonLater(detail({ state: 'merged', merge_commit: 'm' }))
          : undefined,
      ),
    )
    const { w, router } = await mountApp('/acme/game/pulls/7', document.body)
    const page = () => w.findComponent(PynPullRequestPage)
    const ask = vi.fn(() => false)
    vi.stubGlobal('confirm', ask)
    const leaves = async () => {
      ask.mockClear()
      await router.push('/al')
      return ask.mock.calls.length > 0
    }
    page().vm.$emit('replyTo', 1)
    await flushPromises()
    page().vm.$emit('update:replyDraft', 'Agreed')
    page().vm.$emit('update:reviewing', true)
    page().vm.$emit('update:reviewBody', 'Summary')
    await flushPromises()
    page().vm.$emit('merge', 'never')
    await flushPromises()
    expect(page().props('discussion')?.replying).toBe(1)
    expect(page().props('replyDraft')).toBe('Agreed')
    expect(page().props('pull').state).toBe('merged')
    expect(page().props('reviewBody')).toBe('')
    expect(await leaves()).toBe(true)
    page().vm.$emit('update:replyDraft', '')
    await flushPromises()
    expect(await leaves()).toBe(false)
    w.unmount()
  })

  it('forces the deletion of an unmerged head branch, and offers none for the default branch', async () => {
    const refused = vi.fn(() => true)
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail({ state: 'merged' }), (u, init) => {
        if (init?.method === 'PATCH') return detail({ state: 'merged' })
        if (!u.includes('/branches')) return undefined
        if (init?.method === 'DELETE') {
          if (u.includes('force=true')) return new Response(null, { status: 204 })
          refused()
          return refusal(409, 'branch_not_merged')
        }
        return { name: 'topic-7' }
      }),
    )
    const page = () => w.findComponent(PynPullRequestPage)
    expect(page().props('canDeleteBranch')).toBe(true)
    page().vm.$emit('deleteBranch')
    await flushPromises()
    expect(refused).toHaveBeenCalled()
    const dialog = w.findComponent(PynBranchDialog)
    expect(dialog.props('open')).toBe(true)
    expect(dialog.props('unmerged')).toBe(true)
    dialog.vm.$emit('delete', { name: 'topic-7', force: true })
    await flushPromises()
    expect(calls.some((c) => c.method === 'DELETE' && c.url.includes('force=true'))).toBe(true)
    expect(page().props('branchDeleted')).toBe(true)
    page().vm.$emit('ready')
    await flushPromises()
    expect(calls.some((c) => c.method === 'PATCH')).toBe(true)
    expect(page().props('branchDeleted')).toBe(true)

    const onDefault = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail({ state: 'merged', head: 'main' }), (u) =>
        u.includes('/branches') ? { name: 'main' } : undefined,
      ),
    )
    expect(onDefault.w.findComponent(PynPullRequestPage).props('canDeleteBranch')).toBe(false)
  })

  it('reloads and explains a merge refused for locks', async () => {
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u, init) =>
        init?.method === 'POST'
          ? new Response(JSON.stringify({ code: 'pull_locks_held', message: 'held' }), {
              status: 409,
            })
          : undefined,
      ),
    )
    w.findComponent(PynPullRequestPage).vm.$emit('merge', 'allow')
    await flushPromises()
    const page = w.findComponent(PynPullRequestPage)
    expect(page.props('mergeError')).toMatch(/holds locks/)
    expect(calls.filter((c) => c.url === '/v1/repos/acme/game/pulls/7')).toHaveLength(2)
  })

  it('drops a close that answers after moving to another pull request', async () => {
    let answer!: (r: Response) => void
    const { w, router } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u, init) =>
        init?.method === 'POST'
          ? new Promise<Response>((r) => (answer = r))
          : u.endsWith('/pulls/8')
            ? detail({ number: 8, title: 'Other' })
            : undefined,
      ),
    )
    w.findComponent(PynCommentForm).vm.$emit('close', '')
    await flushPromises()
    await router.push('/acme/game/pulls/8')
    await flushPromises()
    answer(
      new Response(JSON.stringify({ code: 'pull_request_not_open', message: 'x' }), {
        status: 409,
      }),
    )
    await flushPromises()
    const page = w.findComponent(PynPullRequestPage)
    expect(page.props('pull').number).toBe(8)
    expect(w.text()).not.toContain('no longer open')
  })

  it('loads the commits on the commits tab', async () => {
    const { w } = await mountAt('/acme/game/pulls/7/commits', RepoPullView, routes(detail()))
    const page = w.findComponent(PynPullRequestPage)
    expect(page.props('tab')).toBe('commits')
    expect(page.props('commits')).toHaveLength(1)
    expect(page.props('commits')![0]!.href).toBe(`/acme/game/commit/${'c'.repeat(40)}`)
  })

  it('keeps the name written on a commit plain, as nothing checked it', async () => {
    const { w } = await mountAt('/acme/game/pulls/7/commits', RepoPullView, routes(detail()))
    const commits = w.findComponent(PynPullCommits)
    expect(commits.text()).toContain('bob')
    expect(commits.find('a[href="/bob"]').exists()).toBe(false)
  })

  it('shows the checks tab without a request of its own', async () => {
    const { w, calls } = await mountAt('/acme/game/pulls/7/checks', RepoPullView, routes(detail()))
    expect(w.findComponent(PynPullRequestPage).props('tab')).toBe('checks')
    expect(calls.map((c) => c.url)).toEqual([
      '/v1/repos/acme/game/pulls/7',
      '/v1/repos/acme/game/pulls/7/threads',
    ])
  })

  it('loads the diff, remembers viewed files and expands hidden lines', async () => {
    const { w, calls } = await mountAt('/acme/game/pulls/7/files', RepoPullView, routes(detail()))
    const page = w.findComponent(PynPullRequestPage)
    expect(page.props('files')![0]!.path).toBe('src/a.rs')
    page.vm.$emit('update:viewed', ['src/a.rs'])
    await flushPromises()
    expect(page.props('viewed')).toEqual(['src/a.rs'])
    expect(readViewed('acme/game#7')).toEqual({ 'src/a.rs': 'n1' })
    page.vm.$emit('expand', { path: 'src/a.rs', hunk: 1, direction: 'down', position: 'after' })
    await flushPromises()
    expect(calls.at(-1)!.url).toBe(
      `/v1/repos/acme/game/lines?path=src%2Fa.rs&rev=${'h'.repeat(40)}&start=22&end=26`,
    )
    expect(page.props('files')![0]!.hunks[1]!.hiddenAfter).toBe(3)
    localStorage.clear()
  })

  const thread = (extra: object = {}) => ({
    id: 5,
    path: 'src/a.rs',
    side: 'right',
    line: 11,
    original_line: 11,
    commit: 'h'.repeat(40),
    outdated: false,
    resolved: false,
    comments: [{ id: 50, author: who('bob'), body: 'Why?', created_at: '2026-11-01T12:00:00Z' }],
    ...extra,
  })

  it('maps the review status and the review events', () => {
    const p = toPull(
      detail({
        review: reviewStatus({ approvals: 1, blocked_by: 'pull_approvals_required' }),
      }) as never,
    )
    expect(p.reviews).toMatchObject({ approvals: 1, blocked_by: 'pull_approvals_required' })
    const e = toPullEvent({
      id: '3',
      kind: 'reviewed',
      actor: who('al'),
      at: '2026-11-01T12:00:00Z',
      review_state: 'approve',
      review: 4,
    } as never)
    expect(e).toMatchObject({ kind: 'reviewed', review_state: 'approve', review: 4 })
  })

  it('offers reviewers with checkin, not the author', () => {
    const members = [
      { user: 'bob', role: 'writer' },
      { user: 'al', role: 'writer' },
      { user: 'cy', role: 'reader' },
    ]
    const roles = [
      { role: 'reader', permissions: ['read'] },
      { role: 'writer', permissions: ['read', 'checkin'] },
    ]
    expect(reviewerCandidates(members, roles, 'bob')).toEqual(['al'])
  })

  const reviewed = {
    id: '2',
    kind: 'reviewed',
    actor: who('al'),
    at: '2026-11-01T12:00:00Z',
    review_state: 'comment',
    review: 3,
    body: 'Two things',
  }
  const reviewThread = thread({
    comments: [
      { id: 50, author: who('al'), body: 'Why?', created_at: '2026-11-01T12:00:00Z', review: 3 },
    ],
  })

  it("lists a review's line comments with their diff lines on the overview", async () => {
    const { w } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u) =>
        u.includes('/events?') ? [reviewed] : u.endsWith('/threads') ? [reviewThread] : undefined,
      ),
    )
    const comment = w.find('[data-line-comment]')
    expect(comment.text()).toContain('Why?')
    expect(comment.find('[data-context]').text()).toContain('new')
    expect(comment.find('a').attributes('href')).toBe('/acme/game/pulls/7/files#thread-5')
  })

  it('reloads the events and the threads after a review from the overview', async () => {
    let sent = false
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u, init) => {
        if (u.endsWith('/reviews') && init?.method === 'POST') {
          sent = true
          return { id: 3 }
        }
        if (u.includes('/events?')) return sent ? [reviewed] : []
        if (u.endsWith('/threads')) return sent ? [reviewThread] : []
        return undefined
      }),
    )
    w.findComponent(PynPullRequestPage).vm.$emit('review', { state: 'comment', body: 'Two things' })
    await flushPromises()
    expect(w.find('[data-line-comment]').text()).toContain('Why?')
    expect(calls.filter((c) => c.url.endsWith('/diff'))).toHaveLength(1)
  })

  it('shares one diff request between the overview and Files changed', async () => {
    const { calls, router } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u) => (u.endsWith('/diff') ? new Promise<Response>(() => {}) : undefined)),
    )
    await router.push('/acme/game/pulls/7/files')
    await flushPromises()
    expect(calls.filter((c) => c.url.endsWith('/diff'))).toHaveLength(1)
  })

  it('scrolls to the linked thread once the diff and the threads have loaded', async () => {
    const scrolled: string[] = []
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.id)
    }
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, -100, 0, 0))
    let release = () => {}
    const { w } = await mountAt(
      '/acme/game/pulls/7/files#thread-5',
      RepoPullView,
      routes(detail(), (u) =>
        u.endsWith('/threads')
          ? new Promise<Response>((done) => {
              release = () => done(new Response(JSON.stringify([reviewThread])))
            })
          : undefined,
      ),
      { attach: true },
    )
    expect(scrolled).toEqual([])
    release()
    await flushPromises()
    expect(scrolled).toEqual(['thread-5'])
    w.unmount()
    vi.mocked(Element.prototype.getBoundingClientRect).mockRestore()
    delete (Element.prototype as Partial<Element>).scrollIntoView
  })

  it('submits a review with the pending line comments and the head it saw', async () => {
    let reviewed = false
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7/files',
      RepoPullView,
      routes(detail(), (u, init) => {
        if (u.endsWith('/reviews') && init?.method === 'POST') {
          reviewed = true
          return { id: 1 }
        }
        if (u.endsWith('/pulls/7') && reviewed)
          return detail({ review: reviewStatus({ approvals: 1 }) })
        return undefined
      }),
    )
    const page = w.findComponent(PynPullRequestPage)
    expect(page.props('discussion')).toMatchObject({ threads: [], canComment: true })
    page.vm.$emit('pend', { path: 'src/a.rs', side: 'right', line: 11, body: 'Rename' })
    await flushPromises()
    expect(page.props('discussion')!.pending).toHaveLength(1)
    page.vm.$emit('review', { state: 'approve', body: '' })
    await flushPromises()
    expect(calls.find((c) => c.url.endsWith('/reviews'))).toMatchObject({
      method: 'POST',
      body: {
        state: 'approve',
        body: null,
        comments: [{ path: 'src/a.rs', side: 'right', line: 11, body: 'Rename' }],
        commit: 'h'.repeat(40),
      },
    })
    expect(page.props('discussion')!.pending).toEqual([])
    expect(page.props('reviewing')).toBe(false)
    expect(page.props('pull').reviews!.approvals).toBe(1)
  })

  it('starts, replies to and resolves line comment threads', async () => {
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7/files',
      RepoPullView,
      routes(detail(), (u, init) => {
        if (init?.method !== 'POST') return undefined
        if (u.endsWith('/threads')) return thread({ id: 6 })
        if (u.endsWith('/replies'))
          return { id: 51, author: who('al'), body: 'Done', created_at: '2026-11-01T13:00:00Z' }
        if (u.endsWith('/resolve')) return thread({ id: 6, resolved: true, resolved_by: who('al') })
        return undefined
      }),
    )
    const page = w.findComponent(PynPullRequestPage)
    page.vm.$emit('compose', { path: 'src/a.rs', side: 'right', line: 11 })
    await flushPromises()
    expect(page.props('discussion')!.composing).toMatchObject({ line: 11 })
    page.vm.$emit('comment', { path: 'src/a.rs', side: 'right', line: 11, body: 'Why?' })
    await flushPromises()
    expect(calls.at(-1)).toMatchObject({
      url: '/v1/repos/acme/game/pulls/7/threads',
      body: { path: 'src/a.rs', side: 'right', line: 11, body: 'Why?', commit: 'h'.repeat(40) },
    })
    expect(page.props('discussion')!.composing).toBeNull()
    expect(page.props('discussion')!.threads.map((t) => t.id)).toEqual([6])
    page.vm.$emit('reply', { thread: 6, body: 'Done' })
    await flushPromises()
    expect(page.props('discussion')!.threads[0]!.comments).toHaveLength(2)
    page.vm.$emit('resolve', 6)
    await flushPromises()
    expect(calls.at(-1)!.url).toBe('/v1/repos/acme/game/pulls/7/threads/6/resolve')
    expect(page.props('pull').threads).toEqual({ resolved: 1, total: 1 })
  })

  it('reloads the page when the head moved under a line comment', async () => {
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7/files',
      RepoPullView,
      routes(detail(), (u, init) =>
        init?.method === 'POST' && u.endsWith('/threads')
          ? new Response(JSON.stringify({ code: 'pull_head_moved', message: 'moved' }), {
              status: 409,
            })
          : undefined,
      ),
    )
    const page = w.findComponent(PynPullRequestPage)
    const before = calls.filter((c) => c.url.endsWith('/diff')).length
    page.vm.$emit('pend', { path: 'src/a.rs', side: 'right', line: 10, body: 'p' })
    page.vm.$emit('compose', { path: 'src/a.rs', side: 'right', line: 11 })
    page.vm.$emit('draft', 'x')
    await flushPromises()
    page.vm.$emit('comment', { path: 'src/a.rs', side: 'right', line: 11, body: 'x' })
    await flushPromises()
    expect(calls.filter((c) => c.url.endsWith('/diff')).length).toBe(before + 1)
    const d = page.props('discussion')!
    expect(d.error).toContain('New commits arrived')
    expect(d.composing).toMatchObject({ line: 11 })
    expect(d.draft).toBe('x')
    expect(d.pending).toHaveLength(1)
  })

  it('shows a resolve error on that thread and passes the freeze', async () => {
    const { w } = await mountAt(
      '/acme/game/pulls/7/files',
      RepoPullView,
      routes(detail(), (u, init) =>
        u.endsWith('/threads') && (init?.method ?? 'GET') === 'GET'
          ? [thread()]
          : init?.method === 'POST' && u.endsWith('/resolve')
            ? new Response(JSON.stringify({ code: 'forbidden', message: 'no' }), { status: 403 })
            : undefined,
      ),
    )
    const page = w.findComponent(PynPullRequestPage)
    expect(page.props('discussion')!.frozen).toBe(false)
    page.vm.$emit('resolve', 5)
    await flushPromises()
    expect(page.props('discussion')).toMatchObject({ acting: 5, error: 'no' })
  })

  it('keeps only the newest thread load', async () => {
    const answers: ((r: Response) => void)[] = []
    const { w } = await mountAt(
      '/acme/game/pulls/7/files',
      RepoPullView,
      routes(detail(), (u, init) =>
        u.endsWith('/threads') && (init?.method ?? 'GET') === 'GET'
          ? new Promise<Response>((resolve) => answers.push(resolve))
          : u.endsWith('/merge')
            ? detail()
            : undefined,
      ),
    )
    const page = w.findComponent(PynPullRequestPage)
    page.vm.$emit('merge', 'allow')
    await flushPromises()
    expect(answers).toHaveLength(2)
    answers[1]!(new Response(JSON.stringify([thread({ id: 8 })])))
    await flushPromises()
    answers[0]!(new Response(JSON.stringify([thread({ id: 1 })])))
    await flushPromises()
    expect(page.props('discussion')!.threads.map((t) => t.id)).toEqual([8])
  })

  const paged: Reply = (u) => {
    if (!u.includes('/reviewer-candidates')) return undefined
    const q = new URL(u, 'http://x').searchParams
    if (q.get('q') === 'd') return candidatePage(['di'])
    return q.has('after') ? candidatePage(['di']) : candidatePage(['al', 'cy'], 'cy')
  }

  it('offers an author without checkin a first page of candidates and more on request', async () => {
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(requested('cy')), paged),
      { user: 'bob', permissions: ['read'] },
    )
    const page = w.findComponent(PynPullRequestPage)
    expect(page.props('reviewerCandidates')).toEqual(['al'])
    expect(page.props('canRequestReviewers')).toBe(true)
    expect(page.props('reviewerSearchable')).toBe(true)
    expect(page.props('reviewerHasMore')).toBe(true)
    page.vm.$emit('moreReviewers')
    page.vm.$emit('moreReviewers')
    expect(await flushPromises().then(() => page.props('reviewerCandidates'))).toEqual(['al', 'di'])
    expect(page.props('reviewerHasMore')).toBe(false)
    expect(candidateUrls(calls)).toEqual([
      '/v1/repos/acme/game/pulls/7/reviewer-candidates',
      '/v1/repos/acme/game/pulls/7/reviewer-candidates?after=cy',
    ])
    expect(calls.some((c) => c.url.endsWith('/members'))).toBe(false)
  })

  it('searches on the server, dropping the answer to an older query', async () => {
    const answers: ((r: Response) => void)[] = []
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u) =>
        u.includes('q=') ? new Promise<Response>((r) => answers.push(r)) : paged(u),
      ),
    )
    const page = w.findComponent(PynPullRequestPage)
    const answer = (users: string[]) => new Response(JSON.stringify(candidatePage(users)))
    page.vm.$emit('searchReviewers', 'a')
    page.vm.$emit('searchReviewers', 'ab')
    await flushPromises()
    expect(page.props('reviewerSearchBusy')).toBe(true)
    expect(page.props('reviewerHasMore')).toBe(false)
    answers[1]!(answer(['abe']))
    await flushPromises()
    answers[0]!(answer(['ann']))
    await flushPromises()
    expect(page.props('reviewerCandidates')).toEqual(['abe'])
    expect(page.props('reviewerSearchBusy')).toBe(false)
    expect(candidateUrls(calls).slice(1)).toEqual([
      '/v1/repos/acme/game/pulls/7/reviewer-candidates?q=a',
      '/v1/repos/acme/game/pulls/7/reviewer-candidates?q=ab',
    ])
  })

  it('shows a failed search and a failed next page, and recovers', async () => {
    let failing = true
    const { w } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u) =>
        failing && (u.includes('q=') || u.includes('after=')) ? refusal(500) : paged(u),
      ),
    )
    const page = w.findComponent(PynPullRequestPage)
    page.vm.$emit('moreReviewers')
    await flushPromises()
    expect(page.props('reviewerSearchError')).toBeTruthy()
    expect(page.props('reviewerCandidates')).toEqual(['al', 'cy'])
    expect(page.props('reviewerHasMore')).toBe(true)
    expect(page.props('reviewerLoadingMore')).toBe(false)
    page.vm.$emit('searchReviewers', 'd')
    await flushPromises()
    expect(page.props('reviewerSearchError')).toBeTruthy()
    expect(page.props('reviewerCandidates')).toEqual([])
    expect(page.props('canRequestReviewers')).toBe(true)
    failing = false
    page.vm.$emit('searchReviewers', 'd')
    await flushPromises()
    expect(page.props('reviewerSearchError')).toBeUndefined()
    expect(page.props('reviewerCandidates')).toEqual(['di'])
  })

  it('offers no menu when the server refuses the candidates, even with open requests', async () => {
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(requested('cy')), (u) =>
        u.includes('/reviewer-candidates') ? refusal(403, 'forbidden') : undefined,
      ),
      { permissions: ['read', 'checkin', 'manage_users'] },
    )
    expect(w.findComponent(PynPullRequestPage).props('canRequestReviewers')).toBe(false)
    expect(calls.some((c) => c.url.endsWith('/members'))).toBe(false)
  })

  it('asks for no candidates on a closed pull request or without the right', async () => {
    const closed = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail({ state: 'closed' })),
    )
    const reader = await mountAt('/acme/game/pulls/7', RepoPullView, routes(detail()), {
      permissions: ['read'],
    })
    for (const { w, calls } of [closed, reader]) {
      expect(candidateUrls(calls)).toEqual([])
      expect(w.findComponent(PynPullRequestPage).props('canRequestReviewers')).toBe(false)
    }
  })

  it('requests and withdraws reviewers, offering members with checkin on an older server', async () => {
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u) =>
        u.includes('/reviewer-candidates')
          ? olderServer(u)
          : u.endsWith('/members')
            ? {
                members: [
                  { user: 'cy', role: 'writer', source: 'direct' },
                  { user: 'bob', role: 'writer', source: 'direct' },
                ],
                next_after: null,
              }
            : u.endsWith('/roles')
              ? [{ role: 'writer', permissions: ['read', 'checkin'] }]
              : u.includes('/reviewers')
                ? []
                : undefined,
      ),
      { permissions: ['read', 'checkin', 'manage_users'] },
    )
    const page = w.findComponent(PynPullRequestPage)
    expect(page.props('reviewerCandidates')).toEqual(['cy'])
    expect(page.props('canRequestReviewers')).toBe(true)
    expect(page.props('reviewerSearchable')).toBe(false)
    page.vm.$emit('requestReviewer', 'cy')
    await flushPromises()
    expect(calls.find((c) => c.url.endsWith('/reviewers'))).toMatchObject({
      method: 'POST',
      body: { reviewers: ['cy'] },
    })
    page.vm.$emit('removeReviewer', 'cy')
    await flushPromises()
    expect(calls.find((c) => c.url.endsWith('/reviewers/cy'))?.method).toBe('DELETE')
  })

  it('on an older server without member access, only offers to withdraw open requests', async () => {
    const none = await mountAt('/acme/game/pulls/7', RepoPullView, routes(detail(), olderServer))
    expect(none.w.findComponent(PynPullRequestPage).props('canRequestReviewers')).toBe(false)
    expect(none.calls.some((c) => c.url.endsWith('/members'))).toBe(false)
    const asked = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(requested('cy')), olderServer),
    )
    const page = asked.w.findComponent(PynPullRequestPage)
    expect(page.props('canRequestReviewers')).toBe(true)
    expect(page.props('reviewerCandidates')).toBeUndefined()
  })

  it('dismisses a review with its message', async () => {
    const { w, calls } = await mountAt(
      '/acme/game/pulls/7',
      RepoPullView,
      routes(detail(), (u, init) =>
        init?.method === 'POST' && u.endsWith('/dismiss') ? { id: 3 } : undefined,
      ),
      { permissions: ['read', 'checkin', 'manage_roles'] },
    )
    const page = w.findComponent(PynPullRequestPage)
    expect(page.props('canDismissReviews')).toBe(true)
    page.vm.$emit('update:dismissing', 3)
    page.vm.$emit('dismiss', { review: 3, message: 'Outdated' })
    await flushPromises()
    expect(calls.find((c) => c.url.endsWith('/reviews/3/dismiss'))).toMatchObject({
      body: { message: 'Outdated' },
    })
    expect(page.props('dismissing')).toBeNull()
  })

  it('lets only a non-author with checkin approve', async () => {
    const own = await mountAt('/acme/game/pulls/7', RepoPullView, routes(detail()), {
      user: 'bob',
    })
    const page = own.w.findComponent(PynPullRequestPage)
    expect(page.props('canReview')).toBe(true)
    expect(page.props('canApprove')).toBe(false)
    expect(page.props('approveNote')).toContain('Authors')
    const other = await mountAt('/acme/game/pulls/7', RepoPullView, routes(detail()))
    expect(other.w.findComponent(PynPullRequestPage).props('canApprove')).toBe(true)
  })
})

describe('review rule settings', () => {
  it('loads the rule and saves a change', async () => {
    const rule = {
      required_approvals: 1,
      dismiss_stale_approvals: false,
      block_on_requested_changes: true,
    }
    const { w, calls } = await mountAt(
      '/acme/game/settings/rules',
      RepoRulesView as never,
      (u, init) => (init?.method === 'PUT' ? { ...rule, required_approvals: 2 } : rule),
      { permissions: ['read', 'manage_roles'] },
    )
    const settings = w.findComponent(PynReviewRuleSettings)
    expect(settings.props('rule')).toEqual(rule)
    expect(settings.props('readonly')).toBe(false)
    settings.vm.$emit('save', { ...rule, required_approvals: 2 })
    await flushPromises()
    expect(calls.at(-1)).toMatchObject({
      method: 'PUT',
      url: '/v1/repos/acme/game/review-rule',
      body: { ...rule, required_approvals: 2 },
    })
    expect(settings.props('rule').required_approvals).toBe(2)
  })

  it('shows the rule read-only without manage_roles', async () => {
    const rule = {
      required_approvals: 0,
      dismiss_stale_approvals: false,
      block_on_requested_changes: false,
    }
    const { w } = await mountAt('/acme/game/settings/rules', RepoRulesView as never, () => rule, {
      permissions: ['read'],
    })
    expect(w.findComponent(PynReviewRuleSettings).props('readonly')).toBe(true)
  })
})
