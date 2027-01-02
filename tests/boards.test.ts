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
function stubServer({ role = 'member', teamRole = 'member', refused = false } = {}) {
  const calls: Call[] = []
  let items = [issue(1, null), issue(2, 5)]
  let statuses: { id: number; name: string; closes_as?: string | null }[] = board.statuses
  let settings = { move_changes_state: true, reopen_restores_status: true }
  const counts = () =>
    [null, ...statuses.map((s) => s.id)].map((status) => ({
      status,
      count: items.filter((i) => i.status === status).length,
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
      const held = items.filter((i) => wanted === null || String(i.status ?? 'none') === wanted)
      return json({ items: held, next_after: null, total: held.length, counts: counts() })
    }
    if (path.startsWith(`${BOARDS}/1/items/game/`)) {
      if (refused) return refuse(403, 'forbidden', 'no check-in there')
      const number = Number(path.split('/').at(-1))
      items = items.filter((i) => i.issue.number !== number)
      if (method === 'DELETE') return reply(204)
      const put = issue(number, body.status)
      if (statuses.find((s) => s.id === body.status)?.closes_as) put.issue.state = 'closed'
      items.push(put)
      return json(put)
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
    const { w, calls } = await open('/acme/-/boards/1')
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
    const { w } = await open('/acme/-/boards/1', { role: 'owner' })
    const page = w.findComponent(PynBoard)
    page.vm.$emit('deleteStatus', { id: 5, moveTo: 6 })
    await flushPromises()
    expect(shown(page.props('columns'))).toEqual([
      [null, 1, [1]],
      [6, 1, [2]],
    ])
  })

  it('shows what the server refused and leaves the card', async () => {
    const { w } = await open('/acme/-/boards/1', { refused: true })
    const page = w.findComponent(PynBoard)
    page.vm.$emit('move', { owner: 'acme', name: 'game', number: 1, from: null, status: 5 })
    await flushPromises()
    expect(page.props('moveError')).toBe('no check-in there')
    expect(shown(page.props('columns'))[0]).toEqual([null, 1, [1]])
  })

  it('marks a status as closing and takes the card state from the move', async () => {
    const { w, calls } = await open('/acme/-/boards/1', { role: 'owner' })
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
    const { w, calls } = await open('/acme/-/boards/1', { role: 'owner' })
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
    const { w } = await open('/acme/-/boards/1', { role: 'owner', refused: true })
    const page = w.findComponent(PynBoard)
    page.vm.$emit('editBoard', { title: 'x' })
    await flushPromises()
    expect([page.props('titleError'), page.props('editError')]).toEqual([
      'title too long',
      undefined,
    ])
  })

  it('offers the automations to owners only and saves one switch', async () => {
    const member = (await open('/acme/-/boards/1')).w.findComponent(PynBoard)
    expect(member.props('canManageSettings')).toBe(false)
    const { w, calls } = await open('/acme/-/boards/1', { role: 'owner' })
    const page = w.findComponent(PynBoard)
    page.vm.$emit('update:configuring', true)
    await flushPromises()
    page.vm.$emit('updateSettings', { moveChangesState: false })
    await flushPromises()
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ move_changes_state: false })
    expect(page.props('settings')).toEqual({ moveChangesState: false, reopenRestoresStatus: true })
  })
})
