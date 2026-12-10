import { PynRepoLanding } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { ApiError } from '../src/api/client'
import * as reposApi from '../src/api/repos'
import { makeRouter } from '../src/router'
import { repoKey, sessionKey } from '../src/state/context.state'
import RepoFilesView from '../src/views/RepoFilesView.vue'
import { onMain, repo, summary } from './fixtures/landing-data'

vi.mock('../src/api/repos')

const value = {
  description: '  A castle game  ',
  topics: ['godot'],
  links: [
    { name: 'Site', url: 'https://castle.example' },
    { name: '', url: '' },
  ],
}

async function open(user = 'acme', frozen = false) {
  vi.mocked(reposApi.fetchTree).mockResolvedValue({ path: '', entries: [], ref: onMain })
  vi.mocked(reposApi.fetchSummary).mockResolvedValue(summary)
  const router = makeRouter(createMemoryHistory())
  await router.push('/acme/castle-quest')
  const reload = vi.fn().mockResolvedValue(undefined)
  const w = mount(RepoFilesView, {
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
  return { w, reload, landing: () => w.findComponent(PynRepoLanding) }
}

beforeEach(() => vi.resetAllMocks())

describe('repository About edit dialog', () => {
  it('lets the owner edit, as on the General settings page', async () => {
    expect((await open()).landing().props('about')?.canEdit).toBe(true)
  })

  it('hides editing from others and on a frozen owner', async () => {
    expect((await open('bob')).landing().props('about')?.canEdit).toBe(false)
    expect((await open('acme', true)).landing().props('about')?.canEdit).toBe(false)
  })

  it('saves description, topics and links, closes and reloads', async () => {
    const { landing, reload } = await open()
    vi.mocked(reposApi.updateRepo).mockResolvedValue(repo)
    await landing().vm.$emit('update:aboutEditing', true)
    expect(landing().props('aboutEditing')).toBe(true)
    await landing().vm.$emit('aboutSave', value)
    await flushPromises()
    expect(reposApi.updateRepo).toHaveBeenCalledWith(
      { owner: 'acme', name: 'castle-quest' },
      {
        description: 'A castle game',
        topics: ['godot'],
        links: [{ name: 'Site', url: 'https://castle.example' }],
      },
    )
    expect(landing().props('aboutEditing')).toBe(false)
    expect(reload).toHaveBeenCalled()
  })

  it('keeps the dialog open with the server error on failure', async () => {
    const { landing, reload } = await open()
    vi.mocked(reposApi.updateRepo).mockRejectedValue(
      new ApiError(400, 'invalid_link', 'link url must be http or https'),
    )
    await landing().vm.$emit('update:aboutEditing', true)
    await landing().vm.$emit('aboutSave', value)
    await flushPromises()
    expect(landing().props('aboutEditing')).toBe(true)
    expect(landing().props('aboutError')).toBeTruthy()
    expect(landing().props('aboutBusy')).toBe(false)
    expect(reload).not.toHaveBeenCalled()
  })
})
