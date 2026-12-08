import { PynRepoDefaultBranch } from '@avalon-initiative/pyn-common-ui'
import type { BranchSummary } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { routerKey } from 'vue-router'
import { ApiError } from '../src/api/client'
import * as reposApi from '../src/api/repos'
import { repoKey, sessionKey } from '../src/state/context.state'
import type { RepoDetails } from '../src/types/repo.types'
import RepoGeneralView from '../src/views/RepoGeneralView.vue'
import { sampleRepos } from './fixtures/shell-data'

vi.mock('../src/api/repos')

const base: RepoDetails = { ...sampleRepos[0]!, owner: 'alice', default_branch: 'main' }
const committed: BranchSummary[] = [
  { name: 'main', isDefault: true, updatedAt: '2026-01-02T00:00:00Z' },
  { name: 'develop', updatedAt: '2026-01-01T00:00:00Z' },
]

function mountGeneral(branches: BranchSummary[] = committed, frozen = false) {
  const repo = ref<RepoDetails | null>(base)
  const reloadBranches = vi.fn()
  const w = mount(RepoGeneralView, {
    global: {
      provide: {
        [routerKey as symbol]: { replace: vi.fn(), push: vi.fn() },
        [sessionKey as symbol]: { user: ref('alice'), admin: ref(false), expire: vi.fn() },
        [repoKey as symbol]: {
          target: computed(() => ({ owner: 'alice', name: base.name })),
          repo,
          org: ref(null),
          frozen: ref(frozen),
          branches: computed(() => branches),
          branchesLoading: ref(false),
          branchesError: ref(''),
          reloadBranches,
          reload: vi.fn(),
        },
      },
    },
  })
  const control = w.findComponent(PynRepoDefaultBranch)
  return { w, control, repo, reloadBranches }
}

beforeEach(() => vi.resetAllMocks())

describe('repository settings default branch', () => {
  it('offers the branches with the default one chosen', () => {
    const { control } = mountGeneral()
    expect(control.props()).toMatchObject({
      current: 'main',
      branches: committed,
      empty: false,
      readonly: false,
    })
  })

  it('saves the chosen branch and rereads the branches', async () => {
    vi.mocked(reposApi.updateRepo).mockResolvedValue({ ...base, default_branch: 'develop' })
    const { control, repo, reloadBranches } = mountGeneral()
    control.vm.$emit('change', 'develop')
    await flushPromises()
    expect(reposApi.updateRepo).toHaveBeenCalledWith(
      { owner: 'alice', name: base.name },
      { default_branch: 'develop' },
    )
    expect(repo.value?.default_branch).toBe('develop')
    expect(control.props('current')).toBe('develop')
    expect(reloadBranches).toHaveBeenCalled()
  })

  it("shows the server's refusal and keeps the default", async () => {
    const refusal = 'develop holds another .pyn/pyn.toml than main'
    vi.mocked(reposApi.updateRepo).mockRejectedValue(
      new ApiError(409, 'default_branch_policy_differs', refusal),
    )
    const { control, reloadBranches } = mountGeneral()
    control.vm.$emit('change', 'develop')
    await flushPromises()
    expect(control.props('error')).toBe(refusal)
    expect(control.props('current')).toBe('main')
    expect(reloadBranches).not.toHaveBeenCalled()
  })

  it('takes a typed name only while there are no commits', () => {
    const unborn = [{ name: 'main', isDefault: true, updatedAt: null }]
    expect(mountGeneral(unborn).control.props('empty')).toBe(true)
    expect(mountGeneral([]).control.props('empty')).toBe(false)
  })

  it('is read-only while the owner is frozen', () => {
    expect(mountGeneral(committed, true).control.props('readonly')).toBe(true)
  })
})
