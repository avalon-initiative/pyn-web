import {
  PynRepoCollaborators,
  PynLocksPage,
  PynOrgDelete,
  PynOrgMembers,
  PynOrgRepoPolicy,
  PynOwnerFrozenNotice,
  PynRepoDelete,
  PynRepoForm,
} from '@avalon-initiative/pyn-common-ui'
import type { OwnerFreeze } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routerKey } from 'vue-router'
import { computed, defineComponent, h, nextTick, ref } from 'vue'
import { ApiError } from '../src/api/client'
import { describeError } from '../src/state/error.state'
import { getOwnerFreeze } from '../src/api/orgs'
import { orgKey, repoKey, sessionKey } from '../src/state/context.state'
import { canWrite, mayReadFreeze, useOwnerFreeze } from '../src/state/freeze.state'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import RepoLocksView from '../src/views/RepoLocksView.vue'
import OrgMembersView from '../src/views/OrgMembersView.vue'
import OrgPolicyView from '../src/views/OrgPolicyView.vue'
import OrgSettingsView from '../src/views/OrgSettingsView.vue'
import RepoMembersView from '../src/views/RepoMembersView.vue'
import RepoGeneralView from '../src/views/RepoGeneralView.vue'
import { orgs, repoPolicy } from './fixtures/org-data'
import { jsonLater as json, stubFetch } from './helpers/http'

const freeze = (frozen: boolean, owner = 'acme'): OwnerFreeze => ({
  owner,
  owner_id: 'id',
  kind: 'user',
  frozen,
  frozen_at: frozen ? '2026-01-02T03:04:05Z' : null,
  reason: frozen ? 'abuse' : null,
})

function harness(owner: ReturnType<typeof ref<string>>, read: (o: string) => Promise<OwnerFreeze>) {
  let state!: ReturnType<typeof useOwnerFreeze>
  mount(
    defineComponent({
      setup() {
        state = useOwnerFreeze(owner as never, read)
        return () => h('div')
      },
    }),
  )
  return state
}

describe('useOwnerFreeze', () => {
  it('loads the freeze and exposes frozen', async () => {
    const s = harness(ref('acme'), async (o) => freeze(true, o))
    await flushPromises()
    expect(s.frozen.value).toBe(true)
    expect(s.freeze.value?.reason).toBe('abuse')
  })

  it('reloads when the owner changes', async () => {
    const owner = ref('acme')
    const read = vi.fn(async (o: string) => freeze(o === 'acme', o))
    const s = harness(owner, read)
    await flushPromises()
    expect(s.frozen.value).toBe(true)
    owner.value = 'bob'
    await flushPromises()
    expect(read).toHaveBeenLastCalledWith('bob')
    expect(s.frozen.value).toBe(false)
  })

  it.each([403, 404])('treats a %i read as not frozen', async (status) => {
    const s = harness(ref('acme'), async () => {
      throw new ApiError(status, 'not_namespace_owner', 'm')
    })
    await flushPromises()
    expect(s.freeze.value).toBeNull()
    expect(s.frozen.value).toBe(false)
  })

  it('ignores a stale answer after the owner changed', async () => {
    const owner = ref('acme')
    let release!: (f: OwnerFreeze) => void
    const read = vi.fn((o: string) =>
      o === 'acme'
        ? new Promise<OwnerFreeze>((r) => (release = r))
        : Promise.resolve(freeze(false, o)),
    )
    const s = harness(owner, read)
    owner.value = 'bob'
    await flushPromises()
    release(freeze(true, 'acme'))
    await flushPromises()
    expect(s.frozen.value).toBe(false)
  })
})

describe('freeze api', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('reads the owner path and keeps the wire kind', async () => {
    const fn = vi.fn(
      async () => new Response(JSON.stringify({ ...freeze(true, 'studio'), kind: 'org' })),
    )
    vi.stubGlobal('fetch', fn)
    const f = await getOwnerFreeze('studio')
    expect((fn.mock.calls[0] as unknown[])[0]).toBe('/v1/owners/studio/freeze')
    expect(f.kind).toBe('org')
    expect(f.frozen).toBe(true)
  })
})

describe('owner_frozen message', () => {
  it('words the refusal clearly', () => {
    const msg = describeError(new ApiError(403, 'owner_frozen', 'server wording'))
    expect(msg).toContain('frozen')
    expect(msg).not.toContain('server wording')
  })
})

describe('gating', () => {
  it('drops writes while frozen and keeps read', () => {
    expect(canWrite(true, false)).toBe(true)
    expect(canWrite(true, true)).toBe(false)
    expect(canWrite(false, false)).toBe(false)
  })

  const session = { user: ref('acme'), admin: ref(false), expire: vi.fn() }

  it('turns force unlock off while frozen', async () => {
    stubFetch(async () => new Response('[]'))
    const mountLocks = (frozen: boolean) =>
      mount(RepoLocksView, {
        global: {
          plugins: [makeRouter(createMemoryHistory())],
          provide: {
            [sessionKey as symbol]: session,
            [repoKey as symbol]: {
              target: computed(() => ({ owner: 'acme', name: 'game' })),
              repo: ref(null),
              permissions: ref(['read', 'force_unlock']),
              org: ref(null),
              frozen: ref(frozen),
              locks: ref(null),
              branches: ref([]),
              reload: vi.fn(),
            },
          },
        },
      })
    expect(mountLocks(false).findComponent(PynLocksPage).props('canForce')).toBe(true)
    expect(mountLocks(true).findComponent(PynLocksPage).props('canForce')).toBe(false)
    vi.unstubAllGlobals()
  })

  it('turns org member management off while frozen', async () => {
    stubFetch(async () => new Response('[]'))
    const mountMembers = async (frozen: boolean) => {
      const w = mount(OrgMembersView, {
        global: {
          provide: {
            [sessionKey as symbol]: session,
            [orgKey as symbol]: {
              name: computed(() => 'studio'),
              org: ref({ ...orgs[0], role: 'owner' }),
              frozen: ref(frozen),
              locks: ref(null),
              branches: ref([]),
              reload: async () => {},
            },
          },
        },
      })
      await flushPromises()
      return w.findComponent(PynOrgMembers).props('owner')
    }
    expect(await mountMembers(false)).toBe(true)
    expect(await mountMembers(true)).toBe(false)
    vi.unstubAllGlobals()
  })

  describe('read-only components', () => {
    const route = (url: string) => {
      if (url.endsWith('/members'))
        return json({
          members: [{ user: 'bob', role: 'reader', source: 'direct' }],
          next_after: null,
        })
      if (url.endsWith('/roles')) return json([{ role: 'reader', permissions: [] }])
      if (url.endsWith('/repo-policy')) return json(repoPolicy)
      return json([])
    }
    const serveRoutes = () => stubFetch((url: string) => route(url))
    const repoCtx = (frozen: boolean, org: unknown = null) => ({
      target: computed(() => ({ owner: 'studio', name: 'game' })),
      repo: ref({
        owner: 'studio',
        name: 'game',
        default_branch: 'main',
        visibility: 'private',
        lease_hours: 8,
        max_locks_per_user: 10,
        max_locks_set_by_policy: false,
        created_at: '2026-10-01T09:00:00Z',
      }),
      permissions: ref(['read', 'manage_users', 'edit_policy']),
      org: ref(org),
      frozen: ref(frozen),
      branches: computed(() => []),
      reload: vi.fn(),
    })
    const orgCtx = (frozen: boolean) => ({
      name: computed(() => 'studio'),
      org: ref({ ...orgs[0], role: 'owner' }),
      frozen: ref(frozen),
      reload: async () => {},
    })
    const provide = (key: symbol, ctx: unknown) => ({
      [sessionKey as symbol]: { user: ref('studio'), admin: ref(false), expire: vi.fn() },
      [key]: ctx,
    })
    afterEach(() => vi.unstubAllGlobals())

    it.each([true, false])('RepoMembersView sets readonly to %s', async (frozen) => {
      serveRoutes()
      const w = mount(RepoMembersView, {
        global: { provide: provide(repoKey as symbol, repoCtx(frozen, orgs[0])), stubs: {} },
      })
      await flushPromises()
      const page = w.findComponent(PynRepoCollaborators)
      expect(page.exists()).toBe(true)
      expect(page.props('canManage')).toBe(!frozen)
      expect(page.props('canManageVisibility')).toBe(!frozen)
    })

    it.each([true, false])('RepoGeneralView sets readonly to %s', async (frozen) => {
      serveRoutes()
      const w = mount(RepoGeneralView, {
        global: {
          provide: {
            ...provide(repoKey as symbol, repoCtx(frozen)),
            [routerKey as symbol]: { replace: vi.fn(), push: vi.fn() },
          },
        },
      })
      await flushPromises()
      expect(Boolean(w.findComponent(PynRepoForm).props('readonly'))).toBe(frozen)
      expect(Boolean(w.findComponent(PynRepoDelete).props('readonly'))).toBe(frozen)
    })

    it.each([true, false])('OrgSettingsView sets readonly to %s', async (frozen) => {
      serveRoutes()
      const policy = mount(OrgPolicyView, {
        global: { provide: provide(orgKey as symbol, orgCtx(frozen)) },
      })
      await flushPromises()
      expect(Boolean(policy.findComponent(PynOrgRepoPolicy).props('readonly'))).toBe(frozen)
      const w = mount(OrgSettingsView, {
        global: { provide: provide(orgKey as symbol, orgCtx(frozen)) },
      })
      await flushPromises()
      expect(Boolean(w.findComponent(PynOrgDelete).props('readonly'))).toBe(frozen)
    })
  })

  it('renders the notice only for a frozen owner', async () => {
    const show = (f: OwnerFreeze) => mount(PynOwnerFrozenNotice, { props: { freeze: f } })
    expect(show(freeze(true)).text()).toContain('abuse')
    expect(show(freeze(false)).text()).toBe('')
    await nextTick()
  })
})

describe('mayReadFreeze', () => {
  const base = { owner: 'acme', self: 'ada', member: false, admin: false }

  it.each([
    ['the user themself', { owner: 'ada' }, true],
    ['an organization member', { member: true }, true],
    ['an administrator', { admin: true }, true],
    ['another visitor', {}, false],
    ['a signed-out visitor', { self: '', admin: true }, false],
  ])('%s: %s', (_who, change, allowed) => {
    expect(mayReadFreeze({ ...base, ...change })).toBe(allowed)
  })
})

describe('useOwnerFreeze while not allowed', () => {
  it('does not read until it is allowed, then reads once', async () => {
    const allowed = ref(false)
    const read = vi.fn(async (o: string) => freeze(true, o))
    let state!: ReturnType<typeof useOwnerFreeze>
    mount(
      defineComponent({
        setup() {
          state = useOwnerFreeze(ref('acme') as never, read, allowed)
          return () => h('div')
        },
      }),
    )
    await flushPromises()
    expect(read).not.toHaveBeenCalled()
    expect(state.frozen.value).toBe(false)
    allowed.value = true
    await flushPromises()
    expect(read).toHaveBeenCalledTimes(1)
    expect(state.frozen.value).toBe(true)
  })
})
