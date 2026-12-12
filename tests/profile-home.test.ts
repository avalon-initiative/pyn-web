import {
  PynOrgHome,
  PynProfileLayout,
  PynViewError,
  PynReadme,
  PynRepoList,
} from '@avalon-initiative/pyn-common-ui'
import type { RepoInfo } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { routeLocationKey } from 'vue-router'
import { orgKey, sessionKey } from '../src/state/context.state'
import { loadProfileReadme, peopleOf, profileRepo } from '../src/state/profile-readme.state'
import OwnerView from '../src/views/OwnerView.vue'
import { stubFetch } from './helpers/http'

const repo = (owner: string, name: string): RepoInfo => ({
  id: `${owner}/${name}`,
  owner,
  name,
  owner_id: owner,
  visibility: 'public',
  lease_hours: 24,
  created_at: '2026-01-02T03:04:05Z',
})
const profile = {
  id: 'u1',
  user: 'ada',
  created_at: '2026-01-02T03:04:05Z',
  profile: {},
  repositories: [repo('ada', 'ada'), repo('ada', 'engine')],
  repository_count: 2,
  organizations: [],
}
const starred = [{ starred_at: '2026-02-01T00:00:00Z', repo: repo('bob', 'lib') }]

function stub(urls: Record<string, unknown>) {
  stubFetch(async (url: string) => {
    const path = url.split('?')[0]
    if (path in urls) return new Response(JSON.stringify(urls[path]))
    if (path.endsWith('/content')) return new Response('# Hello')
    return new Response('{"code":"not_found","message":"x"}', { status: 404 })
  })
}

const view = (self: string, route: string, org: unknown = null, name = 'ada') =>
  mount(OwnerView, {
    global: {
      provide: {
        [routeLocationKey as symbol]: { name: route },
        [sessionKey as symbol]: { user: ref(self) },
        [orgKey as symbol]: {
          name: computed(() => name),
          org: ref(org),
          frozen: ref(false),
          reload: async () => {},
        },
      },
    },
  })

afterEach(() => vi.unstubAllGlobals())

describe('profile tabs', () => {
  const urls = {
    '/v1/users/ada': profile,
    '/v1/users/ada/starred': { repos: starred, next_before: null },
    '/v1/repos/ada/ada/tree': { path: '', entries: [] },
  }

  it('passes the starred list and its count, and Usage on the own profile', async () => {
    stub(urls)
    const w = view('ada', 'owner-stars')
    await flushPromises()
    const layout = w.findComponent(PynProfileLayout)
    expect(layout.props()).toMatchObject({ current: 'stars', self: true, stars: 1 })
    expect(layout.props('starredRepos')?.map((r) => r.name)).toEqual(['lib'])
    expect(w.findAll('nav a').map((a) => a.attributes('href'))).toEqual([
      '/ada',
      '/ada/-/repositories',
      '/ada/-/stars',
      '/ada/-/usage',
    ])
  })

  it('keeps the Stars tab with an error when the list cannot be read, and hides Usage for others', async () => {
    stub({ '/v1/users/ada': profile })
    const w = view('bob', 'owner-stars')
    await flushPromises()
    const layout = w.findComponent(PynProfileLayout)
    expect(layout.props()).toMatchObject({ self: false, stars: null })
    expect(w.findAll('nav a').map((a) => a.attributes('href'))).toEqual([
      '/ada',
      '/ada/-/repositories',
      '/ada/-/stars',
    ])
    expect(w.findComponent(PynViewError).text()).toBe('x')
  })
})

describe('profile README', () => {
  it('shows the README of the repository named like the account', async () => {
    stub({
      '/v1/users/ada': profile,
      '/v1/users/ada/starred': { repos: [], next_before: null },
      '/v1/repos/ada/ada/tree': {
        path: '',
        entries: [{ name: 'README.md', path: 'README.md', kind: 'file', last_change: { id: 3 } }],
      },
    })
    const w = view('bob', 'owner')
    await flushPromises()
    expect(w.findComponent(PynReadme).props()).toMatchObject({ owner: 'ada', name: 'ada' })
  })

  it('shows none without a profile repository', async () => {
    stub({
      '/v1/users/ada': { ...profile, repositories: [repo('ada', 'engine')] },
      '/v1/users/ada/starred': { repos: [], next_before: null },
    })
    const w = view('bob', 'owner')
    await flushPromises()
    expect(w.findComponent(PynReadme).exists()).toBe(false)
  })

  it('finds the profile repository only by the account name', () => {
    expect(profileRepo('ada', profile.repositories)?.name).toBe('ada')
    expect(profileRepo('bob', profile.repositories)).toBeNull()
    expect(profileRepo('ada', [repo('ada', 'engine')])).toBeNull()
  })

  it('returns null when reading fails', async () => {
    const read = { tree: vi.fn().mockRejectedValue(new Error('x')), content: vi.fn() }
    expect(await loadProfileReadme('ada', profile.repositories, read)).toBeNull()
  })
})

describe('organization home', () => {
  const studio = { id: 'o1', name: 'studio', created_at: '2026-01-01T00:00:00Z', role: 'member' }
  const urls = {
    '/v1/repos': { repos: [repo('studio', 'game')], next_after: null },
    '/v1/orgs/studio/members': {
      members: [
        { user: 'ada', role: 'owner', identity: { user: 'ada', display_name: 'Ada' } },
        { user: 'bob', role: 'member' },
      ],
      next_after: null,
    },
  }

  it('shows the people to a member, with the link to all of them', async () => {
    stub(urls)
    const w = view('ada', 'owner', studio, 'studio')
    await flushPromises()
    const home = w.findComponent(PynOrgHome)
    expect(home.props('people')?.map((p) => p.identity.user)).toEqual(['ada', 'bob'])
    expect(home.props('peopleHref')).toBe('/studio/-/members')
  })

  it('shows no people link to a visitor', async () => {
    stub(urls)
    const w = view('ada', 'owner', { ...studio, role: null }, 'studio')
    await flushPromises()
    expect(w.findComponent(PynOrgHome).props('peopleHref')).toBeUndefined()
    expect(w.findComponent(PynOrgHome).props('people')).toEqual([])
  })

  it('lists the repositories on the Repositories tab', async () => {
    stub(urls)
    const w = view('ada', 'owner-repositories', studio, 'studio')
    await flushPromises()
    expect(w.findComponent(PynOrgHome).exists()).toBe(false)
    const list = w.findComponent(PynRepoList)
    expect(list.props('boxed')).toBe(true)
    const link = list.find('a[href="/studio/game"]')
    expect(link.text()).toBe('game')
  })

  it('offers New repository to an owner on the overview and the Repositories tab', async () => {
    stub(urls)
    const owner = { ...studio, role: 'owner' }
    for (const route of ['owner', 'owner-repositories']) {
      const w = view('ada', route, owner, 'studio')
      await flushPromises()
      const link = w.findAll('a').filter((a) => a.text() === 'New repository')
      expect(link.map((a) => a.attributes('href'))).toEqual(['/_/new?owner=studio'])
    }
  })

  it('offers no New repository to a member or a visitor', async () => {
    stub(urls)
    for (const role of ['member', null]) {
      const w = view('ada', 'owner', { ...studio, role }, 'studio')
      await flushPromises()
      expect(w.text()).not.toContain('New repository')
    }
  })

  it('keeps the member list a bare name when a member has no identity', () => {
    expect(peopleOf([{ user: 'bob', role: 'member' }])).toEqual([{ identity: { user: 'bob' } }])
  })
})

describe('organization repositories without a role', () => {
  const studio = { id: 'o1', name: 'studio', created_at: '2026-01-01T00:00:00Z', role: null }
  const open = { ...repo('studio', 'open'), role: null }
  const mine = { ...repo('studio', 'mine'), role: 'write' }

  it('asks for the public ones and labels those without a role', async () => {
    stub({ '/v1/repos': { repos: [open, mine], next_after: null } })
    const w = view('cy', 'owner-repositories', studio, 'studio')
    await flushPromises()
    const calls = vi.mocked(fetch).mock.calls.map((c) => String(c[0]))
    expect(calls.some((u) => u.startsWith('/v1/repos?') && u.includes('include=public'))).toBe(true)
    const rows = w.findComponent(PynRepoList).props('repos')
    expect(rows.map((r) => [r.name, r.role])).toEqual([
      ['open', 'Read (public)'],
      ['mine', 'write'],
    ])
  })

  it('labels nothing for a signed-out visitor', async () => {
    stub({ '/v1/repos': { repos: [open], next_after: null } })
    const w = view('', 'owner-repositories', studio, 'studio')
    await flushPromises()
    expect(w.findComponent(PynRepoList).props('repos')[0].role).toBeNull()
  })

  it('works against a server that ignores the parameter', async () => {
    stub({ '/v1/repos': { repos: [mine], next_after: null } })
    const w = view('cy', 'owner-repositories', studio, 'studio')
    await flushPromises()
    expect(
      w
        .findComponent(PynRepoList)
        .props('repos')
        .map((r) => r.role),
    ).toEqual(['write'])
  })
})
