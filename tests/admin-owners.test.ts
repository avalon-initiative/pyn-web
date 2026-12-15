import { PynAdminLayout, PynAdminOwners } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { sessionKey } from '../src/state/context.state'
import AdminOwnersView from '../src/views/AdminOwnersView.vue'
import AdminView from '../src/views/AdminView.vue'
import { json, refuse, stubFetch } from './helpers/http'

const limits = () => ({
  owner_id: 'o1',
  kind: 'user',
  effective: { stored_bytes: 1000, repositories: 5 },
  own: { stored_bytes: null, repositories: null },
})
const freeze = (frozen: boolean) => ({
  owner: 'alice',
  owner_id: 'o1',
  kind: 'user',
  frozen,
  frozen_at: frozen ? '2026-12-01T00:00:00Z' : null,
  reason: frozen ? 'abuse' : null,
})

const calls: { key: string; body?: unknown }[] = []
let frozen = false
function stub() {
  stubFetch((url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${url}`
    calls.push({ key, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    if (key === 'GET /v1/admin/limits')
      return Promise.resolve(json({ defaults: { stored_bytes: 1000 }, owners: [] }))
    if (key === 'GET /v1/owners/alice/limits') return Promise.resolve(json(limits()))
    if (key === 'GET /v1/owners/alice/freeze') return Promise.resolve(json(freeze(frozen)))
    if (key === 'GET /v1/owners/nobody/limits') return Promise.resolve(refuse(404, 'not_found'))
    if (key === 'GET /v1/owners/nobody/freeze') return Promise.resolve(refuse(404, 'not_found'))
    if (key === 'PATCH /v1/admin/owners/alice/limits') return Promise.resolve(json(limits()))
    if (key === 'PUT /v1/admin/owners/alice/freeze') {
      frozen = true
      return Promise.resolve(json(freeze(true)))
    }
    if (key === 'DELETE /v1/admin/owners/alice/freeze') {
      frozen = false
      return Promise.resolve(json(freeze(false)))
    }
    return Promise.resolve(json({}, 404))
  })
}

const session = (admin: boolean) => ({
  [sessionKey as symbol]: { user: ref('root'), admin: ref(admin), expire: vi.fn() },
})

const mountView = async () => {
  const w = mount(AdminOwnersView, { global: { provide: session(true) } })
  await flushPromises()
  return { w, page: w.findComponent(PynAdminOwners) }
}

afterEach(() => {
  vi.unstubAllGlobals()
  calls.length = 0
  frozen = false
})

describe('admin owners', () => {
  it('is a page of the admin area for administrators only', async () => {
    stub()
    const router = makeRouter(createMemoryHistory())
    await router.push('/_/admin/owners')
    await router.isReady()
    const w = mount(AdminView, {
      global: { plugins: [router], provide: session(true), stubs: { RouterView: false } },
    })
    await flushPromises()
    const layout = w.findComponent(PynAdminLayout)
    expect(layout.props('current')).toBe('owners')
    expect(layout.props('items')).toContainEqual(
      expect.objectContaining({ id: 'owners', href: '/_/admin/owners' }),
    )
    expect(w.findComponent(PynAdminOwners).exists()).toBe(true)

    const other = mount(AdminView, {
      global: { plugins: [router], provide: session(false), stubs: { RouterView: false } },
    })
    expect(other.findComponent(PynAdminOwners).exists()).toBe(false)
  })

  it('loads the defaults and looks an owner up', async () => {
    stub()
    const { page } = await mountView()
    expect(page.props('defaults')).toEqual({ stored_bytes: 1000 })
    page.vm.$emit('search', 'alice')
    await flushPromises()
    expect(page.props('owner')).toMatchObject({ owner: 'alice', freeze: { frozen: false } })
  })

  it('reports an owner that does not exist', async () => {
    stub()
    const { page } = await mountView()
    page.vm.$emit('search', 'nobody')
    await flushPromises()
    expect(page.props('notFound')).toBe('nobody')
    expect(page.props('owner')).toBeNull()
  })

  it('sends changed limits and reads the owner again', async () => {
    stub()
    const { page } = await mountView()
    page.vm.$emit('setLimits', 'alice', { stored_bytes: 5, repositories: null })
    await flushPromises()
    const keys = calls.map((c) => c.key)
    expect(calls.find((c) => c.key === 'PATCH /v1/admin/owners/alice/limits')?.body).toEqual({
      stored_bytes: 5,
      repositories: null,
    })
    expect(keys.indexOf('GET /v1/owners/alice/limits')).toBeGreaterThan(
      keys.indexOf('PATCH /v1/admin/owners/alice/limits'),
    )
  })

  it('freezes and unfreezes, then shows the new state', async () => {
    stub()
    const { page } = await mountView()
    page.vm.$emit('freeze', 'alice', 'abuse')
    await flushPromises()
    expect(calls.find((c) => c.key === 'PUT /v1/admin/owners/alice/freeze')?.body).toEqual({
      reason: 'abuse',
    })
    expect(page.props('owner')).toMatchObject({ freeze: { frozen: true } })
    page.vm.$emit('unfreeze', 'alice')
    await flushPromises()
    expect(calls.some((c) => c.key === 'DELETE /v1/admin/owners/alice/freeze')).toBe(true)
    expect(page.props('owner')).toMatchObject({ freeze: { frozen: false } })
  })
})
