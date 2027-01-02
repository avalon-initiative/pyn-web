import { flushPromises } from '@vue/test-utils'
import { PynBoard, PynBoardList } from '@avalon-initiative/pyn-common-ui'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountApp } from './helpers/app'
import { json, refuse, reply, stubFetch } from './helpers/http'

const BOARDS = '/v1/orgs/acme/boards'
const board = {
  number: 1,
  title: 'Delivery',
  description: '',
  scope: 'teams',
  team: 'art',
  statuses: [
    { id: 5, name: 'Doing' },
    { id: 6, name: 'Done' },
  ],
  can_manage: true,
  created_at: '2026-10-01T09:00:00Z',
  updated_at: '2026-10-01T09:00:00Z',
}
const issue = (number: number, status: number | null) => ({
  owner: 'acme',
  name: 'game',
  status,
  issue: {
    number,
    title: `Issue ${number}`,
    type: 'bug',
    state: 'open',
    internal: false,
    author: { user: 'bob' },
    created_at: `2026-10-0${number}T09:00:00Z`,
    updated_at: '2026-10-01T09:00:00Z',
    assignees: [],
    labels: [],
    milestone: null,
    comments: 0,
  },
})
const art = (role: string) => ({
  id: 't1',
  slug: 'art',
  name: 'Art',
  description: '',
  created_at: '2026-10-01T09:00:00Z',
  members: ['bob'],
  member_roles: [{ user: 'bob', role }],
  repos: [],
})

type Call = { url: string; method: string; body: unknown }

/** An organization `acme` with one board holding issue 1 in no status and issue 2 in "Doing". */
const sprint = (number: number, state: string) => ({
  number,
  title: `Sprint ${number}`,
  starts_on: '2026-10-05',
  ends_on: '2026-10-18',
  state,
  started_at: null,
  completed_at: null,
  created_at: '2026-10-01T09:00:00Z',
  updated_at: '2026-10-01T09:00:00Z',
  issues: { open: 0, closed: 0, hidden: null },
})

// Without `sprinting` the server has no sprint routes.
function stubServer({
  role = 'member',
  teamRole = 'member',
  refused = false,
  sprinting = false,
  carried = false, // sprint 1 is completed and issue 2 moved on to sprint 2
} = {}) {
  const calls: Call[] = []
  let items = [issue(1, null), issue(2, 5)].map((i) => ({ ...i, sprint: null as number | null }))
  let sprints = [sprint(1, 'running'), sprint(2, 'planned')]
  if (sprinting) items[1]!.sprint = 1
  if (carried) {
    sprints = [sprint(1, 'completed'), sprint(2, 'running')]
    items[1]!.sprint = 2
  }
  let statuses: { id: number; name: string; closes_as?: string | null }[] = board.statuses
  let settings = { move_changes_state: true, reopen_restores_status: true }
  const counts = (listed = items) =>
    [null, ...statuses.map((s) => s.id)].map((status) => ({
      status,
      count: listed.filter((i) => i.status === status).length,
    }))
  stubFetch((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    calls.push({ url, method, body })
    const [path, search = ''] = url.split('?')
    const query = new URLSearchParams(search)
    if (path === '/v1/session')
      return json({ user: 'bob', csrf_token: 't', expires_at: '2030-01-01T00:00:00Z' })
    if (path === '/v1/setup') return json({ initialised: true })
    if (path === '/v1/me') return json({ user: 'bob', admin: false })
    if (path === '/v1/server') return json({ version: '0', revision: 'x' })
    if (path === '/v1/orgs/acme')
      return json({ name: 'acme', role, created_at: '2026-10-01T09:00:00Z' })
    if (path === '/v1/orgs/acme/teams') return json([art(teamRole)])
    if (path === BOARDS && method === 'POST') return json({ ...board, number: 2, title: 'New' })
    if (path === BOARDS) return json({ boards: [board] })
    if (path === '/v1/orgs/acme/board-settings') {
      settings = { ...settings, ...body }
      return json(settings)
    }
    if (path === `${BOARDS}/1` && method === 'PATCH') {
      if (refused) return refuse(400, 'invalid_request', 'title too long')
      return json({ ...board, ...body, statuses, can_manage: true })
    }
    if (path === `${BOARDS}/1` && method === 'DELETE') return reply(204)
    if (path === `${BOARDS}/1/statuses/6` && method === 'PATCH') {
      statuses = statuses.map((s) => (s.id === 6 ? { ...s, ...body } : s))
      return json({ ...board, statuses, can_manage: true })
    }
    if (path === `${BOARDS}/1`) return json({ ...board, statuses, can_manage: role === 'owner' })
    if (path === `${BOARDS}/1/items`) {
      const wanted = query.get('status')
      const within = query.get('sprint')
      const number = within === 'current' ? 1 : Number(within)
      const listed = items.filter(
        (i) =>
          within === null ||
          (within === 'none' ? i.sprint === null : i.sprint === number) ||
          (carried && number === 1 && i.issue.number === 2),
      )
      const held = listed.filter((i) => wanted === null || String(i.status ?? 'none') === wanted)
      return json({ items: held, next_after: null, total: held.length, counts: counts(listed) })
    }
    if (sprinting && path.startsWith(`${BOARDS}/1/sprints`)) {
      const [, , , , , , , n, action, , of] = path.split('/')
      const number = Number(n)
      if (action === 'items') {
        const held = items.find((i) => i.issue.number === Number(of))!
        held.sprint = method === 'PUT' ? number : null
        return method === 'PUT' ? json(held) : reply(204)
      }
      if (action === 'complete') {
        sprints = sprints.map((x) => (x.number === number ? { ...x, state: 'completed' } : x))
        return json(sprint(number, 'completed'))
      }
      if (method === 'DELETE') {
        sprints = sprints.filter((x) => x.number !== number)
        return reply(204)
      }
      if (method === 'POST' && !n) {
        sprints = [...sprints, { ...sprint(3, 'planned'), ...body }]
        return json(sprints.at(-1))
      }
      return json({ sprints })
    }
    if (path.startsWith(`${BOARDS}/1/items/game/`)) {
      if (refused) return refuse(403, 'forbidden', 'no check-in there')
      const number = Number(path.split('/').at(-1))
      const within = items.find((i) => i.issue.number === number)?.sprint ?? null
      items = items.filter((i) => i.issue.number !== number)
      if (method === 'DELETE') return reply(204)
      const put = issue(number, body.status)
      if (statuses.find((s) => s.id === body.status)?.closes_as) put.issue.state = 'closed'
      items.push({ ...put, sprint: within })
      return json({ ...put, sprint: within })
    }
    if (path === `${BOARDS}/1/statuses/5` && method === 'DELETE') {
      statuses = statuses.filter((s) => s.id !== 5)
      const to = Number(query.get('move_to'))
      items = items.map((i) => (i.status === 5 ? { ...i, status: to } : i))
      return json({ ...board, statuses })
    }
    return json({ code: 'not_found', message: 'x' }, 404)
  })
  return calls
}

async function open(path: string, options?: Parameters<typeof stubServer>[0]) {
  const calls = stubServer(options)
  const { w } = await mountApp(path)
  await flushPromises()
  return { w, calls }
}

type Column = { status: number | null; count: number; items: { issue: { number: number } }[] }
const shown = (columns: Column[]) =>
  columns.map((c) => [c.status, c.count, c.items.map((i) => i.issue.number)])

afterEach(() => vi.unstubAllGlobals())

describe('organization boards', () => {
  it('offers an owner any board and a lead one of their team', async () => {
    const owner = (await open('/acme/-/boards', { role: 'owner' })).w.findComponent(PynBoardList)
    expect(owner.props('allowOrganization')).toBe(true)
    expect(owner.props('boards')[0]).toMatchObject({
      href: '/acme/-/boards/1',
      team: { name: 'Art' },
    })
    const lead = (await open('/acme/-/boards', { teamRole: 'lead' })).w.findComponent(PynBoardList)
    expect([lead.props('canCreate'), lead.props('allowOrganization')]).toEqual([true, false])
    const member = (await open('/acme/-/boards')).w.findComponent(PynBoardList)
    expect(member.props('canCreate')).toBe(false)
  })

  it('creates a board and lists it', async () => {
    const { w, calls } = await open('/acme/-/boards', { role: 'owner' })
    const list = w.findComponent(PynBoardList)
    list.vm.$emit('create', { title: 'New', description: '', team: null })
    await flushPromises()
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      title: 'New',
      description: null,
      team: null,
    })
    expect(list.props('boards')).toHaveLength(2)
  })

  it('shows a column per status and follows a move and a removal', async () => {
    const { w, calls } = await open('/acme/-/boards/1?layout=board')
    const page = w.findComponent(PynBoard)
    expect(page.props('canManage')).toBe(false)
    expect(shown(page.props('columns'))).toEqual([
      [null, 1, [1]],
      [5, 1, [2]],
      [6, 0, []],
    ])
    page.vm.$emit('move', { owner: 'acme', name: 'game', number: 1, from: null, status: 5 })
    await flushPromises()
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ status: 5 })
    expect(shown(page.props('columns'))).toEqual([
      [null, 0, []],
      [5, 2, [2, 1]],
      [6, 0, []],
    ])
    page.vm.$emit('remove', { owner: 'acme', name: 'game', number: 2 })
    await flushPromises()
    expect(shown(page.props('columns'))[1]).toEqual([5, 1, [1]])
    expect(page.props('busy')).toBe(false)
  })

  it('reads the issues again after a status is removed', async () => {
    const { w } = await open('/acme/-/boards/1?layout=board', { role: 'owner' })
    const page = w.findComponent(PynBoard)
    page.vm.$emit('deleteStatus', { id: 5, moveTo: 6 })
    await flushPromises()
    expect(shown(page.props('columns'))).toEqual([
      [null, 1, [1]],
      [6, 1, [2]],
    ])
  })

  it('shows what the server refused and leaves the card', async () => {
    const { w } = await open('/acme/-/boards/1?layout=board', { refused: true })
    const page = w.findComponent(PynBoard)
    page.vm.$emit('move', { owner: 'acme', name: 'game', number: 1, from: null, status: 5 })
    await flushPromises()
    expect(page.props('moveError')).toBe('no check-in there')
    expect(shown(page.props('columns'))[0]).toEqual([null, 1, [1]])
  })

  it('marks a status as closing and takes the card state from the move', async () => {
    const { w, calls } = await open('/acme/-/boards/1?layout=board', { role: 'owner' })
    const page = w.findComponent(PynBoard)
    page.vm.$emit('setStatusCloses', { id: 6, closesAs: 'completed' })
    await flushPromises()
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ closes_as: 'completed' })
    expect(page.props('board').statuses[1]).toMatchObject({ closesAs: 'completed' })
    page.vm.$emit('move', { owner: 'acme', name: 'game', number: 1, from: null, status: 6 })
    await flushPromises()
    expect(page.props('columns')[2]?.items[0]?.issue.state).toBe('closed')
  })

  it('edits and deletes a board', async () => {
    const { w, calls } = await open('/acme/-/boards/1?layout=board', { role: 'owner' })
    const page = w.findComponent(PynBoard)
    page.vm.$emit('editBoard', { title: 'Release' })
    await flushPromises()
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ title: 'Release' })
    expect(page.props('board').title).toBe('Release')
    page.vm.$emit('deleteBoard')
    await flushPromises()
    expect(w.findComponent(PynBoardList).exists()).toBe(true)
  })

  it('puts a refused one-field edit on that field', async () => {
    const { w } = await open('/acme/-/boards/1?layout=board', { role: 'owner', refused: true })
    const page = w.findComponent(PynBoard)
    page.vm.$emit('editBoard', { title: 'x' })
    await flushPromises()
    expect([page.props('titleError'), page.props('editError')]).toEqual([
      'title too long',
      undefined,
    ])
  })

  it('offers the automations to owners only and saves one switch', async () => {
    const member = (await open('/acme/-/boards/1?layout=board')).w.findComponent(PynBoard)
    expect(member.props('canManageSettings')).toBe(false)
    const { w, calls } = await open('/acme/-/boards/1?layout=board', { role: 'owner' })
    const page = w.findComponent(PynBoard)
    page.vm.$emit('update:configuring', true)
    await flushPromises()
    page.vm.$emit('updateSettings', { moveChangesState: false })
    await flushPromises()
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ move_changes_state: false })
    expect(page.props('settings')).toEqual({ moveChangesState: false, reopenRestoresStatus: true })
  })

  it('shows no sprints on a server without them', async () => {
    const { w, calls } = await open('/acme/-/boards/1?layout=board&sprint=current')
    const page = w.findComponent(PynBoard)
    expect(page.props('sprints')).toBeUndefined()
    expect(calls.some((c) => c.url.includes('sprint='))).toBe(false)
    expect(shown(page.props('columns'))[1]).toEqual([5, 1, [2]])
  })

  it('reads the sprint the address names and keeps the choice there', async () => {
    const { w, calls } = await open('/acme/-/boards/1?layout=board&sprint=backlog', {
      sprinting: true,
    })
    const page = w.findComponent(PynBoard)
    expect(page.props('sprint')).toBe('backlog')
    expect(shown(page.props('columns'))).toEqual([
      [null, 1, [1]],
      [5, 0, []],
      [6, 0, []],
    ])
    page.vm.$emit('update:sprint', 1)
    await flushPromises()
    expect(w.vm.$route.query.sprint).toBe('1')
    expect(shown(page.props('columns'))).toEqual([
      [null, 0, []],
      [5, 1, [2]],
      [6, 0, []],
    ])
    expect(calls.filter((c) => c.url.includes('/items?')).at(-1)?.url).toContain('sprint=1')
  })

  it('moves issues between sprints and adds a new one to a sprint', async () => {
    const { w, calls } = await open('/acme/-/boards/1?layout=board&sprint=1', { sprinting: true })
    const page = w.findComponent(PynBoard)
    page.vm.$emit('removeFromSprint', { owner: 'acme', name: 'game', number: 2, sprint: 1 })
    await flushPromises()
    expect(shown(page.props('columns'))[1]).toEqual([5, 0, []])
    page.vm.$emit('add', { owner: 'acme', name: 'game', number: 3, status: 5, sprint: 1 })
    await flushPromises()
    expect(calls.filter((c) => c.method === 'PUT').map((c) => c.url)).toEqual([
      `${BOARDS}/1/items/game/3`,
      `${BOARDS}/1/sprints/1/items/game/3`,
    ])
    expect(shown(page.props('columns'))[1]?.[2]).toEqual([3])
    expect(page.props('busy')).toBe(false)
  })

  it('keeps a carried-over card in the completed sprint that held it', async () => {
    const { w } = await open('/acme/-/boards/1?layout=board&sprint=1', {
      sprinting: true,
      carried: true,
    })
    const page = w.findComponent(PynBoard)
    const card = { owner: 'acme', name: 'game', number: 2, sprint: 2 }
    for (const change of ['removeFromSprint', 'addToSprint']) {
      page.vm.$emit(change, card)
      await flushPromises()
      expect(shown(page.props('columns'))[1]?.[2]).toEqual([2])
    }
  })

  it('leaves a card out of a view chosen while its move was pending', async () => {
    const { w } = await open('/acme/-/boards/1?layout=board&sprint=1', { sprinting: true })
    const page = w.findComponent(PynBoard)
    const served = globalThis.fetch
    let release = () => {}
    const gate = new Promise<void>((done) => (release = done))
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') await gate
      return served(url, init)
    })
    page.vm.$emit('move', { owner: 'acme', name: 'game', number: 2, from: 5, status: 6 })
    page.vm.$emit('update:sprint', 'backlog')
    await flushPromises()
    release()
    await flushPromises()
    expect(shown(page.props('columns'))).toEqual([
      [null, 1, [1]],
      [5, 0, []],
      [6, 0, []],
    ])
  })

  it('completes into a new sprint with one request', async () => {
    const { w, calls } = await open('/acme/-/boards/1?layout=board&sprint=1', { sprinting: true })
    const page = w.findComponent(PynBoard)
    expect(page.props('completeIntoNew')).toBe(true)
    const draft = { title: 'Sprint 9', startsOn: '2026-11-01', endsOn: '2026-11-14' }
    page.vm.$emit('completeSprint', { number: 1, moveTo: { new: draft } })
    await flushPromises()
    const posted = calls.filter((c) => c.method === 'POST').map((c) => c.url)
    expect(posted).toEqual([
      `${BOARDS}/1/sprints/1/complete?move_to=new&title=Sprint%209&starts_on=2026-11-01&ends_on=2026-11-14`,
    ])
  })

  it('creates, completes and deletes sprints', async () => {
    const { w, calls } = await open('/acme/-/boards/1?layout=board&sprint=current', {
      role: 'owner',
      sprinting: true,
    })
    const page = w.findComponent(PynBoard)
    page.vm.$emit('createSprint', { title: 'Next', startsOn: '2026-11-01', endsOn: '2026-11-14' })
    await flushPromises()
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      title: 'Next',
      starts_on: '2026-11-01',
      ends_on: '2026-11-14',
    })
    page.vm.$emit('completeSprint', { number: 1, moveTo: 'backlog' })
    await flushPromises()
    expect(calls.some((c) => c.url === `${BOARDS}/1/sprints/1/complete?move_to=backlog`)).toBe(true)
    page.vm.$emit('deleteSprint', { number: 1, moveTo: null })
    page.vm.$emit('deleteSprint', { number: 2, moveTo: 3 })
    await flushPromises()
    expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.url)).toEqual([
      `${BOARDS}/1/sprints/1`,
    ])
    page.vm.$emit('deleteSprint', { number: 2, moveTo: 3 })
    await flushPromises()
    expect(calls.filter((c) => c.method === 'DELETE').at(-1)?.url).toBe(
      `${BOARDS}/1/sprints/2?move_to=3`,
    )
    expect(page.props('sprints')?.map((s) => s.number)).toEqual([3])
  })
})
