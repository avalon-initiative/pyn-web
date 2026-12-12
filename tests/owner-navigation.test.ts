import { PynOrgHeader, PynViewError } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { routeLocationKey } from 'vue-router'
import { sessionKey } from '../src/state/context.state'
import OrgView from '../src/views/OrgView.vue'
import RepoView from '../src/views/RepoView.vue'
import { json, refuse, stubFetch } from './helpers/http'

afterEach(() => vi.unstubAllGlobals())

function slowOrg(outcome: () => Response) {
  let release!: () => void
  const gate = new Promise<void>((r) => (release = r))
  stubFetch(async (url: string) => {
    const path = url.split('?')[0]
    if (path === '/v1/orgs/studio') {
      await gate
      return outcome()
    }
    if (path.endsWith('/profile')) return json({ name: 'studio' })
    return refuse(404, 'org_not_found')
  })
  return release
}

function mountAt(name: string) {
  const route = reactive({ name: 'owner', path: `/${name}`, params: { owner: name } })
  const w = mount(OrgView, {
    global: {
      provide: {
        [routeLocationKey as symbol]: route,
        [sessionKey as symbol]: { user: ref('ada'), admin: ref(false) },
      },
      stubs: { RouterView: true, NotFoundView: true },
    },
  })
  const go = (to: string) => {
    route.path = `/${to}`
    route.params.owner = to
  }
  return { w, go }
}

describe('moving between owners', () => {
  it("does not show an earlier organization on the viewer's own page", async () => {
    const release = slowOrg(() =>
      json({ id: 'o', name: 'studio', created_at: '2026-01-02T03:04:05Z', role: 'member' }),
    )
    const { w, go } = mountAt('studio')
    await flushPromises()
    go('ada')
    await flushPromises()
    release()
    await flushPromises()
    expect(w.findComponent(PynOrgHeader).exists()).toBe(false)
  })

  it("does not show an earlier owner's error on the viewer's own page", async () => {
    const release = slowOrg(() => refuse(500, 'internal'))
    const { w, go } = mountAt('studio')
    await flushPromises()
    go('ada')
    await flushPromises()
    release()
    await flushPromises()
    expect(w.findComponent(PynViewError).exists()).toBe(false)
  })
})

describe('repository freeze when the owner lookup fails', () => {
  it('still reads the freeze, as membership is unknown', async () => {
    const paths: string[] = []
    stubFetch(async (url: string) => {
      const path = url.split('?')[0]
      paths.push(path)
      if (path === '/v1/repos/acme/game')
        return json({
          id: 'r',
          owner: 'acme',
          name: 'game',
          visibility: 'public',
          lease_hours: 8,
          created_at: '2026-10-01T09:00:00Z',
        })
      if (path === '/v1/repos/acme/game/me') return json({ permissions: ['read'] })
      if (path === '/v1/orgs/acme') return refuse(500, 'internal')
      if (path.startsWith('/v1/owners/')) return json({ frozen: true, owner: 'acme', kind: 'org' })
      if (path.endsWith('/branches')) return json([])
      if (path.includes('/locks')) return json({ locks: [], next_after: null, live: 0 })
      return json({})
    })
    const router = makeRouter(createMemoryHistory())
    await router.push('/acme/game/locks')
    await router.isReady()
    mount(RepoView, {
      global: {
        plugins: [router],
        provide: {
          [sessionKey as symbol]: { user: ref('bob'), admin: ref(false), expire: vi.fn() },
        },
      },
    })
    await flushPromises()
    expect(paths).toContain('/v1/owners/acme/freeze')
  })
})
