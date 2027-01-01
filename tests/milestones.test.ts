import { flushPromises } from '@vue/test-utils'
import {
  PynIssueForm,
  PynIssueList,
  PynIssuePage,
  PynMilestoneHeader,
  PynMilestoneList,
  PynRepoShell,
} from '@avalon-initiative/pyn-common-ui'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { repo as repoInfo } from './fixtures/landing-data'
import { mountApp } from './helpers/app'
import { json, stubFetch } from './helpers/http'

const BASE = '/v1/repos/acme/game'
const who = (user: string) => ({ user })
const first = {
  number: 1,
  title: 'First release',
  description: 'The gate.',
  state: 'open',
  due_on: '2020-01-01',
  created_at: '2026-10-01T09:00:00Z',
  updated_at: '2026-10-01T09:00:00Z',
  open_issues: 1,
  closed_issues: 3,
}
const issue = {
  number: 4,
  title: 'Drawbridge is grey',
  type: 'bug',
  state: 'open',
  internal: false,
  author: who('bob'),
  created_at: '2026-10-01T09:00:00Z',
  updated_at: '2026-10-01T09:00:00Z',
  assignees: [],
  labels: [],
  milestone: { number: 1, title: 'First release' },
  comments: 0,
  body: '',
}

type Call = { url: string; method: string; body: unknown }

/** `old` answers as a server with issues but no milestones; `taken` refuses a new title. */
function stubServer({
  old = false,
  taken = false,
  permissions = ['read', 'checkin'],
  patch = undefined as (() => Response | Promise<Response>) | undefined,
} = {}) {
  const calls: Call[] = []
  let made = 0
  stubFetch((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    calls.push({ url, method, body })
    const [path, search = ''] = url.split('?')
    if (path === '/v1/session')
      return json({ user: 'bob', csrf_token: 't', expires_at: '2030-01-01T00:00:00Z' })
    if (path === '/v1/setup') return json({ initialised: true })
    if (path === '/v1/me') return json({ user: 'bob', admin: false })
    if (path === '/v1/server') return json({ version: '0', revision: 'x' })
    if (path === BASE) return json({ ...repoInfo, owner: 'acme', name: 'game' })
    if (path === `${BASE}/me`) return json({ permissions })
    const missing = json({ code: 'not_found', message: 'x' }, 404)
    if (path === `${BASE}/issues`) {
      const open = new URLSearchParams(search).get('state') !== 'closed'
      return json({ issues: open ? [issue] : [], next_before: null, total: open ? 1 : 0 })
    }
    if (path === `${BASE}/issues/4`) return json(issue)
    if (path.endsWith('/comments')) return json({ comments: [], next_after: null })
    if (path.endsWith('/events')) return json({ events: [], next_after: null })
    if (path === `${BASE}/labels`) return json([])
    if (old) return missing
    if (path === `${BASE}/milestones` && method === 'POST') {
      if (taken) return json({ code: 'milestone_exists', message: 'taken' }, 409)
      made++
      return json({ ...first, number: 2 })
    }
    if (path === `${BASE}/milestones`) {
      const open = new URLSearchParams(search).get('state') !== 'closed'
      return json({
        milestones: open ? [first] : [],
        next_after: null,
        total: open ? 1 + made : 0,
      })
    }
    if (path === `${BASE}/milestones/1` && method === 'PATCH' && patch) return patch()
    if (path === `${BASE}/milestones/1`) return json(first)
    if (path === `${BASE}/issues/4/milestone`) return json({ ...issue, milestone: null })
    return json({ code: 'milestone_not_found', message: 'no milestone' }, 404)
  })
  return calls
}

async function open(path: string, options = {}) {
  const calls = stubServer(options)
  const app = await mountApp(path)
  await flushPromises()
  return { ...app, calls }
}

afterEach(() => vi.unstubAllGlobals())

describe('milestones', () => {
  it('lists the milestones with progress under the Issues tab', async () => {
    const { w } = await open('/acme/game/milestones')
    expect(w.findComponent(PynRepoShell).props('current')).toBe('issues')
    expect(w.findAll('[data-milestone]')).toHaveLength(1)
    expect(w.find('[data-numbers]').text()).toContain('75% complete')
  })

  it('offers no management without checkin', async () => {
    const { w } = await open('/acme/game/milestones', { permissions: ['read'] })
    expect(w.findComponent(PynMilestoneList).props('canEdit')).toBe(false)
  })

  it('creates a milestone and closes the form', async () => {
    const { w, calls } = await open('/acme/game/milestones')
    await w.find('[data-new-milestone]').trigger('click')
    const list = w.findComponent(PynMilestoneList)
    await list.find('form input').setValue('Next')
    await list.find('form').trigger('submit')
    await flushPromises()
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      title: 'Next',
      description: '',
      due_on: null,
    })
    expect(list.props('editing')).toBe(null)
  })

  it('names a taken title under the field', async () => {
    const { w } = await open('/acme/game/milestones', { taken: true })
    const list = w.findComponent(PynMilestoneList)
    list.vm.$emit('create', { title: 'First release', description: '', dueOn: null })
    await flushPromises()
    expect(list.props('titleError')).toBe('taken')
    expect(list.props('saveError')).toBeUndefined()
  })

  it('asks before dropping a changed edit form', async () => {
    const { w, router } = await open('/acme/game/milestones')
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const list = w.findComponent(PynMilestoneList)
    const tab = () => w.find('[data-status-tab="closed"]').trigger('click')
    await w.find('[data-edit="1"]').trigger('click')
    await list.find('form input').setValue('Renamed')
    await tab()
    await flushPromises()
    await router.push('/acme/game/issues')
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(router.currentRoute.value.fullPath).toBe('/acme/game/milestones')
    expect(list.find<HTMLInputElement>('form input').element.value).toBe('Renamed')
    confirm.mockReturnValue(true)
    await tab()
    await flushPromises()
    expect(router.currentRoute.value.query.state).toBe('closed')
    expect(list.props('editing')).toBe(null)
  })

  it('leaves an unchanged form, and a new one across tabs, without asking', async () => {
    const { w, router } = await open('/acme/game/milestones')
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const list = w.findComponent(PynMilestoneList)
    await w.find('[data-new-milestone]').trigger('click')
    await list.find('form input').setValue('Next')
    await w.find('[data-status-tab="closed"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.state).toBe('closed')
    expect(confirm).not.toHaveBeenCalled()
    await router.push('/acme/game/issues')
    expect(confirm).toHaveBeenCalledTimes(1)
    await list.find('form input').setValue('')
    await router.push('/acme/game/issues')
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/acme/game/issues')
  })

  it('drops a failed close once another change succeeds', async () => {
    const patch = () => json({ code: 'internal', message: 'no luck' }, 500)
    const { w } = await open('/acme/game/milestones', { patch })
    const list = w.findComponent(PynMilestoneList)
    list.vm.$emit('close', 1)
    await flushPromises()
    expect(list.props('stateError')).toContain('no luck')
    list.vm.$emit('create', { title: 'Next', description: '', dueOn: null })
    await flushPromises()
    expect(list.props('stateError')).toBeUndefined()
  })

  it('ignores a close that fails after the tab is switched', async () => {
    let answer!: (r: Response) => void
    const patch = () => new Promise<Response>((resolve) => (answer = resolve))
    const { w } = await open('/acme/game/milestones', { patch })
    const list = w.findComponent(PynMilestoneList)
    list.vm.$emit('close', 1)
    await flushPromises()
    await w.find('[data-status-tab="closed"]').trigger('click')
    await flushPromises()
    answer(json({ code: 'internal', message: 'no luck' }, 500))
    await flushPromises()
    expect(list.props('stateError')).toBeUndefined()
  })

  it('preselects the milestone for an issue opened from its page', async () => {
    const { w, router } = await open('/acme/game/milestones/1')
    const link = w.findAll('a').find((a) => a.attributes('href')?.includes('issues/new'))!
    await router.push(link.attributes('href')!)
    await flushPromises()
    expect(w.findComponent(PynIssueForm).props('milestone')).toBe(1)
  })

  it("shows a milestone's progress and only its issues", async () => {
    const { w, calls } = await open('/acme/game/milestones/1')
    const header = w.findComponent(PynMilestoneHeader)
    expect(header.text()).toContain('Overdue')
    expect(header.text()).toContain('75%')
    expect(header.props('canEdit')).toBe(true)
    expect(w.findAll('[data-issue]')).toHaveLength(1)
    expect(calls.map((c) => c.url)).toContain(`${BASE}/issues?milestone=1&state=open&limit=100`)
  })

  it('closes a milestone from its page and asks before dropping an edit', async () => {
    const patch = () => json({ ...first, state: 'closed' })
    const { w, router, calls } = await open('/acme/game/milestones/1', { patch })
    const header = w.findComponent(PynMilestoneHeader)
    header.vm.$emit('close', 1)
    await flushPromises()
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ state: 'closed' })
    expect(header.props('milestone').state).toBe('closed')
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    header.vm.$emit('update:editing', true)
    await flushPromises()
    await header.find('form input').setValue('Renamed')
    await router.push('/acme/game/issues')
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/acme/game/milestones/1')
  })

  it('says a milestone is not there', async () => {
    const { w } = await open('/acme/game/milestones/9')
    expect(w.findComponent(PynMilestoneHeader).exists()).toBe(false)
    expect(w.text()).not.toContain('does not support milestones')
  })

  it('filters the issue list and links to the milestones', async () => {
    const { w, calls } = await open('/acme/game/issues?milestone=none')
    expect(calls.map((c) => c.url)).toContain(`${BASE}/issues?milestone=none&state=open&limit=100`)
    expect(w.findComponent(PynIssueList).props('selectedMilestone')).toBe('none')
    expect(w.find('a[href="/acme/game/milestones"]').exists()).toBe(true)
  })

  it('takes an issue out of its milestone', async () => {
    const { w, calls } = await open('/acme/game/issues/4')
    const page = w.findComponent(PynIssuePage)
    expect(page.props('issue').milestone?.href).toBe('/acme/game/milestones/1')
    page.vm.$emit('setMilestone', null)
    await flushPromises()
    expect(calls.map((c) => [c.method, c.url])).toContainEqual([
      'DELETE',
      `${BASE}/issues/4/milestone`,
    ])
  })

  it('hides or explains on a server without milestones', async () => {
    const list = await open('/acme/game/issues', { old: true })
    expect(list.w.findAll('[data-issue]')).toHaveLength(1)
    expect(list.w.find('a[href="/acme/game/milestones"]').exists()).toBe(false)
    const page = await open('/acme/game/issues/4', { old: true })
    expect(page.w.findComponent(PynIssuePage).props('canMilestone')).toBe(false)
    expect(page.w.findComponent(PynIssuePage).props('milestones')).toBeUndefined()
    for (const path of ['/acme/game/milestones', '/acme/game/milestones/1']) {
      const { w } = await open(path, { old: true })
      expect(w.text()).toContain('This server does not support milestones.')
    }
  })
})

/** An organization `acme` with one milestone; `held` is the issue's organization milestone. */
function stubOrg({ role = 'owner', issues = [] as unknown[] } = {}) {
  const calls: Call[] = []
  const held = { id: 9, scope: 'organization', number: 1, title: 'Org release' }
  const shared = { ...first, scope: 'organization', title: 'Org release' }
  stubFetch((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    calls.push({ url, method, body })
    const [path] = url.split('?')
    if (path === '/v1/session')
      return json({ user: 'bob', csrf_token: 't', expires_at: '2030-01-01T00:00:00Z' })
    if (path === '/v1/setup') return json({ initialised: true })
    if (path === '/v1/me') return json({ user: 'bob', admin: false })
    if (path === '/v1/server') return json({ version: '0', revision: 'x' })
    if (path === '/v1/owners/acme') return json({ kind: 'org', name: 'acme' })
    if (path === '/v1/orgs/acme')
      return json({ id: 'o', name: 'acme', role, created_at: first.created_at })
    if (path === '/v1/orgs/acme/milestones')
      return json({ milestones: [shared], next_after: null, total: 1 })
    if (path === '/v1/orgs/acme/milestones/1') return json(shared)
    if (path === '/v1/orgs/acme/milestones/1/issues')
      return json({ issues, next_after: null, total: issues.length })
    if (path === BASE) return json({ ...repoInfo, owner: 'acme', name: 'game' })
    if (path === `${BASE}/me`) return json({ permissions: ['read', 'checkin'] })
    if (path === `${BASE}/issues/4`) return json({ ...issue, milestone: held })
    if (path === `${BASE}/issues` && method === 'POST') return json({ ...issue, number: 4 })
    if (path.startsWith(`${BASE}/issues/4/organization-milestone/`))
      return json({ ...issue, milestone: held })
    if (path === `${BASE}/issues`)
      return json({ issues: [{ ...issue, milestone: held }], next_before: null, total: 1 })
    if (path.endsWith('/comments')) return json({ comments: [], next_after: null })
    if (path.endsWith('/events')) return json({ events: [], next_after: null })
    if (path === `${BASE}/labels`) return json([])
    if (path === `${BASE}/milestones`)
      return json({ milestones: [first], next_after: null, total: 1 })
    return json({ code: 'not_found', message: 'x' }, 404)
  })
  return calls
}

async function openOrg(path: string, options = {}) {
  const calls = stubOrg(options)
  const app = await mountApp(path)
  await flushPromises()
  return { ...app, calls }
}

describe('organization milestones', () => {
  it('lets an owner manage them, with links to the organization pages', async () => {
    const { w } = await openOrg('/acme/-/milestones')
    const list = w.findComponent(PynMilestoneList)
    expect(list.props('canEdit')).toBe(true)
    expect(list.props('milestones')[0].href).toBe('/acme/-/milestones/1')
  })

  it('offers a member no management', async () => {
    const { w } = await openOrg('/acme/-/milestones', { role: 'member' })
    expect(w.findComponent(PynMilestoneList).props('canEdit')).toBe(false)
  })

  it('shows the issues of a milestone across repositories', async () => {
    const other = { owner: 'acme', name: 'tools', issue }
    const { w } = await openOrg('/acme/-/milestones/1', { issues: [other] })
    expect(w.findComponent(PynMilestoneHeader).exists()).toBe(true)
    expect(w.text()).toContain('acme/tools')
  })

  it('says which state of issues the viewer sees none of, and switches between them', async () => {
    const { w, router, calls } = await openOrg('/acme/-/milestones/1')
    expect(w.text()).toContain('This milestone has no open issues that you can see.')
    await w.find('[data-status-tab="closed"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.state).toBe('closed')
    expect(calls.map((c) => c.url)).toContain('/v1/orgs/acme/milestones/1/issues?state=closed')
    expect(w.text()).toContain('This milestone has no closed issues that you can see.')
  })

  it('never takes an organization milestone for the repository one of the same number', async () => {
    const { w, calls } = await openOrg('/acme/game/issues/4')
    const page = w.findComponent(PynIssuePage)
    expect(page.props('issue').milestone?.href).toBe('/acme/-/milestones/1')
    expect(calls.some((c) => c.url.includes(`${BASE}/milestones/1`))).toBe(false)
  })

  it('puts an issue in an organization milestone or a repository one', async () => {
    const { w, calls } = await openOrg('/acme/game/issues/4')
    const page = w.findComponent(PynIssuePage)
    page.vm.$emit('setMilestone', 1, 'organization')
    await flushPromises()
    page.vm.$emit('setMilestone', 1)
    await flushPromises()
    expect(calls.filter((c) => c.method === 'PUT').map((c) => c.url)).toEqual([
      `${BASE}/issues/4/organization-milestone/1`,
      `${BASE}/issues/4/milestone/1`,
    ])
  })

  it('opens an issue in an organization milestone', async () => {
    const { w, calls } = await openOrg('/acme/game/issues/new')
    const form = w.findComponent(PynIssueForm)
    form.vm.$emit('submit', {
      title: 'Moat',
      body: '',
      milestone: 1,
      milestoneScope: 'organization',
    })
    await flushPromises()
    expect(calls.map((c) => [c.method, c.url])).toContainEqual([
      'PUT',
      `${BASE}/issues/4/organization-milestone/1`,
    ])
  })

  it('filters the repository list by an organization milestone, apart from its own', async () => {
    const { w, router, calls } = await openOrg('/acme/game/issues')
    const list = w.findComponent(PynIssueList)
    expect(list.props('issues')[0].milestone?.href).toBe('/acme/-/milestones/1')
    list.vm.$emit('selectMilestone', 1, 'organization')
    await flushPromises()
    expect(router.currentRoute.value.query.milestone).toBe('organization:1')
    expect(list.props('selectedMilestone')).toBe(1)
    expect(list.props('selectedMilestoneScope')).toBe('organization')
    expect(calls.map((c) => c.url)).toContain(
      `${BASE}/issues?milestone=organization%3A1&state=open&limit=100`,
    )
    list.vm.$emit('selectMilestone', 1)
    await flushPromises()
    expect(calls.map((c) => c.url)).toContain(`${BASE}/issues?milestone=1&state=open&limit=100`)
  })
})
