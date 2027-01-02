import {
  PynContextSidebar,
  PynMyWorkList,
  PynOrgHeader,
  PynRepoShell,
  PynShell,
} from '@avalon-initiative/pyn-common-ui'
import type { NavGroup, NavItem } from '@avalon-initiative/pyn-common-ui'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { jsonLater as json, stubFetch } from './helpers/http'
import { mountApp } from './helpers/app'
import { translate } from '../src/state/i18n.state'

const repo = {
  id: 'r1',
  owner: 'acme',
  name: 'game',
  visibility: 'public',
  lease_hours: 8,
  max_locks_per_user: 10,
  max_locks_set_by_policy: false,
  created_at: '2026-10-01T09:00:00Z',
  role: 'admin',
}

function stubServer(opts: {
  user?: string
  role?: string | null
  permissions?: string[]
  repos?: (typeof repo)[]
  /** A server without the lists of your work. */
  old?: boolean
}) {
  const { user = 'bob', role = null, permissions = ['read', 'edit_policy'], repos = [repo] } = opts
  const org = { name: 'acme', role, created_at: '2026-10-01T09:00:00Z' }
  return stubFetch((url: string) => {
    // The server takes names in any casing and answers in lowercase.
    const [path] = url.split('?').map((part) => part.replace(/Acme|Game/g, (n) => n.toLowerCase()))
    if (path === '/v1/session')
      return user
        ? json({ user, csrf_token: 't', expires_at: '2030-01-01T00:00:00Z' })
        : json({ code: 'unauthorized' }, 401)
    if (path === '/v1/setup') return json({ initialised: true })
    if (path === '/v1/me') return json({ user, admin: false })
    if (path === '/v1/server') return json({ version: '0', revision: 'x' })
    if (path === '/v1/repos') return json({ repos, next_after: null })
    if (!opts.old && path === '/v1/me/issues')
      return json({ issues: [], total: 3, next_after: null })
    if (!opts.old && path === '/v1/me/pulls') return json({ pulls: [], total: 0, next_after: null })
    if (path === '/v1/repos/acme/game') return json(repo)
    if (path === '/v1/repos/acme/game/me') return json({ permissions })
    if (path === '/v1/repos/acme/game/issues') return json({ issues: [], total: 4 })
    if (path === '/v1/repos/acme/game/milestones') return json({ milestones: [] })
    if (path === '/v1/orgs') return json(role ? [org] : [])
    if (path === '/v1/orgs/acme' && role) return json(org)
    if (path.startsWith('/v1/owners/')) return json({ frozen: false })
    return json({ code: 'not_found', message: 'x' }, 404)
  })
}

async function open(path: string, opts: Parameters<typeof stubServer>[0] = {}) {
  stubServer(opts)
  const app = await mountApp(path)
  await flushPromises()
  await flushPromises()
  return app
}

type W = Awaited<ReturnType<typeof open>>['w']
const sidebar = (w: W) => w.findComponent(PynContextSidebar)
const groups = (w: W) =>
  (sidebar(w).props('groups') as NavGroup[]).map((g) => [g.heading, g.items.map((i) => i.label)])
const pinned = (w: W) => sidebar(w).props('pinned') as NavItem[] | undefined
const yours = ['Home', 'Issues', 'Pull requests', 'Locks']
const tabs = (w: W) =>
  w
    .findComponent(PynRepoShell)
    .props('tabs')
    ?.map((t: { label: string }) => t.label)

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('repository navigation', () => {
  it('has one sidebar, Code first and your own pages pinned', async () => {
    const { w } = await open('/acme/game')
    expect(w.findAllComponents(PynContextSidebar)).toHaveLength(1)
    expect(groups(w)).toEqual([
      [undefined, ['Code', 'Planning', 'Boards']],
      ['Build', ['Pipelines']],
      ['Understand', ['Insights', 'Policy']],
      ['Manage', ['Settings']],
    ])
    expect(pinned(w)!.map((i) => i.label)).toEqual(yours)
  })

  it('keeps the sidebar when the address has another casing', async () => {
    const { w } = await open('/Acme/Game')
    expect(sidebar(w).props('title')).toBe('game')
    expect(sidebar(w).props('subtitle')).toBe('acme')
  })

  it('asks once whether the server has milestones', async () => {
    const fetched = stubServer({})
    const { w } = await mountApp('/acme/game/issues/new')
    await flushPromises()
    await w.find('[data-new-issue] form input').setValue('Gate')
    await w.find('[data-new-issue] form').trigger('submit')
    await flushPromises()
    const urls = fetched.mock.calls.map(([u]) => String(u))
    expect(urls.filter((u) => u.includes('/issues?')).length).toBeGreaterThan(1)
    expect(urls.filter((u) => /\/milestones\?.*limit=1$/.test(u)).length).toBe(1)
  })

  it('keeps the tabs to the code pages', async () => {
    const { w, router } = await open('/acme/game')
    expect(tabs(w)).toEqual(['Code', 'Pull requests', 'Locks', 'Branches', 'History'])
    for (const path of [
      'issues',
      'epics',
      'milestones',
      'labels',
      'insights',
      'settings/storage',
    ]) {
      await router.push(`/acme/game/${path}`)
      await flushPromises()
      expect(tabs(w), path).toBeUndefined()
    }
  })

  it('replaces the sidebar with the settings, with a way back', async () => {
    const { w } = await open('/acme/game/settings/storage')
    expect(sidebar(w).props('back')).toEqual({ href: '/acme/game', label: 'Back to repository' })
  })

  it('keeps labels in Planning, at the old address too, and out of the settings', async () => {
    const { w, router } = await open('/acme/game/settings/labels')
    expect(router.currentRoute.value.path).toBe('/acme/game/labels')
    expect(sidebar(w).props('back')).toBeUndefined()
    expect(sidebar(w).props('current')).toBe('labels')
    const items = (sidebar(w).props('groups') as NavGroup[]).flatMap((g) => g.items)
    const planning = items.find((i) => i.id === 'planning')!
    expect(planning.children!.map((c) => c.label)).toEqual([
      'Issues',
      'Epics',
      'Milestones',
      'Labels',
    ])
    const settings = items.find((i) => i.id === 'settings')
    expect(settings?.children?.map((c) => c.label) ?? []).not.toContain('Labels')
  })

  it('gives a signed-out visitor the sidebar without the personal pages', async () => {
    const { w } = await open('/acme/game', { user: '', permissions: ['read'] })
    expect(sidebar(w).exists()).toBe(true)
    expect(pinned(w)).toBeUndefined()
    expect(w.find('a[href="/_/locks"]').exists()).toBe(false)
  })

  it('gives a signed-out visitor no sidebar for a repository that cannot be seen', async () => {
    const { w } = await open('/acme/secret', { user: '' })
    expect(sidebar(w).exists()).toBe(false)
  })
})

describe('organization navigation', () => {
  it('has one sidebar with your own pages pinned', async () => {
    const { w } = await open('/acme', { role: 'owner' })
    expect(groups(w).map(([heading]) => heading)).toEqual([
      undefined,
      translate('appNav.workHeading'),
      'People',
      'Manage',
    ])
    expect(pinned(w)!.map((i) => i.label)).toEqual(yours)
  })

  it('keeps the organization sidebar when the address has another casing', async () => {
    const { w } = await open('/Acme', { role: 'owner' })
    expect(sidebar(w).props('title')).toBe('acme')
  })

  it('leaves the sections to the sidebar, not to header tabs', async () => {
    const { w, router } = await open('/acme', { role: 'owner' })
    for (const path of ['/acme', '/acme/-/settings']) {
      await router.push(path)
      await flushPromises()
      expect(w.findComponent(PynOrgHeader).findAll('nav a'), path).toHaveLength(0)
      expect(sidebar(w).exists(), path).toBe(true)
    }
  })

  it('offers no management to a member', async () => {
    const { w } = await open('/acme', { role: 'member' })
    expect(groups(w).map(([heading]) => heading)).not.toContain('Manage')
  })
})

describe('home and collapsing', () => {
  it('lists the destinations and the repositories', async () => {
    const { w } = await open('/')
    expect(groups(w)).toEqual([
      [undefined, yours],
      ['Browse', ['Repositories', 'Organizations', 'Explore']],
      ['Recent repositories', ['acme/game']],
    ])
    expect(pinned(w)).toBeUndefined()
  })

  it('pins the same pages under every other signed-in sidebar, settings with a way back', async () => {
    const { w, router } = await open('/', { role: 'owner', permissions: ['read', 'manage_roles'] })
    const home = (sidebar(w).props('groups') as NavGroup[])[0]!.items.map((i) => i.id)
    for (const path of [
      '/acme',
      '/acme/-/settings',
      '/acme/game',
      '/acme/game/settings/storage',
      '/acme/missing',
      '/_/settings/profile',
    ]) {
      await router.push(path)
      await flushPromises()
      expect(
        pinned(w)!.map((i) => i.id),
        path,
      ).toEqual(home)
      if (!path.includes('settings')) continue
      expect(sidebar(w).props('back'), path).toBeDefined()
      // Collapsed, an item without an icon shows as two letters.
      const items = (sidebar(w).props('groups') as NavGroup[]).flatMap((g) => g.items)
      expect(
        items.filter((i) => !i.icon),
        path,
      ).toEqual([])
    }
  })

  it('keeps one collapsed choice for every page', async () => {
    const first = await open('/')
    await first.w.find('[data-collapse]').trigger('click')
    expect(sidebar(first.w).props('collapsed')).toBe(true)
    first.w.unmount()
    const { w, router } = await open('/acme/game')
    expect(sidebar(w).props('collapsed')).toBe(true)
    await w.find('[data-expand]').trigger('click')
    await router.push('/')
    await flushPromises()
    expect(w.findComponent(PynShell).props('collapsed')).toBe(false)
    expect(sidebar(w).props('collapsed')).toBe(false)
  })
})

describe('your work', () => {
  const badges = (w: W) =>
    (pinned(w) ?? (sidebar(w).props('groups') as NavGroup[])[0]!.items).map((i) => [i.id, i.badge])

  it('counts your own in every sidebar, zero included', async () => {
    const { w } = await open('/acme/game')
    expect(badges(w)).toEqual([
      ['home', undefined],
      ['you-issues', '3'],
      ['you-pulls', '0'],
      ['locks', '0'],
    ])
  })

  it('leaves the lists out on a server without them, and says so on their pages', async () => {
    const { w, router } = await open('/', { old: true })
    expect(badges(w).map(([id]) => id)).toEqual(['home', 'locks'])
    await router.push('/_/issues')
    await flushPromises()
    expect(w.text()).toContain(translate('myWorkView.unsupported'))
  })

  it('lists each kind on its own page', async () => {
    const { w, router } = await open('/_/issues')
    const list = () => w.findComponent(PynMyWorkList)
    expect([list().props('kind'), list().props('total')]).toEqual(['issues', 3])
    expect(sidebar(w).props('current')).toBe('you-issues')
    await router.push('/_/pulls')
    await flushPromises()
    expect([list().props('kind'), list().props('total')]).toEqual(['pulls', 0])
    expect(sidebar(w).props('current')).toBe('you-pulls')
  })
})
