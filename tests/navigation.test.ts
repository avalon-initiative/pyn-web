import {
  PynContextSidebar,
  PynGlobalRail,
  PynRepoShell,
  PynShell,
} from '@avalon-initiative/pyn-common-ui'
import type { NavGroup } from '@avalon-initiative/pyn-common-ui'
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

function stubServer(opts: { user?: string; role?: string | null; permissions?: string[] }) {
  const { user = 'bob', role = null, permissions = ['read', 'edit_policy'] } = opts
  const org = { name: 'acme', role, created_at: '2026-10-01T09:00:00Z' }
  stubFetch((url: string) => {
    const [path] = url.split('?')
    if (path === '/v1/session')
      return user
        ? json({ user, csrf_token: 't', expires_at: '2030-01-01T00:00:00Z' })
        : json({ code: 'unauthorized' }, 401)
    if (path === '/v1/setup') return json({ initialised: true })
    if (path === '/v1/me') return json({ user, admin: false })
    if (path === '/v1/server') return json({ version: '0', revision: 'x' })
    if (path === '/v1/repos') return json({ repos: [repo], next_after: null })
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
const rail = (w: W) => w.findComponent(PynGlobalRail)
const groups = (w: W) =>
  (sidebar(w).props('groups') as NavGroup[]).map((g) => [g.heading, g.items.map((i) => i.label)])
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
  it('shows the rail and the repository sidebar', async () => {
    const { w } = await open('/acme/game')
    expect(rail(w).props('current')).toBe('repos')
    expect(groups(w)).toEqual([
      [undefined, ['Code']],
      [translate('appNav.workHeading'), ['Issues', 'Milestones', 'Boards']],
      ['Build', ['Pipelines']],
      ['Understand', ['Insights', 'Policy']],
      ['Manage', ['Settings']],
    ])
  })

  it('keeps the tabs to the code pages', async () => {
    const { w, router } = await open('/acme/game')
    expect(tabs(w)).toEqual(['Code', 'Pull requests', 'Locks', 'Branches', 'History'])
    for (const path of ['issues', 'milestones', 'insights', 'settings/labels']) {
      await router.push(`/acme/game/${path}`)
      await flushPromises()
      expect(tabs(w), path).toBeUndefined()
    }
  })

  it('replaces the sidebar with the settings, with a way back', async () => {
    const { w } = await open('/acme/game/settings/labels')
    expect(sidebar(w).props('back')).toEqual({ href: '/acme/game', label: 'Back to repository' })
    expect(sidebar(w).find('a[aria-current="page"]').text()).toBe('Labels')
  })

  it('gives a signed-out visitor the sidebar without the personal pages', async () => {
    const { w } = await open('/acme/game', { user: '', permissions: ['read'] })
    expect(sidebar(w).exists()).toBe(true)
    expect(w.find('a[href="/_/locks"]').exists()).toBe(false)
  })
})

describe('organization navigation', () => {
  it('has one sidebar with the personal pages on top', async () => {
    const { w } = await open('/acme', { role: 'owner' })
    expect(w.findComponent(PynShell).props('railWhenCollapsed')).toBe(true)
    expect(rail(w).exists()).toBe(false)
    expect(groups(w).map(([heading]) => heading)).toEqual([
      undefined,
      'acme',
      translate('appNav.workHeading'),
      'People',
      'Manage',
    ])
    expect(groups(w)[0]![1]).toEqual(['Home', 'My locks'])
  })

  it('offers no management to a member', async () => {
    const { w } = await open('/acme', { role: 'member' })
    expect(groups(w).map(([heading]) => heading)).not.toContain('Manage')
  })
})

describe('home and collapsing', () => {
  it('lists the destinations and the repositories, with no rail', async () => {
    const { w } = await open('/')
    expect(groups(w)).toEqual([
      [undefined, ['Home', 'My locks']],
      ['Browse', ['Repositories', 'Organizations', 'Explore']],
      ['Recent repositories', ['acme/game']],
    ])
    expect(rail(w).exists()).toBe(false)
  })

  it('remembers a collapsed sidebar and folds it into the rail', async () => {
    const first = await open('/')
    await first.w.find('[data-collapse]').trigger('click')
    expect(sidebar(first.w).exists()).toBe(false)
    expect(rail(first.w).exists()).toBe(true)
    first.w.unmount()
    const { w } = await open('/acme/game')
    expect(sidebar(w).exists()).toBe(false)
    await w.find('[data-expand]').trigger('click')
    expect(sidebar(w).exists()).toBe(true)
  })
})
