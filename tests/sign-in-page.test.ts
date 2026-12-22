import { PynLogo, PynSignIn, PynTopBar } from '@avalon-initiative/pyn-common-ui'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import {
  openSignedOut,
  safeReturnTo,
  sessionRedirect,
  signInHref,
} from '../src/state/sign-in.state'
import type { SessionView } from '../src/state/sign-in.state'
import { reply, stubFetch } from './helpers/http'
import { mountApp } from './helpers/app'

interface Server {
  signedIn?: boolean
  access?: 'public' | 'private'
  registration?: 'open' | 'invite' | 'closed'
}

function serve(s: Server = {}) {
  let signedIn = s.signedIn ?? false
  stubFetch(async (url: string, init?: RequestInit) => {
    const line = `${init?.method ?? 'GET'} ${url.split('?')[0]}`
    if (line === 'GET /v1/setup')
      return reply(200, { initialised: true, access_mode: s.access ?? 'public' })
    if (line === 'GET /v1/registration')
      return reply(200, { registration: s.registration ?? 'closed' })
    if (line === 'GET /v1/sign-in-options') return reply(200, { password: true })
    if (line === 'POST /v1/session') {
      signedIn = true
      return reply(200, { user: 'wendy', csrf_token: 't' })
    }
    if (line === 'GET /v1/session')
      return signedIn
        ? reply(200, { user: 'wendy', csrf_token: 't' })
        : reply(401, { code: 'unauthenticated', message: 'x' })
    if (line === 'GET /v1/me') return reply(200, { id: 'a', user: 'wendy' })
    if (line === 'GET /v1/repos' || line === 'GET /v1/orgs') return reply(200, [])
    return reply(404, { code: 'not_found', message: 'x' })
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

async function open(path: string, server?: Server) {
  serve(server)
  document.title = 'PYN'
  const el = document.createElement('div')
  document.body.append(el)
  return mountApp(path, el)
}

const route = (path: string) => makeRouter(createMemoryHistory()).resolve(path)
const out: SessionView = { signedIn: false, privateServer: false, home: false, registration: false }

describe('return_to', () => {
  it('accepts same-origin paths', () => {
    for (const p of ['/', '/ann/a', '/ann/a/blob/x.txt?ref=main#L3', '/_/settings/keys'])
      expect(safeReturnTo(p), p).toBe(p)
  })

  it('refuses other origins, schemes, backslashes, control characters and the sign-in pages', () => {
    for (const p of [
      undefined,
      null,
      '',
      ['/ann'],
      'ann/a',
      ' /ann',
      '//evil.example',
      '//evil.example/path',
      '/\\evil.example',
      '\\\\evil.example',
      '/\t/evil.example',
      '/\n/evil.example',
      'https://evil.example',
      'javascript:alert(1)',
      'data:text/html,x',
      '/login',
      '/login?return_to=/x',
      '/signup',
    ])
      expect(safeReturnTo(p), String(p)).toBeNull()
  })

  it('builds the sign-in address, plain for home and for a refused path', () => {
    expect(signInHref('/')).toBe('/login')
    expect(signInHref('/ann/a?x=1')).toBe('/login?return_to=%2Fann%2Fa%3Fx%3D1')
    expect(signInHref('//evil.example')).toBe('/login')
    expect(signInHref('/_/locks', '/signup')).toBe('/signup?return_to=%2F_%2Flocks')
  })
})

describe('session redirects', () => {
  it('sends signed-out visits to account pages to sign-in, with the page to return to', () => {
    expect(sessionRedirect(route('/_/locks'), out)).toBe('/login?return_to=%2F_%2Flocks')
    expect(sessionRedirect(route('/ann/a/settings'), out)).toBe(
      '/login?return_to=%2Fann%2Fa%2Fsettings',
    )
  })

  it('sends signed-out home to sign-in unless the build has a home page', () => {
    expect(sessionRedirect(route('/'), out)).toBe('/login')
    expect(sessionRedirect(route('/'), { ...out, home: true })).toBeNull()
    expect(sessionRedirect(route('/'), { ...out, signedIn: true })).toBeNull()
  })

  it('keeps public pages on a public server only', () => {
    expect(sessionRedirect(route('/ann/a'), out)).toBeNull()
    expect(sessionRedirect(route('/ann'), out)).toBeNull()
    expect(sessionRedirect(route('/ann/a'), { ...out, privateServer: true })).toBe(
      '/login?return_to=%2Fann%2Fa',
    )
  })

  it('leaves sign-in for the dashboard, keeping return_to only for device approval and invitations', () => {
    const signedIn = { ...out, signedIn: true }
    expect(sessionRedirect(route('/login'), signedIn)).toBe('/')
    expect(sessionRedirect(route('/login?return_to=/pricing'), signedIn)).toBe('/')
    expect(sessionRedirect(route('/login?return_to=/ann/a'), signedIn)).toBe('/')
    expect(sessionRedirect(route('/signup?return_to=/_/locks'), signedIn)).toBe('/')
    expect(sessionRedirect(route('/login?return_to=/login/device?code=AB'), signedIn)).toBe(
      '/login/device?code=AB',
    )
    expect(sessionRedirect(route('/login?return_to=/_/invitations'), signedIn)).toBe(
      '/_/invitations',
    )
    expect(sessionRedirect(route('/login?return_to=//evil.example'), signedIn)).toBe('/')
    expect(sessionRedirect(route('/signup'), signedIn)).toBe('/')
  })

  it('opens sign-up only while the server takes sign-ups', () => {
    expect(sessionRedirect(route('/signup?return_to=/ann'), out)).toBe('/login?return_to=%2Fann')
    expect(sessionRedirect(route('/signup'), { ...out, registration: true })).toBeNull()
    expect(sessionRedirect(route('/login'), out)).toBeNull()
    expect(sessionRedirect(route('/verify-email?token=t'), out)).toBeNull()
  })

  it('treats an extension page as open on any server', () => {
    const page = { name: 'page-pricing', fullPath: '/pricing', query: {} }
    const matched = [{ meta: { public: true, anyAccess: true } }]
    expect(openSignedOut({ ...page, matched }, { privateServer: true, home: false })).toBe(true)
  })
})

describe('sign-in page', () => {
  it('redirects signed-out home to /login and shows the page with a title and focus', async () => {
    const { w, router } = await open('/')
    expect(router.currentRoute.value.path).toBe('/login')
    expect(w.findComponent(PynSignIn).exists()).toBe(true)
    expect(w.findComponent(PynSignIn).findComponent(PynLogo).exists()).toBe(true)
    expect(document.title).toBe('Sign In · PYN')
    expect(document.activeElement?.getAttribute('autocomplete')).toBe('username')
  })

  it('lands on the dashboard after sign-in, whatever page asked for it', async () => {
    const { w, router } = await open('/_/locks')
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.return_to).toBe('/_/locks')
    w.findComponent(PynSignIn).vm.$emit('signIn', { username: 'wendy', password: 'pw' })
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/')
    expect(w.findComponent(PynSignIn).exists()).toBe(false)
  })

  it('goes home after sign-in when return_to points elsewhere', async () => {
    const { w, router } = await open('/login?return_to=%2F%2Fevil.example')
    expect(w.findComponent(PynSignIn).props('returnTo')).toBe('/')
    expect(document.title).toBe('Sign In · PYN')
    w.findComponent(PynSignIn).vm.$emit('signIn', { username: 'wendy', password: 'pw' })
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('sends a signed-in visit to /login home', async () => {
    const { w, router } = await open('/login', { signedIn: true })
    expect(router.currentRoute.value.name).toBe('dashboard')
    expect(w.findComponent(PynSignIn).exists()).toBe(false)
  })

  it('serves /signup only where sign-up is enabled', async () => {
    const closed = await open('/signup')
    expect(closed.router.currentRoute.value.path).toBe('/login')
    const open_ = await open('/signup', { registration: 'open' })
    expect(open_.router.currentRoute.value.path).toBe('/signup')
    expect(open_.w.findComponent(PynSignIn).props('registration')).toBe('open')
  })

  it('opens /signup on the register form, titled, and keeps the address in step with the form', async () => {
    const { w, router } = await open('/signup?return_to=%2Fann%2Fa', { registration: 'open' })
    const page = w.findComponent(PynSignIn)
    expect(page.props('initialView')).toBe('register')
    expect(w.find('h1').text()).toBe('Create an Account')
    expect(document.title).toBe('Create an Account · PYN')
    page.vm.$emit('update:view', 'sign-in')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.return_to).toBe('/ann/a')
    expect(document.title).toBe('Sign In · PYN')
    w.findComponent(PynSignIn).vm.$emit('update:view', 'register')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('signup')
    expect(router.currentRoute.value.query.return_to).toBe('/ann/a')
  })

  it('titles /login with an h1', async () => {
    const { w } = await open('/login')
    expect(w.find('h1').text()).toBe('Sign In')
  })

  it('links the signed-out top bar to sign-in for the current page', async () => {
    const { w } = await open('/ann/a')
    expect(w.findComponent(PynTopBar).props('signInHref')).toBe('/login?return_to=%2Fann%2Fa')
    expect(w.findComponent(PynTopBar).props('signUpHref')).toBeUndefined()
  })

  it('offers sign-up in the top bar only where anyone can sign up', async () => {
    const { w } = await open('/ann/a', { registration: 'open' })
    expect(w.findComponent(PynTopBar).props('signUpHref')).toBe('/signup?return_to=%2Fann%2Fa')
    expect(w.find('[data-sign-up]').attributes('href')).toBe('/signup?return_to=%2Fann%2Fa')
    for (const registration of ['invite', 'closed'] as const) {
      const other = await open('/ann/a', { registration })
      expect(other.w.findComponent(PynTopBar).props('signUpHref'), registration).toBeUndefined()
      expect(other.w.find('[data-sign-up]').exists(), registration).toBe(false)
    }
  })

  it('still serves /signup on an invite-only server', async () => {
    const { w, router } = await open('/signup', { registration: 'invite' })
    expect(router.currentRoute.value.name).toBe('signup')
    expect(w.findComponent(PynSignIn).props('registration')).toBe('invite')
  })

  it('puts a logo link to the platform page on sign-in and sign-up where the build has no home', async () => {
    for (const path of ['/login', '/signup']) {
      const { w } = await open(path, { registration: 'open' })
      expect(w.find('[data-logo] a').attributes('href'), path).toBe('/platform')
    }
  })

  it('links sign-in and sign-up to /platform, in place on a plain click', async () => {
    for (const path of ['/login', '/signup']) {
      const { w, router } = await open(path, { registration: 'open' })
      const link = w.find('[data-info-link]')
      expect(link.text(), path).toBe('What is PYN?')
      expect(link.attributes('href'), path).toBe('/platform')
      let leftToBrowser = false
      const browser = (e: Event) => ((leftToBrowser = !e.defaultPrevented), e.preventDefault())
      window.addEventListener('click', browser)
      link.element.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }),
      )
      window.removeEventListener('click', browser)
      expect(leftToBrowser, path).toBe(true)
      await link.trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.name, path).toBe('platform')
    }
  })
})
