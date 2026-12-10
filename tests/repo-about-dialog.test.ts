import { PynRepoInsights } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { ApiError } from '../src/api/client'
import * as reposApi from '../src/api/repos'
import * as usageApi from '../src/api/usage'
import { makeRouter } from '../src/router'
import { repoKey, sessionKey } from '../src/state/context.state'
import RepoInsightsView from '../src/views/RepoInsightsView.vue'
import { repo, summary } from './fixtures/landing-data'

vi.mock('../src/api/repos')
vi.mock('../src/api/usage')

const value = {
  description: '  A castle game  ',
  topics: ['godot'],
  links: [
    { name: 'Site', url: 'https://castle.example' },
    { name: '', url: '' },
  ],
}

async function open(user = 'acme', frozen = false) {
  vi.mocked(reposApi.fetchSummary).mockResolvedValue(summary)
  vi.mocked(reposApi.listCommits).mockResolvedValue({ commits: [], next_before: null })
  vi.mocked(usageApi.getRepoUsage).mockRejectedValue(new Error('no usage'))
  const router = makeRouter(createMemoryHistory())
  await router.push('/acme/castle-quest')
  const reload = vi.fn().mockResolvedValue(undefined)
  const w = mount(RepoInsightsView, {
    global: {
      plugins: [router],
      provide: {
        [sessionKey as symbol]: { user: ref(user), admin: ref(false), expire: vi.fn() },
        [repoKey as symbol]: {
          target: computed(() => ({ owner: 'acme', name: 'castle-quest' })),
          repo: ref(repo),
          permissions: ref(['read']),
          locks: ref([]),
          lockCount: ref(undefined),
          starCount: ref(0),
          watcherCount: ref(0),
          org: ref(null),
          frozen: ref(frozen),
          reload,
        },
      },
    },
  })
  await flushPromises()
  return { w, reload, view: () => w.findComponent(PynRepoInsights) }
}

beforeEach(() => vi.resetAllMocks())

describe('repository About edit dialog', () => {
  it('lets the owner edit, as on the General settings page', async () => {
    expect((await open()).view().props('about')?.canEdit).toBe(true)
  })

  it('hides editing from others and on a frozen owner', async () => {
    expect((await open('bob')).view().props('about')?.canEdit).toBe(false)
    expect((await open('acme', true)).view().props('about')?.canEdit).toBe(false)
  })

  it('saves description, topics and links, closes and reloads', async () => {
    const { view, reload } = await open()
    vi.mocked(reposApi.updateRepo).mockResolvedValue(repo)
    await view().vm.$emit('update:aboutEditing', true)
    expect(view().props('aboutEditing')).toBe(true)
    await view().vm.$emit('aboutSave', value)
    await flushPromises()
    expect(reposApi.updateRepo).toHaveBeenCalledWith(
      { owner: 'acme', name: 'castle-quest' },
      {
        description: 'A castle game',
        topics: ['godot'],
        links: [{ name: 'Site', url: 'https://castle.example' }],
      },
    )
    expect(view().props('aboutEditing')).toBe(false)
    expect(reload).toHaveBeenCalled()
  })

  it('keeps the dialog open with the server error on failure', async () => {
    const { view, reload } = await open()
    vi.mocked(reposApi.updateRepo).mockRejectedValue(
      new ApiError(400, 'invalid_link', 'link url must be http or https'),
    )
    await view().vm.$emit('update:aboutEditing', true)
    await view().vm.$emit('aboutSave', value)
    await flushPromises()
    expect(view().props('aboutEditing')).toBe(true)
    expect(view().props('aboutError')).toBeTruthy()
    expect(view().props('aboutBusy')).toBe(false)
    expect(reload).not.toHaveBeenCalled()
  })
})
