import { flushPromises } from '@vue/test-utils'
import {
  PynBoard,
  PynBoardRoadmap,
  PynBoardTable,
  PynFilterBar,
} from '@avalon-initiative/pyn-common-ui'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { hiddenStatuses, serverSort } from '../src/state/board-view.state'
import { mountApp } from './helpers/app'
import { json, refuse, stubFetch } from './helpers/http'

const BOARD = '/v1/orgs/acme/boards/1'
const statuses = [
  { id: 5, name: 'In Progress', closes_as: null },
  { id: 6, name: 'Done', closes_as: 'completed' },
]
const label = { id: 3, name: 'bug', color: 'ff0000', description: null }
const issue = (number: number) => ({
  number,
  title: `Issue ${number}`,
  type: 'issue',
  state: 'open',
  internal: false,
  author: { user: 'bob' },
  created_at: '2026-10-01T09:00:00Z',
  updated_at: '2026-10-01T09:00:00Z',
  assignees: [],
  labels: [] as (typeof label)[],
  milestone: null,
  comments: 0,
})
const item = (number: number, status: number | null) => ({
  owner: 'acme',
  name: 'game',
  status,
  sprint: null,
  can_edit: true,
  issue: issue(number),
})

type Call = { path: string; query: URLSearchParams; method: string; body: unknown }

function stubServer({ refused = false } = {}) {
  const calls: Call[] = []
  const items = [item(1, null), item(2, 5)]
  stubFetch((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    const [path, search = ''] = url.split('?') as [string, string?]
    calls.push({ path, query: new URLSearchParams(search), method, body })
    if (path === '/v1/session')
      return json({ user: 'bob', csrf_token: 't', expires_at: '2030-01-01T00:00:00Z' })
    if (path === '/v1/setup') return json({ initialised: true })
    if (path === '/v1/me') return json({ user: 'bob', admin: false })
    if (path === '/v1/server') return json({ version: '0', revision: 'x' })
    if (path === '/v1/orgs/acme')
      return json({ name: 'acme', role: 'member', created_at: '2026-10-01T09:00:00Z' })
    if (path === '/v1/orgs/acme/teams') return json([])
    if (path === BOARD)
      return json({
        number: 1,
        title: 'Delivery',
        description: '',
        scope: 'organization',
        team: null,
        statuses,
        can_manage: false,
        created_at: '2026-10-01T09:00:00Z',
        updated_at: '2026-10-01T09:00:00Z',
      })
    if (path === `${BOARD}/views`) return json({ views: [] })
    if (path === `${BOARD}/items`)
      return json({
        items,
        next_after: null,
        total: items.length,
        counts: [],
        groups: [
          { value: null, count: 4 },
          { value: 'in progress', count: 7 },
        ],
      })
    if (path === `${BOARD}/filter-values`) return json({ values: ['@me', '"In Progress"', 'bob'] })
    if (path === `${BOARD}/items/game/1`) {
      if (refused) return refuse(403, 'forbidden', 'no check-in there')
      items[0] = item(1, body.status)
      return json(items[0])
    }
    if (path === `${BOARD}/items/game/9`) return json(item(9, null))
    if (path === '/v1/repos/acme/game/issues/1/labels/3')
      return json({ ...issue(1), labels: [label], body: '' })
    if (path === '/v1/repos/acme/game/issues/9/boards') return json({ boards: [] })
    if (path === '/v1/repos/acme/game/issues/2/boards')
      return json({ boards: [{ number: 1, title: 'Delivery', status: null }] })
    return json({ code: 'not_found', message: 'x' }, 404)
  })
  return calls
}

async function open(search = '', options?: Parameters<typeof stubServer>[0]) {
  const calls = stubServer(options)
  const { w } = await mountApp(`/acme/-/boards/1${search}`)
  await flushPromises()
  return { w, calls }
}

const listed = (calls: Call[]) => calls.filter((c) => c.path === `${BOARD}/items`)

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('board page', () => {
  it('is a table by default, filtered and sorted by the server as the address says', async () => {
    const { w, calls } = await open('?q=is%3Aopen&sort=-title')
    const table = w.findComponent(PynBoardTable)
    expect(table.props('rows').map((r) => r.id)).toEqual(['game#1', 'game#2'])
    expect([listed(calls)[0]?.query.get('q'), listed(calls)[0]?.query.get('sort')]).toEqual([
      'is:open',
      '-title',
    ])
    expect(w.findComponent(PynFilterBar).props('count')).toBe(2)
  })

  it('keeps the typed filter in the address and reads with it once typing pauses', async () => {
    const { w, calls } = await open()
    vi.useFakeTimers()
    const bar = w.findComponent(PynFilterBar)
    bar.vm.$emit('update:modelValue', 'label:bug')
    await flushPromises()
    expect(w.vm.$route.query.q).toBe('label:bug')
    expect(listed(calls)).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1000)
    await flushPromises()
    expect(listed(calls).at(-1)?.query.get('q')).toBe('label:bug')
  })

  it('offers the rolling words before the values of the server', async () => {
    const { w } = await open()
    const bar = w.findComponent(PynFilterBar)
    bar.vm.$emit('requestValues', 'assignee')
    await flushPromises()
    expect(bar.props('values')?.assignee?.map((v) => v.value)).toEqual([
      '@me',
      'In Progress',
      'bob',
    ])
  })

  it('edits a status and a label in place', async () => {
    const { w, calls } = await open()
    const table = w.findComponent(PynBoardTable)
    table.vm.$emit('edit', { id: 'game#1', field: 'status', value: '6' })
    await flushPromises()
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ status: 6 })
    expect(table.props('rows')[0]?.values.status).toBe('6')
    table.vm.$emit('edit', { id: 'game#1', field: 'label', value: ['3'] })
    await flushPromises()
    expect(table.props('rows')[0]?.values.label).toEqual(['3'])
  })

  it('shows a refusal on the cell', async () => {
    const { w } = await open('', { refused: true })
    const table = w.findComponent(PynBoardTable)
    table.vm.$emit('edit', { id: 'game#1', field: 'status', value: '6' })
    await flushPromises()
    expect(table.props('rows')[0]?.errors?.status).toBe('no check-in there')
    expect(table.props('rows')[0]?.values.status).toBeNull()
  })

  it('adds an existing issue, leaving one already on the board alone', async () => {
    const { w, calls } = await open()
    const table = w.findComponent(PynBoardTable)
    table.vm.$emit('add', 'game#2')
    await flushPromises()
    expect(table.props('addError')).toBeTruthy()
    expect(calls.some((c) => c.method === 'PUT')).toBe(false)
    table.vm.$emit('add', 'game#9')
    await flushPromises()
    expect(calls.find((c) => c.method === 'PUT')?.path).toBe(`${BOARD}/items/game/9`)
  })

  it('drops the columns a status filter leaves out', async () => {
    const { w } = await open('?layout=board&q=-status%3ADone')
    expect(
      w
        .findComponent(PynBoard)
        .props('board')
        .statuses.map((s) => s.name),
    ).toEqual(['In Progress'])
  })

  it('shows a reorder at once and takes it back when it is refused', async () => {
    const calls = stubServer()
    const usual = globalThis.fetch
    let release!: (r: Response) => void
    const reply = new Promise<Response>((r) => (release = r))
    stubFetch((url: string, init?: RequestInit) => {
      const [path, search = ''] = url.split('?') as [string, string?]
      if (path === `${BOARD}/items/game/2/move`) return reply
      if (path === `${BOARD}/items` && new URLSearchParams(search).get('status') === 'none')
        return json({ items: [item(1, null), item(2, null)], next_after: null, counts: [] })
      return usual(url, init)
    })
    const { w } = await mountApp('/acme/-/boards/1?layout=board')
    await flushPromises()
    const shown = () =>
      w
        .findComponent(PynBoard)
        .props('columns')[0]!
        .items.map((c) => c.issue.number)
    expect(w.findComponent(PynBoard).props('reorderable')).toBe(true)
    const card = { owner: 'acme', name: 'game', number: 2 }
    w.findComponent(PynBoard).vm.$emit('reorder', { ...card, status: null, after: null })
    await flushPromises()
    expect(shown()).toEqual([2, 1])
    release(refuse(403, 'forbidden', 'no check-in there'))
    await flushPromises()
    expect(shown()).toEqual([1, 2])
    expect(w.findComponent(PynBoard).props('moveError')).toBe('no check-in there')
    expect(calls.some((c) => c.method === 'PUT')).toBe(false)
  })

  it('counts the groups across pages', async () => {
    const { w, calls } = await open('?group=status')
    expect(listed(calls)[0]?.query.get('group')).toBe('status')
    expect(w.findComponent(PynBoardTable).props('groupCounts')).toEqual({ '': 4, '5': 7 })
  })

  it('shows the roadmap and changes layout from the address', async () => {
    const { w } = await open('?layout=roadmap')
    expect(w.findComponent(PynBoardRoadmap).props('rows')).toHaveLength(2)
    await w.vm.$router.replace({ query: {} })
    await flushPromises()
    expect(w.findComponent(PynBoardTable).exists()).toBe(true)
  })
})

describe('board page loading', () => {
  type Reply = Response | Promise<Response>
  const page = (next: string | null, ...numbers: number[]) =>
    json({ items: numbers.map((n) => item(n, null)), next_after: next, total: 9, counts: [] })
  const held = () => {
    let release!: (r: Response) => void
    return { reply: new Promise<Response>((r) => (release = r)), release }
  }

  // The usual server, with some replies swapped.
  async function openWith(swap: (path: string, query: URLSearchParams) => Reply | undefined) {
    const calls = stubServer()
    const usual = globalThis.fetch
    stubFetch((url: string, init?: RequestInit) => {
      const [path, search = ''] = url.split('?') as [string, string?]
      return swap(path, new URLSearchParams(search)) ?? usual(url, init)
    })
    const { w } = await mountApp('/acme/-/boards/1')
    await flushPromises()
    return { w, calls, table: w.findComponent(PynBoardTable) }
  }

  it('reads no further page with an old cursor while the rows load', async () => {
    const next = held()
    const asked: URLSearchParams[] = []
    const { w, table } = await openWith((path, query) => {
      if (path !== `${BOARD}/items`) return
      asked.push(query)
      return query.get('sort') ? next.reply : page('c1', 1)
    })
    await w.vm.$router.replace({ query: { sort: '-title' } })
    await flushPromises()
    table.vm.$emit('loadMore')
    await flushPromises()
    expect(asked.map((q) => q.get('after'))).toEqual([null, null])
    expect(table.props('hasMore')).toBe(false)
    next.release(page('c2', 2))
    await flushPromises()
    expect(table.props('hasMore')).toBe(true)
  })

  it('keeps the rows when a further page fails, and reads it again on request', async () => {
    let failing = true
    const { w, table } = await openWith((path, query) => {
      if (path !== `${BOARD}/items`) return
      if (!query.get('after')) return page('c1', 1)
      return failing ? refuse(500, 'internal', 'page lost') : page(null, 2)
    })
    table.vm.$emit('loadMore')
    await flushPromises()
    expect(table.props('error')).toBeUndefined()
    expect(table.props('hasMore')).toBe(true)
    expect(w.text()).toContain('page lost')
    failing = false
    table.vm.$emit('loadMore')
    await flushPromises()
    expect(table.props('rows').map((r) => r.id)).toEqual(['game#1', 'game#2'])
    expect(w.text()).not.toContain('page lost')
  })

  it('keeps the latest assignee search when an earlier one answers last', async () => {
    const first = held()
    const found = (user: string) => json({ assignees: [{ user }], teams: [] })
    const { table } = await openWith((path, query) => {
      if (path !== '/v1/repos/acme/game/assignees') return
      return query.get('q') === 'a' ? first.reply : found('abe')
    })
    const cell = { id: 'game#1', field: 'assignee' }
    table.vm.$emit('searchOptions', { ...cell, query: 'a' })
    table.vm.$emit('searchOptions', { ...cell, query: 'ab' })
    await flushPromises()
    first.release(found('ann'))
    await flushPromises()
    expect(table.props('rows')[0]?.options?.assignee?.map((o) => o.value)).toEqual(['abe'])
  })

  it('rereads the sprints after a sprint is changed in the table', async () => {
    let reads = 0
    const { table } = await openWith((path) => {
      if (path === `${BOARD}/sprints`) {
        reads++
        return json({ sprints: [] })
      }
      if (path === `${BOARD}/sprints/2/items/game/1`) return json({ ...item(1, null), sprint: 2 })
    })
    table.vm.$emit('edit', { id: 'game#1', field: 'sprint', value: '2' })
    await flushPromises()
    expect(reads).toBe(2)
  })
})

describe('board view', () => {
  const named = (q: string) => [...hiddenStatuses(q, statuses)]

  it('hides only the statuses a filter rules out', () => {
    expect(named('status:done')).toEqual(['none', 5])
    expect(named('-status:"In Progress"')).toEqual([5])
    expect(named('no:status')).toEqual([5, 6])
    expect(named('has:status')).toEqual(['none'])
    expect(named('status:nowhere label:bug')).toEqual([])
  })

  it('sorts by the group when no sort is chosen', () => {
    expect(serverSort({ sort: null, group: 'sprint' })).toBe('sprint')
    expect(serverSort({ sort: { key: 'label', direction: 'asc' }, group: null })).toBeUndefined()
  })
})

describe('completed sprint', () => {
  const sprint = {
    number: 1,
    title: 'Sprint 1',
    starts_on: '2026-10-01',
    ends_on: '2026-10-14',
    state: 'completed',
    issues: { open: 2, closed: 0 },
  }
  // Status 5 was renamed since, status 9 removed.
  const held = [
    { ...item(1, 5), status_name: 'Doing' },
    { ...item(2, 9), status_name: 'Review' },
  ]

  async function openSprint(search: string, current = statuses) {
    const calls = stubServer()
    const base = globalThis.fetch
    stubFetch((url: string, init?: RequestInit) => {
      const [path, query = ''] = url.split('?') as [string, string?]
      if (path === `${BOARD}/sprints`) return json({ sprints: [sprint] })
      if (path === `${BOARD}/statuses`)
        return json({ ...board, statuses: [...current, { id: 9, name: 'QA', closes_as: null }] })
      if (path === BOARD) return json({ ...board, statuses: current })
      if (path !== `${BOARD}/items`) return base(url, init)
      const status = new URLSearchParams(query).get('status')
      const found = held.filter((i) => status === null || String(i.status) === status)
      return json({
        items: found,
        next_after: null,
        total: found.length,
        counts: [
          { status: null, count: 0 },
          { status: 5, count: 1 },
          { status: 6, count: 0 },
          { status: 9, count: 1 },
        ],
        groups: [
          { value: 'doing', count: 3 },
          { value: 'review', count: 4 },
        ],
      })
    })
    const { w } = await mountApp(`/acme/-/boards/1${search}`)
    await flushPromises()
    return { w, calls }
  }

  const board = {
    number: 1,
    title: 'Delivery',
    description: '',
    scope: 'organization',
    team: null,
    can_manage: false,
    created_at: '2026-10-01T09:00:00Z',
    updated_at: '2026-10-01T09:00:00Z',
  }

  it('keeps the count of a status removed and then recreated', async () => {
    const { w } = await openSprint('?sprint=1&group=status', [
      ...statuses,
      { id: 10, name: 'Review', closes_as: null },
    ])
    expect(w.findComponent(PynBoardTable).props('groupCounts')).toEqual({ '5': 3, '9': 4 })
  })

  it('refuses to add an issue', async () => {
    const { w, calls } = await openSprint('?sprint=1&layout=board')
    const shown = w.findComponent(PynBoard)
    shown.vm.$emit('add', { owner: 'acme', name: 'game', number: 9, status: 5 })
    await flushPromises()
    expect(shown.props('addError')).toContain('completed sprint')
    expect(calls.filter((c) => c.method !== 'GET')).toEqual([])
  })

  it('has one column for an unread status once the board brings it', async () => {
    const { w } = await openSprint('?sprint=1&layout=board')
    const shown = w.findComponent(PynBoard)
    shown.vm.$emit('addStatus', 'QA')
    await flushPromises()
    expect(shown.props('columns').map((c) => c.status)).toEqual([null, 5, 6, 9])
  })

  it('adds no column for an unknown status in a live view', async () => {
    stubServer()
    const base = globalThis.fetch
    stubFetch(async (url: string, init?: RequestInit) => {
      const res = await base(url, init)
      if (!url.startsWith(`${BOARD}/items`)) return res
      return json({ ...(await res.json()), counts: [{ status: 9, count: 1 }] })
    })
    const { w } = await mountApp('/acme/-/boards/1?layout=board')
    await flushPromises()
    const shown = w.findComponent(PynBoard)
    expect(shown.props('columns').map((c) => c.status)).toEqual([null, 5, 6])
    expect(shown.props('board').statuses.map((s) => s.id)).toEqual([5, 6])
  })

  it('shows rows under the recorded status names and does not edit them', async () => {
    const { w } = await openSprint('?sprint=1&group=status')
    const table = w.findComponent(PynBoardTable)
    const field = table.props('fields').find((f) => f.key === 'status')
    expect(field?.options?.map((o) => o.label)).toEqual(['Doing', 'Done', 'Review'])
    expect(table.props('rows').map((r) => [r.values.status, r.canEdit])).toEqual([
      ['5', false],
      ['9', false],
    ])
    expect(table.props('groupCounts')).toEqual({ '5': 3, '9': 4 })
  })

  it('gives a removed status its own column and refuses to change a status', async () => {
    const { w, calls } = await openSprint('?sprint=1&layout=board')
    const board = w.findComponent(PynBoard)
    expect(board.props('board').statuses.map((s) => s.name)).toEqual(['Doing', 'Done', 'Review'])
    const removed = board.props('columns').find((c) => c.status === 9)
    expect(removed?.items.map((c) => c.issue.number)).toEqual([2])
    board.vm.$emit('move', { owner: 'acme', name: 'game', number: 1, from: 5, status: 6 })
    await flushPromises()
    expect(board.props('moveError')).toContain('completed sprint')
    expect(calls.filter((c) => c.method !== 'GET')).toEqual([])
  })
})
