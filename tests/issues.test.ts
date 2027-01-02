import { flushPromises } from '@vue/test-utils'
import {
  PynIssueTemplateChooser,
  PynNewIssue,
  PynIssueList,
  PynIssuePage,
  PynMyWorkList,
  PynContextSidebar,
} from '@avalon-initiative/pyn-common-ui'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { toTimeline } from '../src/state/issue.state'
import { repo as repoInfo } from './fixtures/landing-data'
import { mountApp } from './helpers/app'
import { json, stubFetch } from './helpers/http'

const BASE = '/v1/repos/acme/game'
const who = (user: string) => ({ user })
const bug = { id: 7, name: 'bug', color: 'd73a4a', description: '' }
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
  labels: [bug],
  comments: 0,
  body: 'It renders grey.',
}

type Call = { url: string; method: string; body: unknown }

/** A server with one open issue; `old` answers as one without issues, `refuse` fails closes and edits. */
function stubServer({
  old = false,
  refuse = false,
  refuseCreate = false,
  permissions = ['read', 'checkin'],
  internal = false,
  visibility = 'private',
  anonymous = false,
  listInternal = false,
  hold = undefined as Promise<void> | undefined,
  templates = undefined as object | undefined,
} = {}) {
  const calls: Call[] = []
  const said: unknown[] = []
  stubFetch((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    calls.push({ url, method, body })
    const [path, search = ''] = url.split('?')
    if (path === '/v1/session' && anonymous) return json({ code: 'unauthorized' }, 401)
    if (path === '/v1/session')
      return json({ user: 'bob', csrf_token: 't', expires_at: '2030-01-01T00:00:00Z' })
    if (path === '/v1/setup') return json({ initialised: true })
    if (path === '/v1/me') return json({ user: 'bob', admin: false })
    if (path === '/v1/server') return json({ version: '0', revision: 'x' })
    if (path === '/v1/me/pulls') return json({ pulls: [], total: 0, next_after: null })
    if (path === '/v1/me/issues') {
      const team = new URLSearchParams(search).has('relation')
      const title = team ? 'Team banner' : issue.title
      const mine = { owner: 'acme', name: 'game', issue: { ...issue, title } }
      return json({ issues: [mine], total: 1, next_after: null })
    }
    if (path === BASE) return json({ ...repoInfo, owner: 'acme', name: 'game', visibility })
    if (path === `${BASE}/me`) return json({ permissions })
    const missing = json({ code: 'not_found', message: 'x' }, 404)
    if (old) return missing
    if (path === `${BASE}/issues` && method === 'POST' && refuseCreate)
      return json({ code: 'conflict', message: 'refused' }, 409)
    if (path === `${BASE}/issues` && method === 'POST') {
      const made = () => json({ ...issue, number: 5 })
      return hold ? hold.then(made) : made()
    }
    if (path === `${BASE}/issue-templates` && templates)
      return json({
        blank_issues: true,
        contact_links: [],
        problems: [],
        templates: [],
        source: '.pyn/issues/templates',
        ...templates,
      })
    if (path === `${BASE}/milestones`) {
      const first = { number: 2, title: 'Gate', description: '', state: 'open', due_on: null }
      return json({
        milestones: [{ ...first, open_issues: 0, closed_issues: 0 }],
        next_after: null,
      })
    }
    if (path === `${BASE}/issues/5/milestone/2`) return refuse ? missing : json(issue)
    if (path.startsWith(`${BASE}/issues/4/comments/`) && method === 'DELETE') {
      said.length = 0
      return new Response(null, { status: 204 })
    }
    if (path === `${BASE}/issues`) {
      const open = new URLSearchParams(search).get('state') !== 'closed'
      return json({
        issues: open ? [{ ...issue, internal: listInternal }] : [],
        next_before: null,
        total: open ? 1 : 0,
      })
    }
    if (refuse && (method === 'PATCH' || path.endsWith('/close')))
      return json({ code: 'conflict', message: 'refused' }, 409)
    if (path === `${BASE}/issues/4` || path === `${BASE}/issues/5`)
      return json({ ...issue, internal })
    if (path === `${BASE}/assignees`) {
      const q = new URLSearchParams(search).get('q')
      return json({
        assignees: [who(q ? 'carol' : 'alice')],
        teams: [{ slug: 'art', name: 'Art' }],
        next_after: null,
      })
    }
    if (path === `${BASE}/issues/5/labels/7`) return refuse ? missing : json(issue)
    if (path === `${BASE}/issues/5/assignees/bob`) return json(issue)
    if (path === `${BASE}/issues/5/team-assignees/art`) return json(issue)
    if (path === `${BASE}/issues/4/team-assignees/art`) return json(issue)
    if (path === `${BASE}/issues/4/assignees/bob`) return json(issue)
    if (path === `${BASE}/issues/4/close`) return json({ ...issue, state: 'closed' })
    if (path.endsWith('/comments') && method === 'POST') {
      const made = {
        id: 1,
        author: who('bob'),
        internal: false,
        ...body,
        created_at: issue.created_at,
      }
      said.push(made)
      return json(made)
    }
    if (path.endsWith('/comments')) return json({ comments: said, next_after: null })
    if (path.endsWith('/events')) return json({ events: [], next_after: null })
    if (path === `${BASE}/labels`) return json([bug])
    return missing
  })
  return calls
}

async function open(path: string, options = {}) {
  const calls = stubServer(options)
  const app = await mountApp(path)
  await flushPromises()
  return { ...app, calls }
}

const issuesLink = (w: Awaited<ReturnType<typeof open>>['w']) =>
  w.findComponent(PynContextSidebar).find('a[href="/acme/game/issues"]')

afterEach(() => vi.unstubAllGlobals())

describe('issues', () => {
  it('is in the sidebar with the open count and lists the issues', async () => {
    const { w } = await open('/acme/game/issues')
    expect(issuesLink(w).find('[data-count]').text()).toBe('1')
    expect(w.findAll('[data-issue]')).toHaveLength(1)
    expect(w.text()).toContain('Drawbridge is grey')
  })

  it('lists only epics on the Epics page and opens a new one as an epic', async () => {
    const { w, calls, router } = await open('/acme/game/epics')
    expect(calls.map((c) => c.url)).toContain(`${BASE}/issues?type=epic&state=open&limit=100`)
    expect(w.find('a[href="/acme/game/issues/new"]').exists()).toBe(false)
    await router.push(w.find('a[href="/acme/game/issues/new?type=epic"]').attributes('href')!)
    await flushPromises()
    expect(w.findComponent(PynNewIssue).props('type')).toBe('epic')
  })

  it('does not call an empty Epics page a search with no matches', async () => {
    const { w } = await open('/acme/game/epics?state=closed')
    expect(w.findComponent(PynIssueList).props('filtered')).toBe(false)
    const filtered = await open('/acme/game/epics?label=bug')
    expect(filtered.w.findComponent(PynIssueList).props('filtered')).toBe(true)
  })

  it('sends the status and label filters to the server', async () => {
    const { calls } = await open('/acme/game/issues?state=closed&label=bug')
    const asked = calls.map((c) => c.url)
    expect(asked).toContain(`${BASE}/issues?label=bug&state=closed&limit=100`)
  })

  it('hides the sidebar item and explains on a server without issues', async () => {
    const { w } = await open('/acme/game/issues', { old: true })
    expect(issuesLink(w).exists()).toBe(false)
    expect(w.text()).toContain('This server does not support issues.')
  })

  it('asks a signed-out visitor to sign in to comment', async () => {
    const { w } = await open('/acme/game/issues/4', {
      anonymous: true,
      visibility: 'public',
      permissions: ['read'],
    })
    expect(w.text()).toContain('Sign in to comment.')
    expect(w.find('[data-new-comment]').exists()).toBe(false)
    const link = w.findAll('a').find((a) => a.attributes('href')?.includes('issues%2F4'))
    expect(link?.attributes('href')).toMatch(/^\/login\?/)
  })

  it('shows no sign-in prompt to someone signed in', async () => {
    const { w } = await open('/acme/game/issues/4')
    expect(w.text()).not.toContain('Sign in to comment.')
  })

  it('calls a team-only issue "Team only" in the list', async () => {
    const { w } = await open('/acme/game/issues', { listInternal: true })
    expect(w.find('[data-issue]').text()).toContain('Team only')
    expect(w.find('[data-issue]').text()).not.toContain('Internal')
  })

  it('opens pages without an injection warning', async () => {
    const warn = vi.spyOn(console, 'warn')
    await open('/acme/game/issues/4')
    expect(warn.mock.calls.flat().join(' ')).not.toContain('Symbol(session)')
    warn.mockRestore()
  })

  it.each([
    ['closing', 'close', { reason: 'completed', body: '' }],
    ['assigning', 'assign', 'bob'],
    ['unassigning', 'unassign', 'bob'],
  ])('rereads the counts of your work after %s', async (_, event, payload) => {
    const { w, calls } = await open('/acme/game/issues/4')
    const counts = () => calls.filter((c) => c.url === '/v1/me/issues?limit=1&state=open').length
    const before = counts()
    w.findComponent(PynIssuePage).vm.$emit(event, payload)
    await flushPromises()
    expect(counts()).toBe(before + 1)
  })

  it('offers the teams and people the server finds, and assigns a team', async () => {
    const { w, calls } = await open('/acme/game/issues/4')
    const page = w.findComponent(PynIssuePage)
    expect(page.props('teamCandidates')).toMatchObject([{ slug: 'art', name: 'Art' }])
    expect(page.props('assigneeCandidates')).toEqual([who('bob'), who('alice')])
    page.vm.$emit('searchAssignees', 'car')
    await flushPromises()
    expect(page.props('assigneeCandidates')).toEqual([who('carol')])
    page.vm.$emit('assignTeam', 'art')
    page.vm.$emit('unassignTeam', 'art')
    await flushPromises()
    const sent = calls.filter((c) => c.url === `${BASE}/issues/4/team-assignees/art`)
    expect(sent.map((c) => c.method)).toContain('PUT')
  })

  it('does not ask who can be assigned without the right to assign', async () => {
    const { calls } = await open('/acme/game/issues/4', { permissions: ['read'] })
    expect(calls.map((c) => c.url)).not.toContain(`${BASE}/assignees`)
  })

  it('lists the issues of your teams apart from your own', async () => {
    const { w, calls } = await open('/_/issues')
    const list = w.findComponent(PynMyWorkList)
    expect(list.props('teamItems')).toMatchObject([{ issue: { title: 'Team banner' } }])
    expect(list.props('items')).toMatchObject([{ issue: { title: 'Drawbridge is grey' } }])
    expect(calls.map((c) => c.url)).toContain('/v1/me/issues?relation=team_assigned&state=open')
  })

  it('posts the typed comment before closing', async () => {
    const { w, calls } = await open('/acme/game/issues/4')
    await w.find('[data-new-comment] textarea').setValue('done')
    await w.find('[data-state-button]').trigger('click')
    await flushPromises()
    const sent = calls.filter((c) => c.method === 'POST')
    expect(sent.map((c) => [c.url, c.body])).toEqual([
      [`${BASE}/issues/4/comments`, { body: 'done' }],
      [`${BASE}/issues/4/close`, { reason: 'completed' }],
    ])
  })

  const posts = (calls: Call[]) =>
    calls.filter((c) => c.method === 'POST').map((c) => [c.url, c.body])
  const teamOnly = (w: Awaited<ReturnType<typeof open>>['w']) =>
    w.find<HTMLInputElement>('[data-new-comment] input[type="checkbox"]')

  it.each([
    ['a comment', '[data-new-comment] [data-submit]', []],
    ['a close', '[data-state-button]', [[`${BASE}/issues/4/close`, { reason: 'completed' }]]],
  ])('sends a team-only draft as team only with %s', async (_, button, after) => {
    const { w, calls } = await open('/acme/game/issues/4')
    await w.find('[data-new-comment] textarea').setValue('secret')
    await teamOnly(w).setValue(true)
    await w.find(button).trigger(button.endsWith('[data-submit]') ? 'submit' : 'click')
    await flushPromises()
    expect(posts(calls)).toEqual([
      [`${BASE}/issues/4/comments`, { body: 'secret', internal: true }],
      ...after,
    ])
  })

  it('keeps a comment on a team-only issue team only, and drops the switch on moving', async () => {
    const { w, calls, router } = await open('/acme/game/issues/4', { internal: true })
    await w.find('[data-new-comment] textarea').setValue('secret')
    await w.find('[data-new-comment]').trigger('submit')
    await flushPromises()
    expect(posts(calls)[0][1]).toEqual({ body: 'secret', internal: true })
    w.findComponent(PynIssuePage).vm.$emit('update:commentInternal', true)
    await router.push('/acme/game/issues/5')
    await flushPromises()
    expect(w.findComponent(PynIssuePage).props('commentInternal')).toBe(false)
  })

  it('offers the team-only switch to those with a role only', async () => {
    const { w } = await open('/acme/game/issues/4', {
      permissions: ['read'],
      visibility: 'public',
    })
    expect(w.findComponent(PynIssuePage).props('canSetInternal')).toBe(false)
    expect(w.findComponent(PynIssuePage).props('canPostInternal')).toBe(false)
    expect(w.findComponent(PynIssuePage).props('deletableComments')).toEqual([])
  })

  it('makes an issue team only and deletes a comment', async () => {
    const { w, calls } = await open('/acme/game/issues/4')
    const page = w.findComponent(PynIssuePage)
    page.vm.$emit('submitComment', 'oops')
    await flushPromises()
    expect(page.props('deletableComments')).toEqual(['c1'])
    page.vm.$emit('deleteComment', 'c1')
    page.vm.$emit('setInternal', true)
    await flushPromises()
    const sent = calls.map((c) => [c.method, c.url, c.body])
    expect(sent).toContainEqual(['DELETE', `${BASE}/issues/4/comments/1`, undefined])
    expect(sent).toContainEqual(['PATCH', `${BASE}/issues/4`, { internal: true }])
    expect(page.props('timeline')).toEqual([])
  })

  it.each([false, true])(
    'opens a team-only issue in a milestone (refused: %s)',
    async (refused) => {
      const { w, router, calls } = await open('/acme/game/issues/new', { refuse: refused })
      const form = w.findComponent(PynNewIssue)
      form.vm.$emit('submit', { title: 'Gate', body: '', internal: true, milestone: 2 })
      await flushPromises()
      expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({ internal: true })
      expect(calls.map((c) => c.url)).toContain(`${BASE}/issues/5/milestone/2`)
      expect(router.currentRoute.value.path).toBe('/acme/game/issues/5')
      const error = w.findComponent(PynIssuePage).props('milestoneError')
      expect(!!error).toBe(refused)
    },
  )

  it('shows the posted comment when closing then fails', async () => {
    const { w } = await open('/acme/game/issues/4', { refuse: true })
    await w.find('[data-new-comment] textarea').setValue('posted once')
    await w.find('[data-state-button]').trigger('click')
    await flushPromises()
    const page = w.findComponent(PynIssuePage)
    expect(page.props('timeline')).toMatchObject([{ id: 'c1' }])
    expect(page.props('comment')).toBe('')
    expect(page.props('stateError')).toBeTruthy()
  })

  it('asks before unsent text is dropped for the same number elsewhere', async () => {
    const ask = vi.fn(() => false)
    vi.stubGlobal('confirm', ask)
    const { w, router } = await open('/acme/game/issues/4')
    await w.find('[data-new-comment] textarea').setValue('half written')
    for (const path of ['/acme/other/issues/4', '/other/game/issues/4']) await router.push(path)
    expect(ask).toHaveBeenCalledTimes(2)
    expect(router.currentRoute.value.path).toBe('/acme/game/issues/4')
  })

  it('drops an edit failure when another edit is opened', async () => {
    const { w } = await open('/acme/game/issues/4', { refuse: true })
    const page = w.findComponent(PynIssuePage)
    page.vm.$emit('update:editingId', 'body')
    page.vm.$emit('saveBody', 'new')
    page.vm.$emit('update:editingTitle', true)
    page.vm.$emit('saveTitle', 'new')
    await flushPromises()
    expect(page.props('editError')).toBeTruthy()
    expect(page.props('titleError')).toBeTruthy()
    page.vm.$emit('update:editingId', null)
    page.vm.$emit('update:editingTitle', false)
    await flushPromises()
    expect(page.props('editError')).toBeUndefined()
    expect(page.props('titleError')).toBeUndefined()
  })

  it('opens a new issue and goes to it', async () => {
    const { w, router, calls } = await open('/acme/game/issues/new')
    await w.find('[data-new-issue] form input').setValue('Moat leaks')
    await w.find('[data-new-issue] form').trigger('submit')
    await flushPromises()
    expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({ title: 'Moat leaks' })
    expect(router.currentRoute.value.path).toBe('/acme/game/issues/5')
  })

  it('does not pull back someone who left while the issue was being opened', async () => {
    let release = () => {}
    const hold = new Promise<void>((done) => (release = done))
    const { w, router } = await open('/acme/game/issues/new', { hold })
    w.findComponent(PynNewIssue).vm.$emit('submit', { title: 'Moat', body: '' })
    await router.push('/acme/game/issues')
    release()
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/acme/game/issues')
  })

  const picks = { labels: [7], assignees: ['bob'], teamAssignees: ['art'] }

  it('sends labels and assignees with the new issue, and assigns the team after', async () => {
    const { w, calls } = await open('/acme/game/issues/new')
    w.findComponent(PynNewIssue).vm.$emit('submit', { title: 'Moat', body: '', ...picks })
    await flushPromises()
    expect(posts(calls)).toEqual([
      [`${BASE}/issues`, expect.objectContaining({ labels: ['bug'], assignees: ['bob'] })],
    ])
    const puts = calls.filter((c) => c.method === 'PUT').map((c) => c.url)
    expect(puts).toEqual([`${BASE}/issues/5/team-assignees/art`])
  })

  it('stays for the next issue with "Create more", keeping the picks', async () => {
    const { w, router } = await open('/acme/game/issues/new')
    const form = w.findComponent(PynNewIssue)
    await form.find('input').setValue('Moat leaks')
    form.vm.$emit('update:pickedLabels', [7])
    form.vm.$emit('submit', { title: 'Moat leaks', body: '', labels: [7], createMore: true })
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/acme/game/issues/new')
    expect(form.props('title')).toBe('')
    expect(form.props('pickedLabels')).toEqual([7])
    expect(w.find('a[href="/acme/game/issues/5"]').exists()).toBe(true)
  })

  it('keeps the draft when the issue cannot be opened', async () => {
    const { w, router } = await open('/acme/game/issues/new', { refuseCreate: true })
    const form = w.findComponent(PynNewIssue)
    await form.find('input').setValue('Moat leaks')
    await form.find('form').trigger('submit')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/acme/game/issues/new')
    expect(form.props('title')).toBe('Moat leaks')
    expect(form.props('error')).toBeTruthy()
  })

  it('offers labels and assignees to those who may triage only', async () => {
    const { w, calls } = await open('/acme/game/issues/new', { permissions: ['read'] })
    const form = w.findComponent(PynNewIssue)
    expect(form.props('canLabel')).toBe(false)
    expect(form.props('canAssign')).toBe(false)
    expect(calls.map((c) => c.url)).not.toContain(`${BASE}/labels`)
  })

  const report = {
    id: 'bug.yml',
    name: 'Bug report',
    description: 'Something is broken',
    title: '[Bug] ',
    type: 'bug',
    labels: ['bug'],
    assignees: ['alice'],
    fields: [
      { type: 'textarea', id: 'log', label: 'Log', render: 'text', options: [] },
      { type: 'upload', id: 'shot', label: 'Screenshot', required: true, options: [] },
    ],
  }
  const created = (calls: Call[]) =>
    calls.find((c) => c.method === 'POST')?.body as Record<string, unknown>
  const pick = async (w: Awaited<ReturnType<typeof open>>['w'], id: string) => {
    w.findComponent(PynIssueTemplateChooser).vm.$emit('choose', id ? report : null)
    await flushPromises()
  }

  it('offers the templates and opens an issue from the chosen form', async () => {
    const { w, router, calls } = await open('/acme/game/issues/new', {
      templates: { templates: [report] },
    })
    expect(w.findComponent(PynNewIssue).exists()).toBe(false)
    await pick(w, 'bug.yml')
    expect(router.currentRoute.value.query).toEqual({ template: 'bug.yml' })
    const form = w.findComponent(PynNewIssue)
    form.vm.$emit('update:values', { log: 'boom', shot: '' })
    await form.find('form').trigger('submit')
    await flushPromises()
    expect(created(calls)).toMatchObject({
      title: '[Bug]',
      type: 'bug',
      template: 'bug.yml',
      labels: ['bug'],
      assignees: ['alice'],
      body: '### Log\n\n```text\nboom\n```\n\n### Screenshot\n\n_No response_',
    })
  })

  it('leaves labels and assignees to the server for those who may not set them', async () => {
    const { w, calls } = await open('/acme/game/issues/new?template=bug.yml', {
      permissions: ['read'],
      templates: { templates: [report], problems: [{ path: 'x.yml', message: 'bad' }] },
    })
    await w.find('[data-new-issue] form').trigger('submit')
    await flushPromises()
    expect(created(calls).template).toBe('bug.yml')
    expect(created(calls)).not.toHaveProperty('labels')
    expect(created(calls)).not.toHaveProperty('assignees')
    expect(w.text()).not.toContain('x.yml')
  })

  it('names unreadable template files to those with checkin', async () => {
    const problems = [{ path: 'x.yml', message: 'bad', skipped: true }]
    const { w } = await open('/acme/game/issues/new', { templates: { problems } })
    expect(w.text()).toContain('x.yml was left out: bad')
  })

  it('keeps a blank issue out when the repository turned it off', async () => {
    const { w, router } = await open('/acme/game/issues/new?template=blank', {
      templates: { blank_issues: false, templates: [report] },
    })
    const chooser = w.findComponent(PynIssueTemplateChooser)
    expect(chooser.props()).toMatchObject({ open: true, blank: false })
    expect(w.findComponent(PynNewIssue).exists()).toBe(false)
    chooser.vm.$emit('close')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/acme/game/issues')
  })

  it('offers a blank issue when the templates cannot be read', async () => {
    const { w } = await open('/acme/game/issues/new')
    expect(w.findComponent(PynNewIssue).props()).toMatchObject({
      template: null,
      canChooseTemplate: false,
    })
  })

  it('merges comments and events by time, naming the label of an event', () => {
    const at = (h: number) => `2026-10-01T0${h}:00:00Z`
    const timeline = toTimeline(
      [{ id: 2, author: who('bob'), body: 'hi', internal: true, created_at: at(2) }],
      [
        { id: 2, kind: 'labeled', actor: who('bob'), at: at(3), internal: false, to: 'bug' },
        { id: 1, kind: 'closed', actor: who('bob'), at: at(1), internal: false, to: 'duplicate' },
      ],
      [{ ...bug, color: '#d73a4a' }],
    )
    expect(timeline).toMatchObject([
      { id: 'e1', reason: 'duplicate', visibility: 'public' },
      { id: 'c2', visibility: 'internal' },
      { id: 'e2', label: { id: 7, color: '#d73a4a' } },
    ])
  })
})
