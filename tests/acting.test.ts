import {
  PynAccessSessionEnded,
  PynActingAsBanner,
  PynSideRail,
  PynSignIn,
  PynTopBar,
  PynViewNotice,
} from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import {
  ACCESS_CHANNEL,
  accessEnded,
  acting,
  clearActing,
  closedToSession,
} from '../src/state/acting.state'
import { csrfHeaders, setAccessToken, setCsrfToken } from '../src/state/csrf.state'
import { pageItems } from '../src/state/palette.state'
import { sessionPermissions } from '../src/state/repo-access.state'
import { clearSessionData } from '../src/state/session-data.state'
import { reloadAt } from '../src/state/sign-out.state'

vi.mock('../src/state/sign-out.state', async (orig) => ({
  ...(await orig<typeof import('../src/state/sign-out.state')>()),
  reloadAt: vi.fn(),
}))

const held = {
  id: 's1',
  admin: 'root',
  reason: 'support_request',
  notes: null,
  started_at: new Date().toISOString(),
  expires_at: new Date(Date.now() + 3_600_000).toISOString(),
  csrf_token: 'pyna_access',
}

type Server = { me: () => Response; leave: () => Response }
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const refused = (code: string) => json({ code, message: code }, 403)
const none = () => new Response(null, { status: 204 })

let calls: { line: string; token: string | null }[] = []
const server: Server = { me: () => json({}), leave: none }
const asBob = () => json({ user: 'bob', admin: false, access_session: held })
const asRoot = () => json({ user: 'root', admin: true })

function respond(line: string): Response {
  if (line === 'GET /v1/me') return server.me()
  if (line === 'DELETE /v1/session/access') return server.leave()
  if (line === 'DELETE /v1/session') return none()
  if (line === 'GET /v1/session') return json({ user: 'root', csrf_token: 'web' })
  if (line === 'GET /v1/setup') return json({ initialised: true })
  if (line === 'GET /v1/repos') return json([])
  return json({ code: 'not_found', message: 'x' }, 404)
}

let wrappers: { unmount: () => void }[] = []

async function open(path = '/') {
  const router = makeRouter(createMemoryHistory())
  await router.push(path)
  await router.isReady()
  const { default: App } = await import('../src/App.vue')
  const w = mount(App, { global: { plugins: [router] } })
  wrappers.push(w)
  await flushPromises()
  return w
}

const lines = () => calls.map((c) => c.line)
const sent = (line: string) => calls.filter((c) => c.line === line).map((c) => c.token)
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

beforeEach(() => {
  calls = []
  server.me = asBob
  server.leave = none
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const line = `${init?.method ?? 'GET'} ${url.split('?')[0]}`
      calls.push({ line, token: new Headers(init?.headers).get('X-Pyn-CSRF') })
      return Promise.resolve(respond(line))
    }),
  )
})
afterEach(() => {
  wrappers.forEach((w) => w.unmount())
  wrappers = []
  clearActing()
  clearSessionData()
  setCsrfToken('')
  vi.mocked(reloadAt).mockClear()
  vi.unstubAllGlobals()
})

describe('CSRF header', () => {
  afterEach(() => setAccessToken(''))

  it('sends the access token on reads and writes, and the web token only to give access up', () => {
    setCsrfToken('web')
    expect(csrfHeaders('GET', '/v1/repos')).toEqual({})
    setAccessToken('pyna_access')
    for (const verb of ['GET', 'POST', 'DELETE'])
      expect(csrfHeaders(verb, '/v1/repos')).toEqual({ 'X-Pyn-CSRF': 'pyna_access' })
    for (const path of ['/v1/session', '/v1/session/access'])
      expect(csrfHeaders('DELETE', path)).toEqual({ 'X-Pyn-CSRF': 'web' })
    setAccessToken('')
    expect(csrfHeaders('GET', '/v1/repos')).toEqual({})
    expect(csrfHeaders('POST', '/v1/repos')).toEqual({ 'X-Pyn-CSRF': 'web' })
  })
})

describe('acting as an account', () => {
  it('adopts the session from /v1/me and shows the account with the banner', async () => {
    const w = await open()
    const banner = w.findComponent(PynActingAsBanner)
    expect(banner.props('user')).toBe('bob')
    expect(banner.props('session')).toMatchObject({ id: 's1', admin: 'root' })
    const bar = w.findComponent(PynTopBar)
    expect(bar.props()).toMatchObject({ user: 'bob', hideSettings: true, admin: false })
    expect(bar.props('extraAccount')?.map((i) => i.id)).toEqual(['my-locks'])
    expect(w.findComponent(PynSideRail).props('hideAccount')).toBe(true)
    expect(sent('GET /v1/repos').every((t) => t === 'pyna_access')).toBe(true)
  })

  it('skips every call the server refuses to a session', async () => {
    await open()
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    for (const refusedRoute of [
      'GET /v1/account/deletion',
      'GET /v1/me/two-factor',
      'GET /v1/me/access-sessions',
      'GET /v1/me/notices',
      'GET /v1/me/invitations',
      'GET /v1/me/orgs',
      'GET /v1/me/preferences',
    ])
      expect(lines()).not.toContain(refusedRoute)
  })

  it.each([
    '/_/settings/security',
    '/_/new',
    '/_/new-org',
    '/_/orgs',
    '/_/admin/accounts',
    '/_/watching',
    '/studio/-/settings',
    '/alice/game/fork',
    '/alice/game/settings/members',
  ])('does not open %s', async (path) => {
    const w = await open(path)
    expect(w.findAllComponents(PynViewNotice).map((n) => n.props('title'))).toContain(
      'Not available in an access session',
    )
    expect(lines().filter((l) => l.startsWith('GET /v1/admin'))).toEqual([])
  })

  it('leaves repository pages open and withholds access and administration writes', async () => {
    const router = makeRouter(createMemoryHistory())
    for (const path of ['/', '/alice/game', '/alice/game/locks', '/alice/game/settings/policy'])
      expect(closedToSession(router.resolve(path))).toBe(false)
    await open()
    expect(sessionPermissions(['read', 'manage_users', 'manage_roles', 'lock'])).toEqual([
      'read',
      'lock',
    ])
    expect(pageItems(false).map((i) => i.id)).toEqual(['dashboard', 'my-locks'])
  })

  it('ends from the banner with the web token, then reloads and keeps the token until then', async () => {
    const w = await open()
    w.findComponent(PynActingAsBanner).vm.$emit('end')
    await flushPromises()
    expect(sent('DELETE /v1/session/access')).toEqual(['web'])
    expect(reloadAt).toHaveBeenCalledWith('/_/admin/access-sessions')
    expect(csrfHeaders('GET')).toEqual({ 'X-Pyn-CSRF': 'pyna_access' })
    // The reload has not happened yet: a refused background read is not the session running out.
    server.me = () => refused('access_session_ended')
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(w.findComponent(PynAccessSessionEnded).exists()).toBe(false)
  })

  it('keeps the session and says why when leaving fails', async () => {
    server.leave = () => json({ code: 'x', message: 'no luck' }, 500)
    const w = await open()
    w.findComponent(PynActingAsBanner).vm.$emit('end')
    await flushPromises()
    expect(w.findComponent(PynActingAsBanner).props()).toMatchObject({
      error: 'no luck',
      busy: false,
    })
    expect(reloadAt).not.toHaveBeenCalled()
  })

  it('signs out with the web token', async () => {
    const w = await open()
    w.findComponent(PynTopBar).vm.$emit('sign-out')
    await flushPromises()
    expect(sent('DELETE /v1/session')).toEqual(['web'])
    expect(acting.value).toBeNull()
  })
})

describe('an access session that is over', () => {
  const returns = async (w: Awaited<ReturnType<typeof open>>) => {
    const ended = w.findComponent(PynAccessSessionEnded)
    expect(ended.exists()).toBe(true)
    expect(w.findComponent(PynTopBar).exists()).toBe(false)
    ended.vm.$emit('leave')
    await flushPromises()
    expect(sent('DELETE /v1/session/access')).toEqual(['web'])
    expect(reloadAt).toHaveBeenCalled()
    return ended
  }

  it('is shown at start, and leaving reloads', async () => {
    server.me = () => refused('access_session_ended')
    await returns(await open())
  })

  it('replaces the page when a request is refused mid-session', async () => {
    const w = await open()
    server.me = () => refused('access_session_ended')
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect((await returns(w)).props('user')).toBe('bob')
  })

  it('is shown when the banner runs out of time', async () => {
    const w = await open()
    w.findComponent(PynActingAsBanner).vm.$emit('expired')
    await flushPromises()
    expect(accessEnded.value).toBe(true)
    await returns(w)
  })

  it('is offered when the held session cannot even be read', async () => {
    server.me = () => refused('account_disabled')
    const fetch = vi.mocked(globalThis.fetch)
    const base = fetch.getMockImplementation()!
    fetch.mockImplementation((url, init) =>
      String(url) === '/v1/account/deletion'
        ? Promise.resolve(refused('access_session_not_allowed'))
        : base(url, init),
    )
    await returns(await open())
  })
})

describe('several tabs', () => {
  it('reloads when another tab starts or leaves a session', async () => {
    server.me = asRoot
    await open()
    const other = new BroadcastChannel(ACCESS_CHANNEL)
    other.postMessage('changed')
    await settle()
    other.close()
    expect(reloadAt).toHaveBeenCalledWith(window.location.href)
  })

  it('announces its own leaving to the others', async () => {
    const w = await open()
    const heard = vi.fn()
    const other = new BroadcastChannel(ACCESS_CHANNEL)
    other.onmessage = heard
    w.findComponent(PynActingAsBanner).vm.$emit('end')
    await flushPromises()
    await settle()
    other.close()
    expect(heard).toHaveBeenCalledTimes(1)
  })

  const refocus = async () => {
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 60_000)
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    vi.mocked(Date.now).mockRestore()
  }

  it.each([
    ['another account', () => json({ user: 'wendy', admin: false })],
    ['no session', () => json({ code: 'unauthenticated', message: 'x' }, 401)],
  ])('reloads a tab that finds %s', async (_, me) => {
    server.me = asRoot
    await open()
    server.me = me
    await refocus()
    expect(reloadAt).toHaveBeenCalledWith(window.location.href)
  })

  it('stays when the server cannot say who is signed in', async () => {
    server.me = asRoot
    await open()
    server.me = () => json({ code: 'internal', message: 'x' }, 500)
    await refocus()
    expect(reloadAt).not.toHaveBeenCalled()
  })

  const listen = () => {
    const heard = vi.fn()
    const other = new BroadcastChannel(ACCESS_CHANNEL)
    other.onmessage = heard
    return { heard, other }
  }

  it('announces signing out of its own account', async () => {
    server.me = asRoot
    const w = await open()
    const { heard, other } = listen()
    w.findComponent(PynTopBar).vm.$emit('sign-out')
    await flushPromises()
    await settle()
    other.close()
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('announces signing in, but not restoring a session at start', async () => {
    server.me = asRoot
    const restored = listen()
    await open()
    await settle()
    restored.other.close()
    expect(restored.heard).not.toHaveBeenCalled()

    const fetch = vi.mocked(globalThis.fetch)
    const base = fetch.getMockImplementation()!
    fetch.mockImplementation((url, init) => {
      if (String(url) !== '/v1/session') return base(url, init)
      return Promise.resolve(
        init?.method === 'POST'
          ? json({ user: 'root', csrf_token: 'web' })
          : json({ code: 'unauthenticated', message: 'x' }, 401),
      )
    })
    const w = await open('/login')
    const { heard, other } = listen()
    w.findComponent(PynSignIn).vm.$emit('signIn', { username: 'root', password: 'pw' })
    await flushPromises()
    await settle()
    other.close()
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('reloads a tab that finds a session it does not show', async () => {
    server.me = asRoot
    await open()
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(reloadAt).not.toHaveBeenCalled()
    server.me = asBob
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000)
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    vi.mocked(Date.now).mockRestore()
    expect(reloadAt).toHaveBeenCalled()
  })
})
