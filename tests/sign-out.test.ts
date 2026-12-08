import { PynSessionList, PynTopBar, PynViewError } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { clearPrivateStorage } from '../src/state/sign-out.state'

const reloadAt = vi.hoisted(() => vi.fn())
vi.mock('../src/state/sign-out.state', async (orig) => ({
  ...(await orig<typeof import('../src/state/sign-out.state')>()),
  reloadAt,
}))

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
let calls: string[] = []
let signOutStatus = 204
let sessionStatus = 200
let refuseWrites = false

const server = (url: string, method: string) => {
  if (url === '/v1/session' && method === 'DELETE' && signOutStatus !== 204)
    return json({ code: 'internal', message: 'The server could not do that.' }, signOutStatus)
  if (url === '/v1/session' && method === 'GET' && sessionStatus !== 200)
    return json({ code: 'x', message: 'x' }, sessionStatus)
  if (refuseWrites && method !== 'GET') return json({ code: 'unauthorized', message: 'x' }, 401)
  if (url === '/v1/session' && method === 'GET') return json({ user: 'alice', csrf_token: 'c' })
  if (url === '/v1/me') return json({ user: 'alice', admin: false })
  if (url === '/v1/setup') return json({ initialised: true })
  if (method !== 'GET') return new Response(null, { status: 204 })
  if (url === '/v1/me/two-factor') return json({ code: 'not_found', message: 'x' }, 404)
  if (url.startsWith('/v1/me/') || url === '/v1/repos') return json([])
  return json({ code: 'not_found', message: 'x' }, 404)
}

const seed = {
  'pyn.recent.alice':
    '[{"label":"acme/secret: infra/prod.env","href":"/acme/secret","kind":"file"}]',
  'pyn.recent.bob': '[]',
  'pyn.pull-viewed.acme/secret#3': '{"infra/prod.env":"abc"}',
  'pyn.remembered-user': 'alice',
  'pyn.diff-layout': 'split',
  'pyn-theme': 'dark',
}

beforeEach(() => {
  calls = []
  signOutStatus = 204
  sessionStatus = 200
  refuseWrites = false
  localStorage.clear()
  for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v)
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      calls.push(`${method} ${url}`)
      return Promise.resolve(server(url, method))
    }),
  )
})
afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  reloadAt.mockReset()
  localStorage.clear()
})

const kept = () => Object.keys(seed).filter((k) => localStorage.getItem(k) !== null)

describe('clearPrivateStorage', () => {
  it('removes recent pages and viewed marks and keeps preferences and the remembered name', () => {
    clearPrivateStorage()
    expect(kept()).toEqual(['pyn.remembered-user', 'pyn.diff-layout', 'pyn-theme'])
  })
})

describe('sign-out', () => {
  it('ends the session, clears private storage and loads the sign-in page afresh', async () => {
    const router = makeRouter(createMemoryHistory())
    await router.push('/_/settings/keys')
    const { default: App } = await import('../src/App.vue')
    const w = mount(App, { attachTo: document.body, global: { plugins: [router] } })
    await flushPromises()
    await flushPromises()
    w.findComponent(PynTopBar).vm.$emit('signOut')
    await flushPromises()
    expect(calls).toContain('DELETE /v1/session')
    expect(kept()).toEqual(['pyn.remembered-user', 'pyn.diff-layout', 'pyn-theme'])
    expect(reloadAt).toHaveBeenCalledWith('/login')
    w.unmount()
  })

  it('stays signed in and says so until sign-out succeeds', async () => {
    const router = makeRouter(createMemoryHistory())
    await router.push('/_/settings/keys')
    const { default: App } = await import('../src/App.vue')
    const w = mount(App, { attachTo: document.body, global: { plugins: [router] } })
    await flushPromises()
    await flushPromises()
    signOutStatus = 500
    w.findComponent(PynTopBar).vm.$emit('signOut')
    await flushPromises()
    expect(w.findComponent(PynViewError).text()).toContain('you are still signed in')
    expect(w.findComponent(PynTopBar).exists()).toBe(true)
    expect(kept()).toEqual(Object.keys(seed))
    expect(reloadAt).not.toHaveBeenCalled()

    signOutStatus = 204
    w.findComponent(PynTopBar).vm.$emit('signOut')
    await flushPromises()
    expect(reloadAt).toHaveBeenCalledWith('/login')
    w.unmount()
  })

  it('treats a 401 from sign-out as signed out', async () => {
    const router = makeRouter(createMemoryHistory())
    await router.push('/_/settings/keys')
    const { default: App } = await import('../src/App.vue')
    const w = mount(App, { attachTo: document.body, global: { plugins: [router] } })
    await flushPromises()
    await flushPromises()
    signOutStatus = 401
    w.findComponent(PynTopBar).vm.$emit('signOut')
    await flushPromises()
    expect(reloadAt).toHaveBeenCalledWith('/login')
    w.unmount()
  })

  it('goes to sign-in the same way after signing out everywhere', async () => {
    const router = makeRouter(createMemoryHistory())
    await router.push('/_/settings/security')
    const { default: App } = await import('../src/App.vue')
    const w = mount(App, { attachTo: document.body, global: { plugins: [router] } })
    await flushPromises()
    await flushPromises()
    w.findComponent(PynSessionList).vm.$emit('end-all')
    await flushPromises()
    expect(calls).toContain('DELETE /v1/me/sessions')
    expect(kept()).toEqual(['pyn.remembered-user', 'pyn.diff-layout', 'pyn-theme'])
    expect(reloadAt).toHaveBeenCalledWith('/login')
    w.unmount()
  })
})

describe('a session that ended without signing out', () => {
  const open = async (path: string) => {
    const router = makeRouter(createMemoryHistory())
    await router.push(path)
    const { default: App } = await import('../src/App.vue')
    const w = mount(App, { attachTo: document.body, global: { plugins: [router] } })
    await flushPromises()
    await flushPromises()
    return w
  }
  const preferences = ['pyn.remembered-user', 'pyn.diff-layout', 'pyn-theme']

  it('clears private storage when a request is refused with 401', async () => {
    const w = await open('/_/settings/security')
    expect(kept()).toContain('pyn.recent.alice')
    refuseWrites = true
    w.findComponent(PynSessionList).vm.$emit('end-all')
    await flushPromises()
    expect(kept()).toEqual(preferences)
    w.unmount()
  })

  it('clears private storage when no session is restored at start', async () => {
    sessionStatus = 401
    const w = await open('/login')
    expect(kept()).toEqual(preferences)
    w.unmount()
  })

  it('keeps it when the server cannot say whether there is a session', async () => {
    sessionStatus = 500
    const w = await open('/login')
    expect(kept()).toEqual(Object.keys(seed))
    w.unmount()
  })
})
