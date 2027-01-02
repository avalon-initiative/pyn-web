import { flushPromises } from '@vue/test-utils'
import {
  PynBoardTable,
  PynBoardViewMenu,
  PynBoardViewTabs,
  PynFilterBar,
} from '@avalon-initiative/pyn-common-ui'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountApp } from './helpers/app'
import { json, refuse, stubFetch } from './helpers/http'

const BOARD = '/v1/orgs/acme/boards/1'

const saved = (id: number, over: Record<string, unknown> = {}) => ({
  id,
  name: `View ${id}`,
  layout: 'table',
  filter: '',
  sort: null,
  group: null,
  slice: null,
  hidden_fields: [],
  column_order: [],
  version: 1,
  created_at: '2026-10-01T09:00:00Z',
  updated_at: '2026-10-01T09:00:00Z',
  ...over,
})

type Call = { path: string; method: string; query: URLSearchParams; body: unknown }

function stubServer({ views = [] as ReturnType<typeof saved>[], manager = true, stale = false }) {
  const calls: Call[] = []
  let held = views
  stubFetch((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    const [path, search = ''] = url.split('?') as [string, string?]
    calls.push({ path, method, query: new URLSearchParams(search), body })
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
        statuses: [],
        can_manage: manager,
        created_at: '2026-10-01T09:00:00Z',
        updated_at: '2026-10-01T09:00:00Z',
      })
    if (path === `${BOARD}/items`)
      return json({ items: [], next_after: null, total: 0, counts: [] })
    if (path === `${BOARD}/views` && method === 'GET') return json({ views: held })
    if (path === `${BOARD}/views`) {
      const from = held.find((v) => v.id === body.from)
      const made = saved(held.length + 1, { ...from, ...body, id: held.length + 1, version: 1 })
      held = [...held, made]
      return json(made)
    }
    const one = /\/views\/(\d+)$/.exec(path)
    if (one && method === 'PATCH') {
      const id = Number(one[1])
      if (stale) {
        stale = false
        held = held.map((v) => (v.id === id ? { ...v, name: 'Theirs', version: 2 } : v))
        return refuse(409, 'board_view_stale', 'stale')
      }
      held = held.map((v) => (v.id === id ? { ...v, ...body, version: v.version + 1 } : v))
      return json(held.find((v) => v.id === id))
    }
    return json({ code: 'not_found', message: 'x' }, 404)
  })
  return calls
}

async function open(options: Parameters<typeof stubServer>[0], search = '') {
  const calls = stubServer(options)
  const { w } = await mountApp(`/acme/-/boards/1${search}`)
  await flushPromises()
  await flushPromises()
  const tabs = w.findComponent(PynBoardViewTabs)
  const menu = w.findComponent(PynBoardViewMenu)
  const bar = w.findComponent(PynFilterBar)
  return { w, calls, tabs, menu, bar }
}

const writes = (calls: Call[]) =>
  calls.filter((c) => c.method !== 'GET' && c.path.startsWith(`${BOARD}/views`))

const settle = async () => {
  await flushPromises()
  await flushPromises()
}

afterEach(() => vi.unstubAllGlobals())

describe('saved board views', () => {
  it('shows a default Table view that saving creates', async () => {
    const { w, calls, tabs, menu } = await open({})
    expect(tabs.props('views')).toEqual([{ id: 'default', name: 'Table', layout: 'table' }])
    menu.vm.$emit('update:view', { ...menu.props('view'), group: 'sprint' })
    await settle()
    expect(menu.props('dirty')).toBe(true)
    menu.vm.$emit('save')
    await settle()
    expect(writes(calls).map((c) => c.body)).toEqual([
      { name: 'Table' },
      { version: 1, group: 'sprint' },
    ])
    expect(w.vm.$route.query).toEqual({ view: '1' })
    expect(menu.props('dirty')).toBe(false)
  })

  it('reads the saved view, keeps changes in the address and discards them', async () => {
    const views = [saved(1), saved(2, { filter: 'label:@hidden', sort: '-title' })]
    const { w, calls, menu, bar } = await open({ views, manager: false }, '?view=2')
    const first = calls.find((c) => c.path === `${BOARD}/items`)!
    expect([first.query.get('q'), first.query.get('sort')]).toEqual(['label:@hidden', '-title'])
    expect(bar.props('modelValue')).toBe('label:@hidden')
    expect(menu.props('canManage')).toBe(false)
    bar.vm.$emit('update:modelValue', '')
    await settle()
    expect(w.vm.$route.query).toEqual({ view: '2', q: '' })
    expect(menu.props('dirty')).toBe(true)
    menu.vm.$emit('discard')
    await settle()
    expect(w.vm.$route.query).toEqual({ view: '2' })
    expect(bar.props('modelValue')).toBe('label:@hidden')
  })

  it('leaves an unchanged filter out of a save', async () => {
    const views = [saved(1, { filter: 'label:@hidden', group: 'sprint' })]
    const { calls, menu } = await open({ views })
    menu.vm.$emit('update:view', { ...menu.props('view'), group: null })
    await settle()
    menu.vm.$emit('save')
    await settle()
    expect(writes(calls)[0]?.body).toEqual({ version: 1, group: null })
  })

  it('reloads a stale view, says so and keeps the local changes', async () => {
    const { w, tabs, menu } = await open({ views: [saved(1)], stale: true }, '?q=is%3Aopen')
    menu.vm.$emit('save')
    await settle()
    expect(tabs.props('views')[0]?.name).toBe('Theirs')
    expect(w.vm.$route.query.q).toBe('is:open')
    expect(menu.props('dirty')).toBe(true)
    expect(w.text()).toContain('This view changed since you opened it')
  })

  it('duplicates a view with its unsaved changes', async () => {
    const { w, calls, tabs } = await open({ views: [saved(1)] }, '?layout=roadmap')
    tabs.vm.$emit('duplicate', '1')
    await settle()
    expect(writes(calls).map((c) => c.body)).toEqual([
      { name: 'View 1 copy', from: 1 },
      { version: 1, layout: 'roadmap' },
    ])
    expect(w.vm.$route.query).toEqual({ view: '2' })
    expect(w.findComponent(PynBoardTable).exists()).toBe(false)
  })
})
