import {
  PynButton,
  PynDashboardActivity,
  PynDashboardAssigned,
  PynDashboardFirstRun,
  PynDashboardLocks,
  PynDashboardNotices,
  PynOrgInvitations,
  PynViewNotice,
} from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { sessionKey } from '../src/state/context.state'
import { myInvitations } from '../src/state/invitations.state'
import {
  RECENT_MAX,
  clearRecent,
  recentFor,
  recentItems,
  recordRecent,
  setRecentUser,
} from '../src/state/recent.state'
import { sessionOrgs } from '../src/state/session-data.state'
import DashboardView from '../src/views/DashboardView.vue'
import { invitations, orgs } from './fixtures/org-data'
import { sampleRepos } from './fixtures/shell-data'
import { json, stubFetch } from './helpers/http'

const NOTE = {
  id: 7,
  title: 'Maintenance on Sunday',
  link: null,
  created_by: 'root',
  created_at: '2026-11-28T09:00:00Z',
}
const act = (id: number) => ({
  id,
  at: '2026-11-28T09:00:00Z',
  owner: 'alice',
  name: 'castle-quest',
  kind: 'push',
  action: 'checkin',
  actor: 'alice',
  path: 'art/hero.psd',
  detail: '',
})
const LOCK = {
  owner: 'alice',
  name: 'castle-quest',
  path: 'art/hero.psd',
  expires_at: '2099-01-01T00:00:00Z',
}

const MY_ISSUE = {
  owner: 'alice',
  name: 'castle-quest',
  issue: {
    number: 3,
    title: 'Fix the gate',
    type: 'bug',
    state: 'open',
    internal: false,
    labels: [],
    author: { user: 'alice' },
    assignees: [],
    comments: 0,
    created_at: '2026-11-28T09:00:00Z',
    updated_at: '2026-11-28T09:00:00Z',
  },
}
const OLD_SERVER = {
  'GET /v1/me/issues?limit=5&state=open': () => json({ code: 'not_found', message: 'x' }, 404),
  'GET /v1/me/pulls?limit=5&relation=assigned_or_review_requested&state=open': () =>
    json({ code: 'not_found', message: 'x' }, 404),
}

type Answers = Record<string, () => Response>
const calls: string[] = []
function stub(over: Answers = {}) {
  const answers: Answers = {
    'GET /v1/repos': () => json({ repos: sampleRepos, next_after: null }),
    'GET /v1/me/orgs': () => json(orgs),
    'GET /v1/me/locks': () => json({ locks: [LOCK], next_after: null }),
    'GET /v1/me/issues?limit=5&state=open': () =>
      json({ issues: [MY_ISSUE], total: 7, next_after: null }),
    'GET /v1/me/pulls?limit=5&relation=assigned_or_review_requested&state=open': () =>
      json({ pulls: [], total: 0, next_after: null }),
    'GET /v1/announcements?limit=4': () => json({ announcements: [NOTE], next_before: null }),
    'GET /v1/me/activity?limit=10': () => json({ entries: [act(9)], next_before: null }),
    ...over,
  }
  stubFetch((url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${url}`
    calls.push(key)
    return Promise.resolve(answers[key]?.() ?? json([]))
  })
}

const mountNow = (router = makeRouter(createMemoryHistory())) =>
  mount(DashboardView, {
    global: {
      plugins: [router],
      provide: {
        [sessionKey as symbol]: { user: ref('dave'), admin: ref(false), expire: vi.fn() },
      },
    },
  })

const mountDashboard = async () => {
  const w = mountNow()
  await flushPromises()
  return w
}

beforeEach(() => {
  localStorage.clear()
  setRecentUser('')
  sessionOrgs.value = []
  myInvitations.value = []
})
afterEach(() => {
  vi.unstubAllGlobals()
  calls.length = 0
})

describe('dashboard panels', () => {
  it('fills the Assigned panel and the expiring locks', async () => {
    stub()
    const w = await mountDashboard()
    const assigned = w.findComponent(PynDashboardAssigned)
    expect(assigned.props('issueTotal')).toBe(7)
    expect(assigned.props('issues')[0].issue.href).toBe('/alice/castle-quest/issues/3')
    expect(assigned.props('pulls')).toEqual([])
    expect(assigned.props('locks')).toEqual([LOCK])
    const panels = w.findAllComponents(PynDashboardLocks)
    expect(panels.map((p) => p.props('kind'))).toEqual(['expiring'])
    expect(calls.filter((c) => c === 'GET /v1/me/locks')).toHaveLength(1)
  })

  it('keeps the held locks panel on a server without the lists of your work', async () => {
    stub(OLD_SERVER)
    const w = await mountDashboard()
    expect(w.findComponent(PynDashboardAssigned).exists()).toBe(false)
    const panels = w.findAllComponents(PynDashboardLocks)
    expect(panels.map((p) => p.props('kind') ?? 'held')).toEqual(['held', 'expiring'])
    for (const p of panels) expect(p.props('locks')).toEqual([LOCK])
  })

  it('fills the notices panel from the latest announcements', async () => {
    stub()
    const w = await mountDashboard()
    expect(w.findComponent(PynDashboardNotices).props('announcements')).toEqual([NOTE])
  })

  it('links each notice to its announcement page and opens it in place', async () => {
    stub()
    const router = makeRouter(createMemoryHistory())
    const push = vi.spyOn(router, 'push')
    const w = mountNow(router)
    await flushPromises()
    const panel = w.findComponent(PynDashboardNotices)
    expect(panel.props('announcementHref')!(NOTE)).toBe('/_/announcements/7')
    expect(router.resolve('/_/announcements/7').name).toBe('announcement')
    const click = new MouseEvent('click', { button: 0, cancelable: true })
    panel.vm.$emit('open', NOTE, click)
    expect(click.defaultPrevented).toBe(true)
    expect(push).toHaveBeenCalledWith('/_/announcements/7')
  })

  it('leaves a modified click on a notice to the browser', async () => {
    stub()
    const router = makeRouter(createMemoryHistory())
    const push = vi.spyOn(router, 'push')
    const w = mountNow(router)
    await flushPromises()
    const click = new MouseEvent('click', { button: 0, ctrlKey: true, cancelable: true })
    w.findComponent(PynDashboardNotices).vm.$emit('open', NOTE, click)
    expect(click.defaultPrevented).toBe(false)
    expect(push).not.toHaveBeenCalled()
  })

  it('shows the notices panel loading until announcements arrive', async () => {
    stub()
    const w = mountNow()
    expect(w.findComponent(PynDashboardNotices).props('loading')).toBe(true)
    await flushPromises()
    expect(w.findComponent(PynDashboardNotices).props('loading')).toBe(false)
  })

  it('fails the notices panel on its own and retries it', async () => {
    let down = true
    stub({
      'GET /v1/announcements?limit=4': () =>
        down
          ? json({ code: 'oops', message: 'down' }, 500)
          : json({ announcements: [NOTE], next_before: null }),
    })
    const w = await mountDashboard()
    const panel = w.findComponent(PynDashboardNotices)
    expect(panel.props('announcements')).toEqual([])
    expect(panel.props('error')).toBe('down')
    expect(w.findComponent(PynDashboardActivity).props('error')).toBeFalsy()
    down = false
    panel.vm.$emit('retry')
    await flushPromises()
    expect(panel.props('error')).toBeFalsy()
    expect(panel.props('announcements')).toEqual([NOTE])
    expect(calls.filter((c) => c === 'GET /v1/announcements?limit=4')).toHaveLength(2)
  })

  it('passes activity without an actor through to the panel', async () => {
    const nameless = { ...act(9), actor: undefined }
    stub({ 'GET /v1/me/activity?limit=10': () => json({ entries: [nameless], next_before: null }) })
    const w = await mountDashboard()
    expect(w.findComponent(PynDashboardActivity).props('entries')).toEqual([nameless])
  })

  it('keeps pull request entries in the activity feed', async () => {
    const pull = { ...act(9), kind: 'pull', action: 'opened' }
    stub({ 'GET /v1/me/activity?limit=10': () => json({ entries: [pull], next_before: null }) })
    const w = await mountDashboard()
    expect(w.findComponent(PynDashboardActivity).props('entries')).toEqual([pull])
  })

  it('fills the activity panel and pages older entries onto it', async () => {
    stub({
      'GET /v1/me/activity?limit=10': () => json({ entries: [act(9), act(8)], next_before: 8 }),
      'GET /v1/me/activity?limit=10&before=8': () => json({ entries: [act(5)], next_before: null }),
    })
    const w = await mountDashboard()
    const panel = w.findComponent(PynDashboardActivity)
    expect(panel.props('entries').map((e: { id: number }) => e.id)).toEqual([9, 8])
    expect(panel.props('hasMore')).toBe(true)
    panel.vm.$emit('more')
    await flushPromises()
    expect(panel.props('entries').map((e: { id: number }) => e.id)).toEqual([9, 8, 5])
    expect(panel.props('hasMore')).toBe(false)
    expect(panel.props('busy')).toBe(false)
  })

  it('fails the activity panel on its own and retries it', async () => {
    let down = true
    stub({
      'GET /v1/me/activity?limit=10': () =>
        down
          ? json({ code: 'oops', message: 'down' }, 500)
          : json({ entries: [act(9)], next_before: null }),
    })
    const w = await mountDashboard()
    const panel = w.findComponent(PynDashboardActivity)
    expect(panel.props('error')).toBe('down')
    expect(w.findComponent(PynDashboardLocks).props('error')).toBeFalsy()
    down = false
    panel.vm.$emit('retry')
    await flushPromises()
    expect(panel.props('error')).toBeFalsy()
    expect(panel.props('entries')).toEqual([act(9)])
  })

  it('shows a failed further page and keeps the entries it has', async () => {
    stub({
      'GET /v1/me/activity?limit=10': () => json({ entries: [act(9)], next_before: 9 }),
      'GET /v1/me/activity?limit=10&before=9': () => json({ code: 'oops', message: 'down' }, 500),
    })
    const w = await mountDashboard()
    const panel = w.findComponent(PynDashboardActivity)
    panel.vm.$emit('more')
    await flushPromises()
    expect(panel.props('error')).toBe('down')
    expect(panel.props('entries')).toEqual([act(9)])
    expect(panel.props('hasMore')).toBe(true)
  })

  it('shows the first-run state for an account with no repositories and no organizations', async () => {
    stub({
      'GET /v1/repos': () => json({ repos: [], next_after: null }),
      'GET /v1/me/orgs': () => json([]),
    })
    const w = await mountDashboard()
    expect(w.findComponent(PynDashboardFirstRun).exists()).toBe(true)
    expect(w.findComponent(PynDashboardLocks).exists()).toBe(false)
  })

  it('keeps the dashboard when only one of the two lists is empty', async () => {
    stub({ 'GET /v1/me/orgs': () => json([]) })
    const w = await mountDashboard()
    expect(w.findComponent(PynDashboardFirstRun).exists()).toBe(false)
  })

  it('fails the locks panels without blanking the page, and retries them', async () => {
    let down = true
    stub({
      'GET /v1/me/locks': () =>
        down
          ? json({ code: 'oops', message: 'down' }, 500)
          : json({ locks: [LOCK], next_after: null }),
    })
    const w = await mountDashboard()
    const assigned = w.findComponent(PynDashboardAssigned)
    const expiring = w.findComponent(PynDashboardLocks)
    expect(assigned.props('error')).toBeFalsy()
    expect(assigned.props('issues')).toHaveLength(1)
    expect(expiring.props('error')).toBeTruthy()
    expect(w.findComponent(PynDashboardActivity).exists()).toBe(true)
    expect(w.findComponent(PynViewNotice).text()).toContain('your locks')
    down = false
    w.findComponent(PynViewNotice).findComponent(PynButton).trigger('click')
    await flushPromises()
    expect(w.findComponent(PynViewNotice).exists()).toBe(false)
    expect(w.findComponent(PynDashboardAssigned).props('error')).toBeFalsy()
    expect(w.findComponent(PynDashboardLocks).props('error')).toBeFalsy()
    expect(w.findComponent(PynDashboardLocks).props('locks')).toEqual([LOCK])
  })
})

describe('Assigned panel failures', () => {
  const PULLS = 'GET /v1/me/pulls?limit=5&relation=assigned_or_review_requested&state=open'
  const ISSUES = 'GET /v1/me/issues?limit=5&state=open'
  // What a server without the `assigned_or_review_requested` relation answers.
  const refused = () => json({ code: 'invalid_request', message: 'unknown relation' }, 400)

  it('keeps the loaded groups and names the one that failed', async () => {
    stub({ [PULLS]: refused })
    const w = await mountDashboard()
    const assigned = w.findComponent(PynDashboardAssigned)
    expect(assigned.props('error')).toBeFalsy()
    expect(assigned.props('issues')).toHaveLength(1)
    expect(assigned.props('locks')).toEqual([LOCK])
    const notice = w.findComponent(PynViewNotice).text()
    expect(notice).toContain('your pull requests.')
    expect(notice).not.toContain('issues')
  })

  it('fails the whole panel only when all three lists fail', async () => {
    const down = () => json({ code: 'oops', message: 'down' }, 500)
    stub({ [ISSUES]: down, [PULLS]: down, 'GET /v1/me/locks': down })
    const w = await mountDashboard()
    expect(w.findComponent(PynDashboardAssigned).props('error')).toBe('down')
    expect(w.findComponent(PynViewNotice).exists()).toBe(false)
  })
})

describe('recently opened', () => {
  const item = (n: number) => ({
    label: `alice/r${n}`,
    href: `/alice/r${n}`,
    kind: 'repository' as const,
  })

  it('records most recent first and dedupes by link', () => {
    setRecentUser('dave')
    recordRecent(item(1))
    recordRecent(item(2))
    recordRecent(item(1))
    expect(recentItems.value.map((i) => i.href)).toEqual(['/alice/r1', '/alice/r2'])
  })

  it('caps the list', () => {
    setRecentUser('dave')
    for (let n = 0; n < RECENT_MAX + 5; n++) recordRecent(item(n))
    expect(recentItems.value).toHaveLength(RECENT_MAX)
    expect(recentItems.value[0].href).toBe(`/alice/r${RECENT_MAX + 4}`)
  })

  it('clears the list and its stored copy', () => {
    setRecentUser('dave')
    recordRecent(item(1))
    clearRecent()
    expect(recentItems.value).toEqual([])
    setRecentUser('')
    setRecentUser('dave')
    expect(recentItems.value).toEqual([])
  })

  it('keeps a list per signed-in user', () => {
    setRecentUser('dave')
    recordRecent(item(1))
    setRecentUser('erin')
    expect(recentItems.value).toEqual([])
    recordRecent(item(2))
    setRecentUser('dave')
    expect(recentItems.value).toEqual([item(1)])
  })

  it('adds pages opened before the user was known', () => {
    recordRecent(item(1))
    setRecentUser('dave')
    expect(recentItems.value).toEqual([item(1)])
  })

  it('ignores a damaged stored list', () => {
    localStorage.setItem('pyn.recent.dave', '{"nope"')
    setRecentUser('dave')
    expect(recentItems.value).toEqual([])
  })

  it('records repository, file and owner pages but not others', () => {
    sessionOrgs.value = [orgs[0]]
    const at = (path: string) => recentFor(makeRouter(createMemoryHistory()).resolve(path))
    expect(at('/alice/game')).toEqual({
      label: 'alice/game',
      href: '/alice/game',
      kind: 'repository',
    })
    expect(at('/alice/game/blob/a/b.txt')).toMatchObject({
      kind: 'file',
      label: 'alice/game: a/b.txt',
    })
    expect(at('/studio')).toMatchObject({ kind: 'organization', href: '/studio' })
    expect(at('/bob')).toMatchObject({ kind: 'person' })
    expect(at('/_/locks')).toBeNull()
    expect(at('/_/nothing/here')).toBeNull()
  })

  it('records on a successful navigation only', async () => {
    setRecentUser('dave')
    const router = makeRouter(createMemoryHistory())
    await router.push('/alice/game')
    await router.push('/_/locks')
    expect(recentItems.value.map((i) => i.href)).toEqual(['/alice/game'])
  })
})

describe('routes', () => {
  it('shows the dashboard at / and keeps the repository list at /_/repos', () => {
    const router = makeRouter(createMemoryHistory())
    expect(router.resolve('/').matched[0].components?.default).toBe(DashboardView)
    expect(router.resolve('/_/repos').name).toBe('repos')
  })
})

describe('dashboard invitations and the empty state', () => {
  const none: Answers = {
    'GET /v1/repos': () => json({ repos: [], next_after: null }),
    'GET /v1/me/orgs': () => json([]),
  }
  const pending: Answers = { 'GET /v1/me/invitations': () => json(invitations) }

  it('shows the announcements beside the first-run card', async () => {
    stub(none)
    const w = await mountDashboard()
    expect(w.findComponent(PynDashboardFirstRun).exists()).toBe(true)
    expect(w.findComponent(PynDashboardNotices).props('announcements')).toEqual([NOTE])
    expect(w.findComponent(PynDashboardLocks).exists()).toBe(false)
    expect(w.findComponent(PynOrgInvitations).exists()).toBe(false)
  })

  it.each([
    ['without', none],
    ['with', {}],
  ])('lists pending invitations %s repositories', async (_, over) => {
    stub({ ...over, ...pending })
    const w = await mountDashboard()
    expect(w.findComponent(PynOrgInvitations).props('invitations')).toEqual(invitations)
  })

  it('declines an invitation and drops it from the page', async () => {
    let left = invitations
    stub({
      'GET /v1/me/invitations': () => json(left),
      [`POST /v1/me/invitations/${invitations[0]!.org}/decline`]: () => {
        left = []
        return new Response(null, { status: 204 })
      },
    })
    const w = await mountDashboard()
    w.findComponent(PynOrgInvitations).vm.$emit('decline', invitations[0]!.org)
    await flushPromises()
    expect(w.findComponent(PynOrgInvitations).exists()).toBe(false)
  })

  it('accepts an invitation and opens the organization', async () => {
    const org = invitations[0]!.org
    stub({
      ...pending,
      [`POST /v1/me/invitations/${org}/accept`]: () => new Response(null, { status: 204 }),
    })
    const router = makeRouter(createMemoryHistory())
    const push = vi.spyOn(router, 'push')
    const w = mountNow(router)
    await flushPromises()
    w.findComponent(PynOrgInvitations).vm.$emit('accept', org)
    await flushPromises()
    expect(push).toHaveBeenCalledWith(`/${org}`)
  })
})
