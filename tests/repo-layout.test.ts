import {
  PynRepoSettings,
  PynRepoShell,
  PynShell,
  PynSideRail,
  PynTopBar,
} from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { repoKey, sessionKey } from '../src/state/context.state'
import RepoSettingsLayout from '../src/views/RepoSettingsLayout.vue'
import { jsonLater as json, stubFetch } from './helpers/http'
import { mountApp } from './helpers/app'

const repo = {
  id: 'r1',
  owner: 'acme',
  name: 'game',
  visibility: 'private',
  lease_hours: 8,
  max_locks_per_user: 10,
  max_locks_set_by_policy: false,
  created_at: '2026-10-01T09:00:00Z',
  role: 'admin',
  owner_identity: { user: 'acme', avatar_url: '/v1/users/acme/avatar?v=1' },
}
const icon = '/v1/repos/acme/game/icon?v=ab'
const listed = [
  { ...repo, owner: 'bob', name: 'notes', owner_identity: null },
  { ...repo, icon_url: icon },
]

function stubServer(permissions: string[], org: unknown = null, visibility = 'private') {
  stubFetch((url: string) => {
    if (url === '/v1/session')
      return json({ user: 'bob', csrf_token: 't', expires_at: '2030-01-01T00:00:00Z' })
    if (url === '/v1/setup') return json({ initialised: true })
    if (url === '/v1/me') return json({ user: 'bob', admin: false })
    if (url === '/v1/server') return json({ version: '0', revision: 'x' })
    if (url === '/v1/repos') return json({ repos: listed, next_after: null })
    if (url === '/v1/repos/acme/game') return json({ ...repo, visibility })
    if (url === '/v1/repos/acme/game/me') return json({ permissions })
    if (url === '/v1/orgs/acme') return org ? json(org) : json({ code: 'org_not_found' }, 404)
    if (url.startsWith('/v1/owners/')) return json({ frozen: false })
    return json({ code: 'not_found', message: 'x' }, 404)
  })
}

async function open(
  path: string,
  permissions = ['read', 'lock'],
  org: unknown = null,
  visibility = 'private',
) {
  stubServer(permissions, org, visibility)
  const { w, router } = await mountApp(path)
  await flushPromises()
  return { w, router }
}

afterEach(() => vi.unstubAllGlobals())

describe('repository routes', () => {
  const resolve = (path: string) => makeRouter(createMemoryHistory()).resolve(path)

  it('marks only code and diff pages wide', () => {
    const wide = (p: string) => resolve(p).matched.some((r) => r.meta.wide === true)
    for (const p of [
      '/acme/game/blob/a.txt',
      '/acme/game/edit/a.txt',
      '/acme/game/commit/abc1234',
      '/acme/game/pulls/3/files',
      '/acme/game/pulls/new',
    ])
      expect(wide(p), p).toBe(true)
    for (const p of [
      '/',
      '/acme/game',
      '/acme/game/tree/src',
      '/acme/game/locks',
      '/acme/game/history',
      '/acme/game/branches',
      '/acme/game/tags',
      '/acme/game/pulls',
      '/acme/game/pulls/3',
      '/acme/game/pulls/3/commits',
      '/acme/game/pulls/3/checks',
      '/acme/game/fork',
      '/acme/game/insights',
      '/acme/game/settings',
      '/acme/game/settings/members',
      '/acme/game/settings/webhooks',
    ])
      expect(wide(p), p).toBe(false)
  })

  it('keeps files, tree, blob, locks and history', () => {
    expect(resolve('/acme/game').name).toBe('files')
    expect(resolve('/acme/game/tree/src').name).toBe('tree')
    expect(resolve('/acme/game/blob/a/b.txt').name).toBe('blob')
    expect(resolve('/acme/game/locks').name).toBe('locks')
    expect(resolve('/acme/game/branches').name).toBe('branches')
    expect(resolve('/acme/game/edit/a/b.txt').name).toBe('edit')
    expect(resolve('/acme/game/history').name).toBe('history')
  })

  it.each([
    ['members', 'members'],
    ['roles', 'roles'],
    ['invites', 'members'],
    ['audit', 'audit'],
  ])('redirects /%s under settings', async (s, target) => {
    const router = makeRouter(createMemoryHistory())
    await router.push(`/acme/game/${s}?x=1`)
    expect(router.currentRoute.value.path).toBe(`/acme/game/settings/${target}`)
    expect(router.currentRoute.value.query).toEqual({ x: '1' })
    expect(router.currentRoute.value.params).toMatchObject({ owner: 'acme', name: 'game' })
  })

  it.each(['policy', 'settings/policy'])('redirects /%s to the policy file', async (from) => {
    const router = makeRouter(createMemoryHistory())
    await router.push(`/a/b.c/${from}?x=1`)
    expect(router.currentRoute.value.name).toBe('blob')
    expect(router.currentRoute.value.path).toBe('/a/b.c/blob/.pyn/pyn.toml')
    expect(router.currentRoute.value.query).toEqual({ x: '1' })
  })

  it('preserves dotted repository names across a redirect', async () => {
    const router = makeRouter(createMemoryHistory())
    await router.push('/a/b.c/members')
    expect(router.currentRoute.value.path).toBe('/a/b.c/settings/members')
  })

  it.each([
    ['', 'settings'],
    ['/members', 'settings-members'],
    ['/roles', 'settings-roles'],
    ['/rules', 'settings-rules'],
    ['/webhooks', 'settings-webhooks'],
    ['/storage', 'settings-storage'],
    ['/audit', 'settings-audit'],
  ])('routes settings%s to %s', (suffix, name) => {
    expect(resolve(`/acme/game/settings${suffix}`).name).toBe(name)
  })
})

describe('shell on repository and dashboard routes', () => {
  it('hides the sidebar on a repository page and keeps the top bar', async () => {
    const { w } = await open('/acme/game')
    expect(w.findComponent(PynShell).vm.$slots.side).toBeUndefined()
    expect(w.find('[aria-label="Open navigation"]').exists()).toBe(true)
    expect(w.find('header').exists()).toBe(true)
  })

  it('shows the side rail on the dashboard, and in the page', async () => {
    const { w } = await open('/')
    expect(w.findComponent(PynShell).vm.$slots.side).toBeDefined()
    expect(w.findAllComponents(PynSideRail).length).toBeGreaterThanOrEqual(1)
  })

  it('gives the rail each repository icon and owner avatar, null without them', async () => {
    const { w } = await open('/')
    expect(w.findComponent(PynSideRail).props('repos')).toEqual([
      { owner: 'acme', name: 'game', iconUrl: icon, ownerAvatarUrl: '/v1/users/acme/avatar?v=1' },
      { owner: 'bob', name: 'notes', iconUrl: null, ownerAvatarUrl: null },
    ])
  })

  it('links the account menu to the stars tab and the Watching page', async () => {
    const { w } = await open('/')
    expect(w.findComponent(PynTopBar).props('hrefs')).toEqual({
      stars: '/bob/-/stars',
      watching: '/_/watching',
    })
  })

  it("shows the owner's avatar from the repository in the header", async () => {
    const { w } = await open('/acme/game')
    expect(w.findComponent(PynRepoShell).props('ownerAvatarUrl')).toBe('/v1/users/acme/avatar?v=1')
  })

  it('puts the repositories rail without its account block in the navigation drawer', async () => {
    const { w } = await open('/')
    const before = w.findAllComponents(PynSideRail).length
    await w.find('[aria-label="Open navigation"]').trigger('click')
    await flushPromises()
    const rails = w.findAllComponents(PynSideRail)
    expect(rails.length).toBe(before + 1)
    expect(rails.some((r) => r.props('hideAccount') === true)).toBe(true)
  })

  it('lists the same repositories in the drawer away from the dashboard', async () => {
    const { w } = await open('/acme/game')
    await w.find('[aria-label="Open navigation"]').trigger('click')
    await flushPromises()
    const rail = w.findComponent(PynSideRail)
    expect(rail.props('repos').map((r) => r.name)).toEqual(['game', 'notes'])
    expect(rail.props('current')).toBe('')
  })

  it('shows the repository shell with its tab bar', async () => {
    const { w } = await open('/acme/game')
    const shell = w.findComponent(PynRepoShell)
    expect(shell.props('visibility')).toBe('private')
    expect(shell.props('ownerHref')).toBe('/acme')
    expect(shell.props('tabs')!.map((t: { label: string }) => t.label)).toEqual([
      'Code',
      'Pull requests',
      'Locks',
      'Branches',
      'History',
      'Insights',
    ])
    expect(shell.text()).toContain('8h leases')
    expect(shell.text()).toContain('your role')
    expect(shell.text()).toContain('admin')
  })

  it('marks an organization-owned repository', async () => {
    const org = { name: 'acme', role: 'member' }
    const { w } = await open('/acme/game', ['read'], org)
    expect(w.findComponent(PynRepoShell).props('ownerHref')).toBe('/acme')
    const facts = w.findComponent(PynRepoShell).props('facts')
    expect(facts?.map((f: { value: string }) => f.value)).toContain('organization')
  })

  it('hides the tab bar and explains without read', async () => {
    const { w } = await open('/acme/game', [])
    expect(w.findComponent(PynRepoShell).props('tabs')).toBeUndefined()
    expect(w.text()).toContain('You have no role in this repository')
  })

  it('shows the reading tabs of a public repository to someone without a role', async () => {
    const { w } = await open('/acme/game', [], null, 'public')
    const tabs = w.findComponent(PynRepoShell).props('tabs')!
    expect(tabs.map((t: { label: string }) => t.label)).toContain('Code')
    expect(tabs.map((t: { label: string }) => t.label)).not.toContain('Settings')
    expect(w.text()).not.toContain('no role')
  })

  it.each([
    ['/acme/game', ''],
    ['/acme/game/tree/src', ''],
    ['/acme/game/blob/locks', ''],
    ['/acme/game/locks', 'locks'],
    ['/acme/game/history', 'history'],
    ['/acme/game/settings/rules', 'settings/rules'],
    ['/acme/game/edit/a.txt', ''],
    ['/acme/game/settings/members', 'settings/members'],
  ])('maps %s to current "%s"', async (path, current) => {
    const { w } = await open(path, ['read', 'manage_users', 'edit_policy'])
    expect(w.findComponent(PynRepoShell).props('current')).toBe(current)
  })

  it('shows Settings only to those who can open it', async () => {
    const labels = async (permissions: string[]) =>
      (await open('/acme/game', permissions)).w
        .findComponent(PynRepoShell)
        .props('tabs')!
        .map((t: { label: string }) => t.label)
    expect(await labels(['read'])).not.toContain('Settings')
    expect(await labels(['read', 'edit_policy'])).toContain('Settings')
  })
})

describe('RepoSettingsLayout', () => {
  async function layout(path: string, user: string, permissions: string[], admin = false) {
    const router = makeRouter(createMemoryHistory())
    await router.push(path)
    await router.isReady()
    const w = mount(RepoSettingsLayout, {
      global: {
        plugins: [router],
        stubs: { RouterView: true },
        provide: {
          [sessionKey as symbol]: { user: ref(user), admin: ref(admin), expire: vi.fn() },
          [repoKey as symbol]: {
            target: computed(() => ({ owner: 'acme', name: 'game' })),
            repo: ref(repo),
            permissions: ref(permissions),
            org: ref(null),
            frozen: ref(false),
            reload: vi.fn(),
          },
        },
      },
    })
    await flushPromises()
    return { w, router }
  }
  const sections = (w: Awaited<ReturnType<typeof layout>>['w']) =>
    w
      .findComponent(PynRepoSettings)
      .props('items')
      .map((i: { section: string }) => i.section)

  it('lists every section for an owner with all permissions', async () => {
    const { w } = await layout('/acme/game/settings', 'acme', [
      'read',
      'manage_users',
      'manage_roles',
      'edit_policy',
      'view_audit',
    ])
    expect(sections(w)).toEqual([
      'settings',
      'members',
      'roles',
      'policy',
      'rules',
      'webhooks',
      'storage',
      'audit',
    ])
    expect(w.findComponent(PynRepoSettings).props('current')).toBe('settings')
  })

  it('offers Webhooks only to those who manage roles', async () => {
    const offered = async (permissions: string[]) =>
      sections((await layout('/acme/game/settings', 'acme', permissions)).w)
    expect(await offered(['read', 'manage_roles'])).toContain('webhooks')
    expect(await offered(['read', 'manage_users', 'view_audit'])).not.toContain('webhooks')
  })

  it('takes current from the segment after settings/', async () => {
    const { w } = await layout('/acme/game/settings/members', 'acme', ['read', 'manage_users'])
    expect(w.findComponent(PynRepoSettings).props('current')).toBe('members')
  })

  it('lists only the permitted sections for a non-owner', async () => {
    const { w, router } = await layout('/acme/game/settings/audit', 'bob', ['read', 'view_audit'])
    expect(sections(w)).toEqual(['audit'])
    expect(router.currentRoute.value.path).toBe('/acme/game/settings/audit')
  })

  it('redirects a non-owner without General access to the first visible item', async () => {
    const { router } = await layout('/acme/game/settings', 'bob', [
      'read',
      'manage_users',
      'view_audit',
    ])
    expect(router.currentRoute.value.path).toBe('/acme/game/settings/members')
  })

  it('redirects a policy editor to the policy page', async () => {
    const { router } = await layout('/acme/game/settings', 'bob', ['read', 'edit_policy'])
    expect(router.currentRoute.value.path).toBe('/acme/game/blob/.pyn/pyn.toml')
  })

  it('redirects to the repository root when the nav is empty', async () => {
    const { router } = await layout('/acme/game/settings', 'bob', ['read', 'lock'])
    expect(router.currentRoute.value.path).toBe('/acme/game')
  })

  it('does not redirect an owner away from General', async () => {
    const { router } = await layout('/acme/game/settings', 'acme', ['read'])
    expect(router.currentRoute.value.path).toBe('/acme/game/settings')
  })

  it('gives a server administrator the General and Storage pages', async () => {
    const { w } = await layout('/acme/game/settings/storage', 'ops', ['read'], true)
    expect(sections(w)).toContain('storage')
  })
})

describe('invitations', () => {
  it('redirects settings/invites to Collaborators and teams', async () => {
    const router = makeRouter(createMemoryHistory())
    await router.push('/acme/game/settings/invites')
    expect(router.currentRoute.value.name).toBe('settings-members')
  })
})
