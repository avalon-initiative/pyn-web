import { PynIdentities, PynRoles } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import * as authApi from '../src/api/auth'
import { ApiError } from '../src/api/client'
import * as identitiesApi from '../src/api/identities'
import * as reposApi from '../src/api/repos'
import { repoKey } from '../src/state/context.state'
import IdentitiesView from '../src/views/IdentitiesView.vue'
import RepoRolesView from '../src/views/RepoRolesView.vue'

vi.mock('../src/api/auth')
vi.mock('../src/api/identities')
vi.mock('../src/api/repos')

beforeEach(() => vi.resetAllMocks())

const mountRoles = () =>
  mount(RepoRolesView, {
    global: {
      provide: {
        [repoKey as symbol]: {
          target: computed(() => ({ owner: 'acme', name: 'game' })),
          permissions: ref(['read', 'manage_roles']),
          frozen: ref(false),
        },
      },
    },
  })

describe('repository roles', () => {
  it('saves every changed grant, then reloads', async () => {
    vi.mocked(reposApi.listRoles).mockResolvedValue([{ role: 'reader', permissions: ['read'] }])
    const w = mountRoles()
    await flushPromises()
    const grants = [
      { role: 'reader', permissions: ['read', 'comment'] },
      { role: 'writer', permissions: ['read', 'write'] },
    ]
    w.findComponent(PynRoles).vm.$emit('save', grants)
    await flushPromises()
    const repo = { owner: 'acme', name: 'game' }
    expect(vi.mocked(reposApi.setRole).mock.calls).toEqual([
      [repo, 'reader', ['read', 'comment']],
      [repo, 'writer', ['read', 'write']],
    ])
    expect(reposApi.listRoles).toHaveBeenCalledTimes(2)
  })

  it('stops at a refused grant, shows the error and reloads what took', async () => {
    vi.mocked(reposApi.listRoles).mockResolvedValue([])
    vi.mocked(reposApi.setRole)
      .mockResolvedValueOnce(undefined as never)
      .mockRejectedValueOnce(new ApiError(422, 'invalid_request', 'unknown permission'))
    const w = mountRoles()
    await flushPromises()
    w.findComponent(PynRoles).vm.$emit('save', [
      { role: 'a', permissions: [] },
      { role: 'b', permissions: [] },
      { role: 'c', permissions: [] },
    ])
    await flushPromises()
    expect(reposApi.setRole).toHaveBeenCalledTimes(2)
    expect(reposApi.listRoles).toHaveBeenCalledTimes(2)
    expect(w.findComponent(PynRoles).props('error')).toContain('unknown permission')
  })
})

describe('linked sign-in', () => {
  it('renders after load with no provider so the page can explain it', async () => {
    vi.mocked(authApi.fetchSignInOptions).mockResolvedValue({} as never)
    vi.mocked(identitiesApi.listIdentities).mockResolvedValue([])
    const w = mount(IdentitiesView)
    expect(w.findComponent(PynIdentities).exists()).toBe(false)
    await flushPromises()
    expect(w.findComponent(PynIdentities).props('provider')).toBeNull()
  })

  it('passes the provider when the server has one', async () => {
    const external = { name: 'Acme SSO', sign_in_url: '/v1/oidc/authorize' }
    vi.mocked(authApi.fetchSignInOptions).mockResolvedValue({ external } as never)
    vi.mocked(identitiesApi.listIdentities).mockResolvedValue([])
    const w = mount(IdentitiesView)
    await flushPromises()
    expect(w.findComponent(PynIdentities).props('provider')).toEqual(external)
  })
})
