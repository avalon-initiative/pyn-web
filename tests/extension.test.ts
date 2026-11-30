import { flushPromises } from '@vue/test-utils'
import { createMemoryHistory } from 'vue-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, inject } from 'vue'
import { createPynApp, EXTENSION_PREFIX, PUBLIC_PAGE_NAMES, sessionKey } from '../src/index'
import type { PynExtension } from '../src/index'

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

// A signed-in session for alice, a non-admin.
const signedIn = (url: string) => {
  if (url === '/v1/session') return reply(200, { user: 'alice', csrf_token: 'c' })
  if (url === '/v1/me') return reply(200, { user: 'alice', admin: false })
  if (url === '/v1/setup') return reply(200, { initialised: true })
  if (url === '/v1/repos' || url === '/v1/orgs') return reply(200, [])
  return reply(404, { code: 'not_found', message: 'x' })
}

const Sample = defineComponent({
  setup() {
    const session = inject(sessionKey)
    return () => h('section', { id: 'sample' }, `hello ${session?.user.value}`)
  },
})

// No session, on a server that refuses signed-out reads.
const signedOut = (url: string) => {
  if (url === '/v1/setup') return reply(200, { initialised: true, access_mode: 'private' })
  if (url === '/v1/registration') return reply(200, { registration: 'closed' })
  if (url === '/v1/sign-in-options') return reply(200, { password: true })
  return reply(401, { code: 'unauthenticated', message: 'x' })
}

async function open(path: string, ext?: PynExtension, server = signedIn) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => Promise.resolve(server(url))),
  )
  const history = createMemoryHistory()
  history.replace(path)
  const el = document.createElement('div')
  document.body.append(el)
  const app = createPynApp(ext, history)
  app.mount(el)
  await flushPromises()
  await flushPromises()
  return { el, app, path: () => history.location }
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('createPynApp', () => {
  it('renders the standard shell with nothing registered', async () => {
    const { el } = await open('/')
    expect(el.querySelector('[aria-label="Open navigation"]')).not.toBeNull()
    expect(el.querySelector('#pyn-main')).not.toBeNull()
    expect(el.textContent).not.toContain('Reports')
    expect(el.querySelector('#sample')).toBeNull()
  })

  it('renders a registered route inside the shell, with the session injected', async () => {
    const { el } = await open(`${EXTENSION_PREFIX}/sample`, {
      routes: [{ path: `${EXTENSION_PREFIX}/sample`, name: 'sample', component: Sample }],
    })
    expect(el.querySelector('#sample')?.textContent).toBe('hello alice')
  })

  it('lists a nav entry and an account-menu entry in the account menu, and runs a menu button', async () => {
    const onSelect = vi.fn()
    const { el } = await open('/', {
      navItems: [{ id: 'reports', label: 'Reports', href: `${EXTENSION_PREFIX}/reports` }],
      accountMenuItems: [
        { id: 'usage', label: 'Usage report', href: `${EXTENSION_PREFIX}/usage` },
        { id: 'help', label: 'Get help', onSelect },
      ],
    })
    el.querySelector<HTMLElement>('[aria-label="Account menu"]')!.click()
    await flushPromises()
    expect(el.querySelector(`a[href="${EXTENSION_PREFIX}/reports"]`)?.textContent).toBe('Reports')
    expect(el.querySelector(`a[href="${EXTENSION_PREFIX}/usage"]`)?.textContent).toBe(
      'Usage report',
    )
    const help = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Get help')!
    help.click()
    expect(onSelect).toHaveBeenCalledOnce()
  })
})

describe('signed-out extension pages', () => {
  const Home = defineComponent({ setup: () => () => h('section', { id: 'home' }, 'welcome') })
  const Pricing = defineComponent({ setup: () => () => h('section', { id: 'pricing' }, 'details') })

  it('shows the home page at / to signed-out visitors, in the signed-out shell', async () => {
    const { el, path } = await open('/', { home: Home }, signedOut)
    expect(path()).toBe('/')
    expect(el.querySelector('#home')?.textContent).toBe('welcome')
    expect(el.querySelector('[data-sign-in]')?.getAttribute('href')).toBe('/login')
  })

  it('keeps the dashboard at / for a signed-in visitor', async () => {
    const { el } = await open('/', { home: Home })
    expect(el.querySelector('#home')).toBeNull()
    expect(el.querySelector('[aria-label="Account menu"]')).not.toBeNull()
  })

  it('sends signed-out / to sign-in without a home page', async () => {
    const { el, path } = await open('/', {}, signedOut)
    expect(path()).toBe('/login')
    expect(el.querySelector('input[autocomplete="username"]')).not.toBeNull()
  })

  it('serves a public page signed out, even on a private server, and signed in', async () => {
    const out = await open('/pricing', { publicPages: { pricing: Pricing } }, signedOut)
    expect(out.path()).toBe('/pricing')
    expect(out.el.querySelector('#pricing')?.textContent).toBe('details')
    expect(out.el.querySelector('[data-sign-in]')?.getAttribute('href')).toBe(
      '/login?return_to=%2Fpricing',
    )
    document.body.innerHTML = ''
    const inside = await open('/pricing', { publicPages: { pricing: Pricing } })
    expect(inside.el.querySelector('#pricing')).not.toBeNull()
    expect(inside.el.querySelector('[aria-label="Account menu"]')).not.toBeNull()
  })

  it('accepts only reserved names the app and server leave free', () => {
    expect(PUBLIC_PAGE_NAMES).toContain('pricing')
    expect(PUBLIC_PAGE_NAMES).toContain('about')
    for (const name of [
      'contact',
      'enterprise',
      'features',
      'privacy',
      'security',
      'status',
      'terms',
    ])
      expect(PUBLIC_PAGE_NAMES).toContain(name)
    for (const name of PUBLIC_PAGE_NAMES)
      expect(() => createPynApp({ publicPages: { [name]: Pricing } })).not.toThrow()
    for (const name of ['alice', 'login', 'signup', 'v1', 'healthz', '_', 'pricing/x', ''])
      expect(() => createPynApp({ publicPages: { [name]: Pricing } }), name).toThrow(
        /must be one of/,
      )
  })

  it('shows signed-out nav links in the top bar, only while signed out', async () => {
    const signedOutNav = [{ id: 'pricing', label: 'Pricing', href: '/pricing' }]
    const out = await open('/', { home: Home, signedOutNav }, signedOut)
    expect(out.el.querySelector('a[href="/pricing"]')?.textContent).toBe('Pricing')
    document.body.innerHTML = ''
    const inside = await open('/', { signedOutNav })
    expect(inside.el.querySelector('a[href="/pricing"]')).toBeNull()
  })

  it('checks signed-out nav entries', () => {
    expect(() =>
      createPynApp({ signedOutNav: [{ id: 'x', label: 'X', href: 'https://example.com' }] }),
    ).toThrow(/internal/)
    for (const id of ['sign-up', 'explore', 'home'])
      expect(() => createPynApp({ signedOutNav: [{ id, label: 'X', href: '/x' }] }), id).toThrow(
        /already used/,
      )
    expect(() =>
      createPynApp({
        signedOutNav: [
          { id: 'a', label: 'A', href: '/a' },
          { id: 'a', label: 'B', href: '/b' },
        ],
      }),
    ).toThrow(/already used/)
    expect(() =>
      createPynApp({
        navItems: [{ id: 'pricing', label: 'Pricing', href: '/pricing' }],
        signedOutNav: [{ id: 'pricing', label: 'Pricing', href: '/pricing' }],
      }),
    ).not.toThrow()
  })

  it('refuses an extra route that reuses a public page name', () => {
    expect(() =>
      createPynApp({
        publicPages: { pricing: Pricing },
        routes: [{ path: `${EXTENSION_PREFIX}/p`, name: 'page-pricing', component: Pricing }],
      }),
    ).toThrow(/already used/)
  })
})

describe('extension validation', () => {
  const route = (path: string, name?: string) => ({ path, name, component: Sample })

  it('rejects a route outside the reserved prefix', () => {
    for (const path of [
      '/reports',
      '/alice/reports',
      '/_/reports',
      `${EXTENSION_PREFIX}x`,
      '/:owner/x',
    ])
      expect(() => createPynApp({ routes: [route(path)] })).toThrow(/must be under/)
  })

  it('accepts the prefix itself and anything below it', () => {
    expect(() =>
      createPynApp({ routes: [route(EXTENSION_PREFIX), route(`${EXTENSION_PREFIX}/a/:id`)] }),
    ).not.toThrow()
  })

  it('rejects aliases, taken route names and taken entry ids', () => {
    expect(() =>
      createPynApp({ routes: [{ ...route(`${EXTENSION_PREFIX}/a`), alias: '/a' }] }),
    ).toThrow(/alias/)
    expect(() => createPynApp({ routes: [route(`${EXTENSION_PREFIX}/a`, 'files')] })).toThrow(
      /already used/,
    )
    expect(() => createPynApp({ navItems: [{ id: 'home', label: 'H', href: '/x' }] })).toThrow(
      /already used/,
    )
    expect(() =>
      createPynApp({ accountMenuItems: [{ id: 'webhooks', label: 'W', href: '/x' }] }),
    ).toThrow(/already used/)
  })

  it('rejects an external href', () => {
    expect(() =>
      createPynApp({ navItems: [{ id: 'x', label: 'X', href: 'https://example.com' }] }),
    ).toThrow(/internal/)
    expect(() =>
      createPynApp({ accountMenuItems: [{ id: 'x', label: 'X', href: '//example.com' }] }),
    ).toThrow(/internal/)
  })
})
