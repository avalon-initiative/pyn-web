import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { routeLocationKey } from 'vue-router'
import { sessionKey } from '../src/state/context.state'
import OrgView from '../src/views/OrgView.vue'
import { json, refuse, stubFetch } from './helpers/http'

const org = { id: 'o1', name: 'studio', created_at: '2026-01-02T03:04:05Z' }
const free = {
  owner: 'x',
  owner_id: 'i',
  kind: 'org',
  frozen: false,
  frozen_at: null,
  reason: null,
}

function visit(name: string, self: string, role: string | null, admin = false) {
  const paths: string[] = []
  stubFetch(async (url: string) => {
    const path = url.split('?')[0].replace(/^.*\/v1/, '/v1')
    paths.push(path)
    if (path === `/v1/orgs/${name}` && role !== undefined && name === 'studio')
      return json({ ...org, role })
    if (path.startsWith('/v1/owners/') && path.endsWith('/freeze')) return json(free)
    if (path.endsWith('/profile')) return json({ name })
    return refuse(404, 'org_not_found')
  })
  const wrapper = mount(OrgView, {
    global: {
      provide: {
        [routeLocationKey as symbol]: {
          name: 'owner',
          path: `/${name}`,
          params: { owner: name },
        },
        [sessionKey as symbol]: { user: ref(self), admin: ref(admin) },
      },
      stubs: { RouterView: true, NotFoundView: true },
    },
  })
  return { paths, wrapper }
}

afterEach(() => vi.unstubAllGlobals())

describe('owner pages and failed requests', () => {
  it("does not look the viewer's own name up as an organization, and reads its freeze", async () => {
    const { paths } = visit('ada', 'ada', null)
    await flushPromises()
    expect(paths).toEqual(['/v1/owners/ada/freeze'])
  })

  it("does not ask another user's page for the freeze", async () => {
    const { paths } = visit('bob', 'ada', null)
    await flushPromises()
    expect(paths).not.toContain('/v1/owners/bob/freeze')
  })

  it('asks a member for the freeze of the organization', async () => {
    const { paths } = visit('studio', 'ada', 'member')
    await flushPromises()
    expect(paths).toContain('/v1/owners/studio/freeze')
  })

  it('does not ask a non-member for the freeze of an organization', async () => {
    const { paths } = visit('studio', 'ada', null)
    await flushPromises()
    expect(paths).toContain('/v1/orgs/studio')
    expect(paths).not.toContain('/v1/owners/studio/freeze')
  })

  it('lets an administrator read any freeze', async () => {
    const { paths } = visit('studio', 'root', null, true)
    await flushPromises()
    expect(paths).toContain('/v1/owners/studio/freeze')
  })

  it('makes no request signed out', async () => {
    const { paths } = visit('studio', '', null)
    await flushPromises()
    expect(paths).toEqual([])
  })
})
