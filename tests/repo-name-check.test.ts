import { PynForkForm, PynRepoForm } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { repoKey, sessionKey } from '../src/state/context.state'
import { repoNameProblem } from '../src/state/name.state'
import NewRepoView from '../src/views/NewRepoView.vue'
import RepoForkView from '../src/views/RepoForkView.vue'
import RepoGeneralView from '../src/views/RepoGeneralView.vue'

vi.mock('../src/api/repos', () => ({ getRepo: () => Promise.reject(new Error('absent')) }))
vi.mock('../src/api/orgs', () => ({ listMyOrgs: () => Promise.resolve([]) }))

describe('repoNameProblem', () => {
  it.each(['', 'game', 'My Game', 'my-repo_2.0', '0day', '  padded  ', 'a'.repeat(100)])(
    'accepts %j',
    (name) => expect(repoNameProblem(name)).toBe(''),
  )

  it.each([
    ['a/b', '"/" is not allowed.'],
    ['a!b', '"!" is not allowed.'],
    ['é', '"é" is not allowed.'],
    ['a😀', '"😀" is not allowed.'],
    ['-game', 'starts with a letter or digit'],
    ['.pyn', 'starts with a letter or digit'],
    ['   ', 'starts with a letter or digit'],
    ['game.', 'cannot end with "."'],
    ['a'.repeat(101), 'at most 100'],
  ])('flags %j', (name, message) => expect(repoNameProblem(name)).toContain(message))
})

const repo = {
  id: 'r1',
  owner: 'alice',
  name: 'game',
  default_branch: 'main',
  visibility: 'private' as const,
  lease_hours: 8,
  max_locks_set_by_policy: false,
  allow_private_forks: true,
  created_at: '2026-10-01T09:00:00Z',
}

async function view(component: object) {
  const router = makeRouter(createMemoryHistory())
  await router.push('/')
  const w = mount(component, {
    global: {
      plugins: [router],
      provide: {
        [sessionKey as symbol]: { user: ref('alice'), admin: ref(false), expire: vi.fn() },
        [repoKey as symbol]: {
          target: computed(() => ({ owner: 'alice', name: 'game' })),
          repo: ref(repo),
          permissions: ref(['read']),
          org: ref(null),
          frozen: ref(false),
          branches: computed(() => []),
          reload: vi.fn(),
        },
      },
    },
  })
  await flushPromises()
  return w
}

describe.each([
  ['new repository', NewRepoView, PynRepoForm, true],
  ['fork', RepoForkView, PynForkForm, true],
  ['rename', RepoGeneralView, PynRepoForm, false],
])('the %s name field', (_, component, form, previews) => {
  it('flags an invalid name and hides the preview until it is fixed', async () => {
    const w = await view(component)
    const page = w.findComponent(form as typeof PynRepoForm)
    page.vm.$emit('nameInput', 'a/b')
    await flushPromises()
    expect(page.props('nameMessage')).toBe(
      '"/" is not allowed. Use letters, digits, "-", "_" or ".".',
    )
    expect(page.props('nameCanonical') || '').toBe('')

    page.vm.$emit('nameInput', 'A B')
    await flushPromises()
    expect(page.props('nameMessage')).toBe('')
    expect(page.props('nameCanonical') || '').toBe(previews ? 'a-b' : '')
  })
})
