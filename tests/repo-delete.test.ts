import { PynRepoDelete, PynViewNotice } from '@avalon-initiative/pyn-common-ui'
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { mountApp } from './helpers/app'
import { json, stubFetch } from './helpers/http'

const repo = {
  owner: 'dave',
  name: 'game',
  default_branch: 'main',
  visibility: 'private',
  lease_hours: 8,
  max_locks_per_user: 10,
  max_locks_set_by_policy: false,
  created_at: '2026-10-01T09:00:00Z',
}

function stub(remove: () => Response) {
  stubFetch((url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${url}`
    if (key === 'GET /v1/session') return Promise.resolve(json({ user: 'dave' }))
    if (key === 'DELETE /v1/repos/dave/game') return Promise.resolve(remove())
    if (key === 'GET /v1/repos/dave/game') return Promise.resolve(json(repo))
    if (key === 'GET /v1/repos/dave/game/me')
      return Promise.resolve(json({ permissions: ['read', 'edit_policy'] }))
    if (key === 'GET /v1/setup') return Promise.resolve(json({ initialised: true }))
    if (url.startsWith('/v1/repos?') || url === '/v1/repos')
      return Promise.resolve(json({ repos: [], next_after: null }))
    if (url.startsWith('/v1/me/locks'))
      return Promise.resolve(json({ locks: [], next_after: null }))
    if (url.startsWith('/v1/announcements'))
      return Promise.resolve(json({ announcements: [], next_before: null }))
    if (url.startsWith('/v1/me/activity'))
      return Promise.resolve(json({ entries: [], next_before: null }))
    return Promise.resolve(json([]))
  })
}

async function deleteFromSettings() {
  const { w, router } = await mountApp('/dave/game/settings')
  w.findComponent(PynRepoDelete).vm.$emit('remove')
  await flushPromises()
  const confirmation = () =>
    w.findAllComponents(PynViewNotice).find((n) => n.text().includes('Deleted'))
  return { w, router, confirmation }
}

describe('deleting a repository', () => {
  it('confirms on the dashboard until the next navigation', async () => {
    stub(() => new Response(null, { status: 204 }))
    const { w, router, confirmation } = await deleteFromSettings()
    expect(router.currentRoute.value.path).toBe('/')
    expect(confirmation()?.text()).toBe('Deleted dave/game')
    expect(confirmation()?.attributes('role')).toBe('status')

    await router.push('/_/repos')
    await flushPromises()
    expect(confirmation()).toBeUndefined()
    await router.push('/')
    await flushPromises()
    expect(confirmation()).toBeUndefined()
    w.unmount()
  })

  it('says nothing when the server refuses', async () => {
    stub(() => json({ code: 'forbidden', message: 'not allowed' }, 403))
    const { w, router, confirmation } = await deleteFromSettings()
    expect(router.currentRoute.value.path).toBe('/dave/game/settings')
    expect(confirmation()).toBeUndefined()
    w.unmount()
  })
})
