import { PynShell, PynTopBar } from '@avalon-initiative/pyn-common-ui'
import { flushPromises } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSessionData } from '../src/state/session-data.state'
import { refreshTopBar, resetTopBar, topBarOwners } from '../src/state/top-bar.state'
import { invitations, orgs } from './fixtures/org-data'
import { sampleRepos } from './fixtures/shell-data'
import { json, stubFetch } from './helpers/http'
import { mountApp } from './helpers/app'

const soon = () => new Date(Date.now() + 20 * 60_000).toISOString()
const later = () => new Date(Date.now() + 8 * 3_600_000).toISOString()
const lock = (path: string, expires_at: string) => ({
  owner: 'alice',
  name: 'game',
  path,
  acquired_at: '2026-11-01T00:00:00Z',
  expires_at,
})
const notice = { id: 'n1', kind: 'x', detail: 'd', created_at: '2026-11-01T00:00:00Z' }

let locks: unknown[] = []
let pending: unknown[] = []
let notices: unknown[] = []
let found: unknown[] = []
let signedIn = true
let broken = false
let calls: string[] = []

function server(url: string) {
  if (url === '/v1/session')
    return signedIn
      ? json({ user: 'alice', csrf_token: 'c' })
      : json({ code: 'x', message: 'x' }, 401)
  if (url === '/v1/me') return json({ user: 'alice', admin: false })
  if (url === '/v1/setup') return json({ initialised: true })
  if (url === '/v1/repos') return json({ repos: sampleRepos, next_after: null })
  if (url === '/v1/me/orgs') return json(orgs)
  if (url === '/v1/me/access-sessions') return json([])
  if (
    ['/v1/me/locks', '/v1/me/locks/summary', '/v1/me/invitations', '/v1/me/notices'].includes(
      url,
    ) &&
    broken
  )
    return json({ code: 'internal', message: 'x' }, 500)
  if (url.startsWith('/v1/users?')) return json({ people: found, next_after: null })
  if (url === '/v1/me/locks') return json({ locks: locks, next_after: null })
  if (url === '/v1/me/locks/summary')
    return json({
      held: locks.length,
      expiring_within_hour: locks.filter(
        (l) => Date.parse((l as { expires_at: string }).expires_at) - Date.now() < 3_600_000,
      ).length,
    })
  if (url === '/v1/me/invitations') return json(pending)
  if (url === '/v1/me/notices') return json(notices)
  if (url.endsWith('/release')) {
    locks = []
    return new Response(null, { status: 204 })
  }
  if (url.startsWith('/v1/me/notices/') && !url.endsWith('/notices/')) {
    notices = []
    return new Response(null, { status: 204 })
  }
  if (url.endsWith('/decline')) return new Response(null, { status: 204 })
  if (url.endsWith('/accept')) {
    pending = []
    return json(orgs[0])
  }
  return json({ code: 'not_found', message: 'x' }, 404)
}

let apps: VueWrapper[] = []

beforeEach(() => {
  locks = []
  pending = []
  notices = []
  found = []
  signedIn = true
  broken = false
  calls = []
  clearSessionData()
  resetTopBar()
  stubFetch((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    calls.push(`${method} ${url}`)
    return Promise.resolve(server(url))
  })
})
afterEach(() => {
  apps.forEach((a) => a.unmount())
  apps = []
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

async function openApp(path = '/') {
  const { w, router } = await mountApp(path, document.body)
  apps.push(w as unknown as VueWrapper)
  await flushPromises()
  return { w, router }
}

describe('top bar data', () => {
  it('feeds the owners, counts and extra destinations', async () => {
    locks = [lock('a.bin', soon()), lock('b.bin', later())]
    pending = invitations
    notices = [notice]
    const { w } = await openApp()
    const bar = w.findComponent(PynTopBar)
    expect(bar.props('owners')).toEqual(
      topBarOwners(
        'alice',
        [...orgs].sort((a, b) => a.name.localeCompare(b.name)),
      ),
    )
    expect(bar.props('locksHeld')).toBe(2)
    expect(bar.props('locksExpiring')).toBe(true)
    expect(bar.props('notificationEntries')).toHaveLength(invitations.length + 1)
    expect(bar.props('repos')).toEqual(sampleRepos.map((r) => `${r.owner}/${r.name}`))
    expect(bar.find('[data-locks]').text()).toContain('2')
    expect(bar.find('[data-bell] [data-badge]').text()).toBe(String(invitations.length + 1))
    expect(bar.find('[data-locks] span:not([aria-hidden])').text()).toMatch(/expir/i)
  })

  it('is not expiring when every lease has over an hour left, and hides empty counts', async () => {
    locks = [lock('a.bin', later())]
    const { w } = await openApp()
    const bar = w.findComponent(PynTopBar)
    expect(bar.props('locksExpiring')).toBe(false)
    locks = []
    await refreshTopBar()
    await flushPromises()
    expect(bar.find('[data-locks]').exists()).toBe(false)
    expect(bar.find('[data-badge]').exists()).toBe(false)
  })

  it('shows the current owner on an owner page and none elsewhere', async () => {
    const { w, router } = await openApp('/studio')
    expect(w.findComponent(PynTopBar).props('currentOwner')).toBe('studio')
    await router.push('/_/people')
    await flushPromises()
    expect(w.findComponent(PynTopBar).props('currentOwner')).toBeUndefined()
  })

  it("names a repository's own owner when someone else views it", async () => {
    const { w } = await openApp('/lv/test/history')
    const bar = w.findComponent(PynTopBar)
    expect(bar.props('currentOwner')).toBe('lv')
    expect(bar.find('[data-owner]').text()).toBe('lv')
    expect(bar.find('[data-owner]').attributes('href')).toBe('/lv')
    expect(bar.find('[data-repo]').attributes('href')).toBe('/lv/test')
  })

  it('offers Explore in the signed-in menu', async () => {
    const { w } = await openApp()
    expect(w.findComponent(PynTopBar).props('extraLinks')).toContainEqual({
      id: 'explore',
      label: 'Explore',
      href: '/_/explore',
    })
  })

  it('gives the shell the full width only on the wide routes', async () => {
    const { w, router } = await openApp('/')
    expect(w.findComponent(PynShell).props('wide')).toBe(false)
    await router.push('/acme/game/blob/a.txt')
    await flushPromises()
    expect(w.findComponent(PynShell).props('wide')).toBe(true)
    await router.push('/acme/game/settings/policy')
    await flushPromises()
    expect(w.findComponent(PynShell).props('wide')).toBe(true)
    await router.push('/_/locks')
    await flushPromises()
    expect(w.findComponent(PynShell).props('wide')).toBe(false)
  })

  it('renders no side navigation outside the dashboard and keeps old destinations reachable', async () => {
    const { w, router } = await openApp()
    for (const p of ['/_/locks', '/acme/game', '/_/orgs'])
      expect(
        await router.push(p).then(() => w.findComponent(PynShell).vm.$slots.side),
      ).toBeUndefined()
    await w.find('[aria-label^="Account menu"]').trigger('click')
    const hrefs = w.findAll('[role=menu] a').map((a) => a.attributes('href'))
    expect(hrefs).toEqual(
      expect.arrayContaining(['/_/locks', '/_/orgs', '/_/people', '/_/settings']),
    )
  })

  it('links the bell panel to invitations while some are pending', async () => {
    pending = invitations
    const { w } = await openApp()
    await w.find('button[data-bell]').trigger('click')
    expect(w.find('a[href="/_/invitations"]').exists()).toBe(true)
  })

  it('shows owner and repository on a repository page only', async () => {
    const { w, router } = await openApp('/acme/game')
    expect(w.findComponent(PynTopBar).props('repo')).toBe('game')
    await router.push('/_/people')
    await flushPromises()
    expect(w.findComponent(PynTopBar).props('repo')).toBeUndefined()
  })

  it('fetches the counts once per sign-in, not on route changes', async () => {
    const { router } = await openApp('/_/people')
    const n = () =>
      calls.filter((c) => c === 'GET /v1/me/locks/summary' || c === 'GET /v1/me/notices')
    expect(n()).toHaveLength(2)
    expect(calls).not.toContain('GET /v1/me/locks')
    await router.push('/_/people')
    await router.push('/_/orgs')
    await flushPromises()
    expect(n()).toHaveLength(2)
  })

  it('shows zero, with no error, when the fetches fail', async () => {
    broken = true
    const { w } = await openApp('/_/people')
    const bar = w.findComponent(PynTopBar)
    expect(bar.props('locksHeld')).toBe(0)
    expect(bar.props('notificationEntries')).toHaveLength(0)
    expect(bar.find('[data-locks]').exists()).toBe(false)
    expect(w.find('[role=alert]').exists()).toBe(false)
  })
})

describe('signed-out bar', () => {
  it('shows brand, search and sign in, with no counts or account menu', async () => {
    signedIn = false
    const { w } = await openApp('/_/people')
    const bar = w.findComponent(PynTopBar)
    expect(bar.props('signedOut')).toBe(true)
    expect(bar.find('a[aria-label="PYN home"] img').exists()).toBe(true)
    expect(bar.find('a[data-sign-in]').exists()).toBe(true)
    expect(bar.find('input').exists()).toBe(true)
    expect(bar.find('[aria-label^="Account menu"]').exists()).toBe(false)
    expect(w.find('header ~ aside').exists()).toBe(false)
  })
})

describe('search routing', () => {
  const searchFor = async (text: string) => {
    const { w, router } = await openApp('/_/people')
    const input = w.findComponent(PynTopBar).find('input')
    await input.setValue(text)
    await input.trigger('keydown', { key: 'Enter' })
    await input.element.closest('form')?.dispatchEvent(new Event('submit', { cancelable: true }))
    await flushPromises()
    return router
  }

  it('opens a repository named in full', async () => {
    const router = await searchFor('alice/core-engine')
    expect(router.currentRoute.value.path).toBe('/alice/core-engine')
  })

  it('opens the command palette for other text, leaving the route alone', async () => {
    const router = await searchFor('zzz')
    expect(router.currentRoute.value.path).toBe('/_/people')
    expect(router.currentRoute.value.query.q).toBeUndefined()
    expect(document.querySelector('[role=dialog][aria-label="Command palette"]')).not.toBeNull()
  })
})

describe('count refresh', () => {
  it('drops the lock count after a release', async () => {
    locks = [lock('a.bin', later())]
    const { w } = await openApp('/_/locks')
    const bar = w.findComponent(PynTopBar)
    expect(bar.props('locksHeld')).toBe(1)
    const release = w.findAll('button').find((b) => /^release$/i.test(b.text().trim()))!
    await release.trigger('click')
    await flushPromises()
    expect(bar.props('locksHeld')).toBe(0)
  })

  it('drops the notification count after an invitation is accepted', async () => {
    pending = invitations
    const { w } = await openApp('/_/invitations')
    const bar = w.findComponent(PynTopBar)
    expect(bar.props('notificationEntries')).toHaveLength(invitations.length)
    const accept = w.findAll('button').find((b) => /accept/i.test(b.text()))!
    await accept.trigger('click')
    await flushPromises()
    expect(bar.props('notificationEntries')).toHaveLength(0)
  })

  describe('bell entries', () => {
    const bellOf = (w: VueWrapper) => w.findComponent(PynTopBar)

    it('lists notices and invitations with stable ids and links', async () => {
      pending = invitations
      notices = [{ ...notice, kind: 'two_factor_reset', detail: 'Your second factors were reset.' }]
      const { w } = await openApp()
      const entries = bellOf(w as unknown as VueWrapper).props('notificationEntries')!
      expect(entries.map((e) => e.id).sort()).toEqual(
        ['invitation:modding-club', 'invitation:studio', 'notice:n1'].sort(),
      )
      const n = entries.find((e) => e.id === 'notice:n1')!
      expect(n).toMatchObject({
        kind: 'notice',
        title: 'Your second factors were reset.',
        href: '/_/settings/security',
        busy: false,
      })
      const i = entries.find((e) => e.id === 'invitation:studio')!
      expect(i).toMatchObject({
        kind: 'invitation',
        href: '/_/invitations',
        at: invitations[0].created_at,
      })
      expect(i.title).toContain('studio')
    })

    it('dismisses a notice through the API and drops it', async () => {
      notices = [notice]
      const { w } = await openApp()
      bellOf(w as unknown as VueWrapper).vm.$emit('dismissNotification', 'notice:n1')
      await flushPromises()
      expect(calls).toContain('DELETE /v1/me/notices/n1')
      expect(bellOf(w as unknown as VueWrapper).props('notificationEntries')).toHaveLength(0)
    })

    it('accepts an invitation and opens the organization', async () => {
      pending = invitations
      const { w, router } = await openApp()
      bellOf(w as unknown as VueWrapper).vm.$emit('acceptNotification', 'invitation:studio')
      await flushPromises()
      expect(calls).toContain('POST /v1/me/invitations/studio/accept')
      expect(router.currentRoute.value.path).toBe('/studio')
      expect(bellOf(w as unknown as VueWrapper).props('notificationEntries')).toHaveLength(0)
    })

    it('declines an invitation through the API', async () => {
      pending = invitations
      const { w } = await openApp()
      bellOf(w as unknown as VueWrapper).vm.$emit('declineNotification', 'invitation:studio')
      await flushPromises()
      expect(calls).toContain('POST /v1/me/invitations/studio/decline')
    })
  })

  describe('search results', () => {
    it('shows local matches at once and people from the server after a pause', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      try {
        found = [{ identity: { user: 'sam', display_name: 'Sam Doe' } }]
        const { w } = await openApp()
        const bar = w.findComponent(PynTopBar)
        const first = sampleRepos[0]
        bar.vm.$emit('input', first.name.slice(0, 3))
        await flushPromises()
        const local = bar.props('searchResults')!
        expect(
          local.some((r) => r.kind === 'repository' && r.label === `${first.owner}/${first.name}`),
        ).toBe(true)
        expect(local.some((r) => r.id === 'owner:sam')).toBe(false)
        bar.vm.$emit('input', 'sam')
        await vi.advanceTimersByTimeAsync(300)
        await flushPromises()
        expect(calls).toContain('GET /v1/users?q=sam&limit=5')
        expect(bar.props('searchResults')).toContainEqual({
          id: 'owner:sam',
          kind: 'owner',
          label: 'sam',
          href: '/sam',
          hint: 'Sam Doe',
          avatarUrl: undefined,
        })
        bar.vm.$emit('input', '')
        await flushPromises()
        expect(bar.props('searchResults')).toEqual([])
      } finally {
        vi.useRealTimers()
      }
    })

    it('is busy from the keystroke until the people answer', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      try {
        found = []
        const { w } = await openApp()
        const bar = w.findComponent(PynTopBar)
        bar.vm.$emit('input', 'sam')
        await flushPromises()
        expect(bar.props('searchBusy')).toBe(true)
        await vi.advanceTimersByTimeAsync(300)
        await flushPromises()
        expect(bar.props('searchBusy')).toBe(false)
        bar.vm.$emit('input', 'sa')
        await flushPromises()
        bar.vm.$emit('input', '')
        await flushPromises()
        expect(bar.props('searchBusy')).toBe(false)
      } finally {
        vi.useRealTimers()
      }
    })
  })
})
