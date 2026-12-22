import {
  PynAuthLayout,
  PynPasswordResetForm,
  PynPasswordResetRequest,
  PynSignIn,
  PynTroubleSigningIn,
} from '@avalon-initiative/pyn-common-ui'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { reply, stubFetch } from './helpers/http'
import { mountApp } from './helpers/app'

interface Server {
  reset?: boolean
  signedIn?: boolean
  request?: () => Response
  finish?: () => Response
}

const calls: { line: string; body?: string }[] = []

function serve(s: Server = {}) {
  calls.length = 0
  stubFetch(async (url: string, init?: RequestInit) => {
    const path = url.split('?')[0]
    const line = `${init?.method ?? 'GET'} ${path}`
    calls.push({ line, body: init?.body as string | undefined })
    if (line === 'GET /v1/setup') return reply(200, { initialised: true, access_mode: 'public' })
    if (line === 'GET /v1/registration') return reply(200, { registration: 'closed' })
    if (line === 'GET /v1/sign-in-options')
      return reply(200, s.reset ? { password: true, password_reset: true } : { password: true })
    if (line === 'GET /v1/session')
      return s.signedIn
        ? reply(200, { user: 'wendy', csrf_token: 't' })
        : reply(401, { code: 'unauthenticated', message: 'x' })
    if (line === 'POST /v1/password-reset') return (s.request ?? (() => reply(202)))()
    if (line === 'POST /v1/password-reset/confirm') return (s.finish ?? (() => reply(204)))()
    return reply(404, { code: 'not_found', message: 'x' })
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

async function open(path: string, server?: Server) {
  serve(server)
  const el = document.createElement('div')
  document.body.append(el)
  return mountApp(path, el)
}

const err = (status: number, code: string, headers?: Record<string, string>) =>
  reply(status, { code, message: `server says ${code}` }, headers)

describe('forgot-password link on the sign-in page', () => {
  it('shows only when the server has password reset on', async () => {
    const on = await open('/login', { reset: true })
    expect(on.w.findComponent(PynSignIn).props('forgotPasswordHref')).toBe('/forgot-password')
    const off = await open('/login')
    expect(off.w.findComponent(PynSignIn).props('forgotPasswordHref')).toBeUndefined()
  })
})

describe('request page', () => {
  async function submit(server?: Server) {
    const { w } = await open('/forgot-password', server)
    w.findComponent(PynPasswordResetRequest).vm.$emit('submit', 'wendy')
    await flushPromises()
    return w.findComponent(PynPasswordResetRequest)
  }

  it('is reachable signed out and shows the sent state on 202', async () => {
    const page = await submit()
    expect(calls.find((c) => c.line === 'POST /v1/password-reset')?.body).toBe(
      JSON.stringify({ account: 'wendy' }),
    )
    expect(page.props('sent')).toBe(true)
  })

  it('passes the retry time on 429', async () => {
    const page = await submit({
      request: () => err(429, 'too_many_attempts', { 'Retry-After': '120' }),
    })
    expect(page.props()).toMatchObject({ sent: false, rateLimited: true, retryAfter: 120 })
  })

  it('shows the feature as unavailable on password_reset_off', async () => {
    const page = await submit({ request: () => err(404, 'password_reset_off') })
    expect(page.props()).toMatchObject({ sent: false, unavailable: true, rateLimited: false })
  })

  it('shows an older server that lacks the route as unavailable', async () => {
    const page = await submit({ request: () => err(404, 'not_found') })
    expect(page.props()).toMatchObject({ sent: false, unavailable: true, rateLimited: false })
  })

  it('reads any other failure as failed, not rate limited', async () => {
    const page = await submit({ request: () => err(500, 'error') })
    expect(page.props()).toMatchObject({
      sent: false,
      failed: true,
      rateLimited: false,
      unavailable: false,
    })
    expect(page.props('retryAfter')).toBeUndefined()
  })
})

describe('reset page', () => {
  async function openLink(server?: Server, path = '/reset-password?token=abc123') {
    const o = await open(path, server)
    return { ...o, form: () => o.w.findComponent(PynPasswordResetForm) }
  }
  const finishCall = () => calls.find((c) => c.line === 'POST /v1/password-reset/confirm')

  it('takes the token out of the address and never stores it', async () => {
    const { router } = await openLink()
    expect(router.currentRoute.value.fullPath).toBe('/reset-password')
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain('abc123')
  })

  it('sends the token in the body and goes to sign-in on 204', async () => {
    const { form, router } = await openLink()
    form().vm.$emit('submit', 'a-new-password-1')
    await flushPromises()
    expect(finishCall()).toMatchObject({
      line: 'POST /v1/password-reset/confirm',
      body: JSON.stringify({ token: 'abc123', new: 'a-new-password-1' }),
    })
    expect(router.currentRoute.value.path).toBe('/login')
  })

  it('offers a new link when the link is invalid', async () => {
    const { form, router } = await openLink({ finish: () => err(400, 'invalid_password_reset') })
    form().vm.$emit('submit', 'a-new-password-1')
    await flushPromises()
    expect(form().props('invalidLink')).toBe(true)
    expect(router.currentRoute.value.path).toBe('/reset-password')
    expect(form().props('requestHref')).toBe('/forgot-password')
  })

  it('shows the message and keeps the form on a weak password', async () => {
    const { form } = await openLink({ finish: () => err(400, 'invalid_request') })
    form().vm.$emit('submit', 'short')
    await flushPromises()
    expect(form().props()).toMatchObject({
      invalidLink: false,
      weakMessage: 'server says invalid_request',
    })
  })

  it.each([
    [
      '429',
      () => err(429, 'too_many_attempts', { 'Retry-After': '90' }),
      { rateLimited: true, retryAfter: 90 },
    ],
    ['password_reset_off', () => err(404, 'password_reset_off'), { unavailable: true }],
    ['another 404', () => err(404, 'not_found'), { failed: true }],
    ['a 500', () => err(500, 'error'), { failed: true }],
    ['a network error', () => Promise.reject(new TypeError('offline')) as never, { failed: true }],
  ])('maps %s to its own state and never shows server text', async (_n, finish, expected) => {
    const { form } = await openLink({ finish })
    form().vm.$emit('submit', 'a-new-password-1')
    await flushPromises()
    expect(form().props()).toMatchObject({ invalidLink: false, weakMessage: '', ...expected })
  })

  it('treats a missing token as an invalid link without calling the server', async () => {
    const { form } = await openLink(undefined, '/reset-password')
    expect(form().props('invalidLink')).toBe(true)
    expect(finishCall()).toBeUndefined()
  })
})

describe('signed in', () => {
  it.each(['/forgot-password', '/reset-password?token=abc123', '/trouble-signing-in'])(
    'keeps the sign-in layout on %s',
    async (path) => {
      const { w, router } = await open(path, { signedIn: true, reset: true })
      expect(w.findComponent(PynAuthLayout).exists()).toBe(true)
      expect(router.currentRoute.value.path).toBe(path.split('?')[0])
    },
  )
})

describe('trouble signing in page', () => {
  it('links to the reset only when the server has it on', async () => {
    const on = await open('/trouble-signing-in', { reset: true })
    expect(on.w.findComponent(PynTroubleSigningIn).props('forgotPasswordHref')).toBe(
      '/forgot-password',
    )
    const off = await open('/trouble-signing-in')
    expect(off.w.findComponent(PynTroubleSigningIn).props('forgotPasswordHref')).toBeUndefined()
  })
})
