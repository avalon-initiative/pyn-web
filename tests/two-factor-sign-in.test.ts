import {
  PynSecondFactor,
  PynSetup,
  PynSignIn,
  PynTopBar,
  PynSecurityNotice,
} from '@avalon-initiative/pyn-common-ui'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { freshPrompt } from '../src/state/fresh.state'
import { onEnrolmentRequired, twoFactorDue } from '../src/state/two-factor.state'
import { reply } from './helpers/http'
import { mountApp } from './helpers/app'

const reloadAt = vi.hoisted(() => vi.fn())
vi.mock('../src/state/sign-out.state', async (orig) => ({
  ...(await orig<typeof import('../src/state/sign-out.state')>()),
  reloadAt,
}))

type Routes = Record<string, (body: string) => Response>

function serve(routes: Routes) {
  const fn = vi.fn((url: string, init?: RequestInit) => {
    const make = routes[`${init?.method ?? 'GET'} ${url.split('?')[0]}`]
    return Promise.resolve(
      make ? make(String(init?.body ?? '')) : reply(404, { code: 'not_found', message: 'x' }),
    )
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

const sent = (fn: ReturnType<typeof serve>, line: string) =>
  fn.mock.calls
    .filter((c) => `${c[1]?.method ?? 'GET'} ${c[0]}` === line)
    .map((c) => JSON.parse(String(c[1]?.body)))

const session = { user: 'wendy', csrf_token: 't', expires_at: 'x' }
const idle = { window_days: 30, pending: false, purge_at: null, scheduled_at: null, user: 'wendy' }
const base: Routes = {
  'GET /v1/setup': () => reply(200, { initialised: true }),
  'GET /v1/registration': () => reply(200, { registration: 'closed' }),
  'GET /v1/sign-in-options': () => reply(200, { password: true, passkeys: true }),
  'GET /v1/session': () => reply(401, { code: 'unauthenticated', message: 'x' }),
  'GET /v1/account/deletion': () => reply(200, idle),
  'GET /v1/me': () => reply(200, { id: 'a', user: 'wendy' }),
  'GET /v1/repos': () => reply(200, []),
  'GET /v1/orgs': () => reply(200, []),
  'GET /v1/invitations': () => reply(200, []),
}
const needsCode = () => reply(401, { code: 'second_factor_required', message: 'x' })

function stubBrowser() {
  vi.stubGlobal('PublicKeyCredential', {})
  const get = vi.fn(async () => ({ toJSON: () => ({ id: 'cred', response: {} }) }))
  vi.stubGlobal('navigator', { credentials: { get } })
}

async function open(path = '/') {
  const { w, router } = await mountApp(path)
  return { w, router }
}

afterEach(() => {
  vi.unstubAllGlobals()
  onEnrolmentRequired(null)
  twoFactorDue.value = null
  freshPrompt.value = null
})

describe('second-factor sign-in', () => {
  it('asks for a code after the password and signs in with it', async () => {
    const fn = serve({
      ...base,
      'POST /v1/session': (b) => (JSON.parse(b).code ? reply(200, session) : needsCode()),
    })
    const { w } = await open()
    w.findComponent(PynSignIn).vm.$emit('sign-in', { username: 'wendy', password: 'pw' })
    await flushPromises()
    expect(w.findComponent(PynSignIn).exists()).toBe(false)
    w.findComponent(PynSecondFactor).vm.$emit('submit', { kind: 'totp', code: ' 123456 ' })
    await flushPromises()
    expect(sent(fn, 'POST /v1/session').at(-1)).toMatchObject({ password: 'pw', code: '123456' })
    expect(w.findComponent(PynSecondFactor).exists()).toBe(false)
  })

  it('keeps the challenge and shows the error for a wrong code', async () => {
    serve({
      ...base,
      'POST /v1/session': (b) =>
        JSON.parse(b).code
          ? reply(401, { code: 'second_factor_invalid', message: 'bad code' })
          : needsCode(),
    })
    const { w } = await open()
    w.findComponent(PynSignIn).vm.$emit('sign-in', { username: 'wendy', password: 'pw' })
    await flushPromises()
    w.findComponent(PynSecondFactor).vm.$emit('submit', { kind: 'recovery', code: 'x' })
    await flushPromises()
    expect(w.findComponent(PynSecondFactor).props('error')).toContain('not right')
  })

  it('goes back to the form on cancel', async () => {
    serve({ ...base, 'POST /v1/session': needsCode })
    const { w } = await open()
    w.findComponent(PynSignIn).vm.$emit('sign-in', { username: 'wendy', password: 'pw' })
    await flushPromises()
    w.findComponent(PynSecondFactor).vm.$emit('cancel')
    await flushPromises()
    expect(w.findComponent(PynSignIn).exists()).toBe(true)
  })
})

describe('second step offers only what the account has', () => {
  const needs = (methods: string[]) => () =>
    reply(401, { code: 'second_factor_required', message: 'x', methods })

  async function challenged(methods: string[] | undefined) {
    stubBrowser()
    serve({
      ...base,
      'POST /v1/session': methods
        ? needs(methods)
        : () => reply(401, { code: 'second_factor_required', message: 'x' }),
    })
    const { w } = await open()
    w.findComponent(PynSignIn).vm.$emit('sign-in', { username: 'wendy', password: 'pw' })
    await flushPromises()
    return w.findComponent(PynSecondFactor)
  }

  it('leaves the passkey out for an account without one', async () => {
    const step = await challenged(['totp', 'recovery'])
    expect(step.props('methods')).toEqual(['totp', 'recovery'])
  })

  it('keeps the passkey for an account that has one', async () => {
    const step = await challenged(['passkey', 'recovery'])
    expect(step.props('methods')).toEqual(['passkey', 'recovery'])
  })

  it('keeps the named passkey when sign-in options could not be read', async () => {
    stubBrowser()
    serve({
      ...base,
      'GET /v1/sign-in-options': () => reply(500, { code: 'error', message: 'x' }),
      'POST /v1/session': needs(['passkey', 'recovery']),
    })
    const { w } = await open()
    w.findComponent(PynSignIn).vm.$emit('sign-in', { username: 'wendy', password: 'pw' })
    await flushPromises()
    expect(w.findComponent(PynSecondFactor).props('methods')).toEqual(['passkey', 'recovery'])
  })

  it('leaves the choice to the form when the server names no methods', async () => {
    const step = await challenged(undefined)
    expect(step.props('methods')).toBeUndefined()
  })
})

describe('passkey sign-in', () => {
  const begun = {
    ceremony: 'c1',
    expires_at: 'x',
    public_key: {
      challenge: 'AQ',
      timeout: 1,
      rpId: 'h',
      allowCredentials: [],
      userVerification: 'required',
    },
  }

  it('offers the button only when the server and the browser can', async () => {
    stubBrowser()
    serve(base)
    expect((await open()).w.findComponent(PynSignIn).props('passkeys')).toBe(true)
    serve({
      ...base,
      'GET /v1/sign-in-options': () => reply(200, { password: true, passkeys: false }),
    })
    expect((await open()).w.findComponent(PynSignIn).props('passkeys')).toBe(false)
  })

  it('runs the ceremony and enters the app', async () => {
    stubBrowser()
    const fn = serve({
      ...base,
      'POST /v1/session/passkey/begin': () => reply(200, begun),
      'POST /v1/session/passkey/finish': () => reply(200, session),
    })
    const { w } = await open()
    w.findComponent(PynSignIn).vm.$emit('passkey')
    await flushPromises()
    expect(sent(fn, 'POST /v1/session/passkey/begin')[0]).toEqual({ username: null })
    expect(sent(fn, 'POST /v1/session/passkey/finish')[0]).toEqual({
      ceremony: 'c1',
      credential: { id: 'cred', response: {} },
      remember: false,
    })
    expect(w.findComponent(PynSignIn).exists()).toBe(false)
  })

  it('sends the longer session flag when stay signed in is ticked', async () => {
    stubBrowser()
    const fn = serve({
      ...base,
      'POST /v1/session/passkey/begin': () => reply(200, begun),
      'POST /v1/session/passkey/finish': () => reply(200, session),
    })
    const { w } = await open()
    w.findComponent(PynSignIn).vm.$emit('update:staySignedIn', true)
    w.findComponent(PynSignIn).vm.$emit('passkey')
    await flushPromises()
    expect(sent(fn, 'POST /v1/session/passkey/finish')[0]).toMatchObject({ remember: true })
  })

  it('offers the passkey on the second-factor step and signs in with the typed username', async () => {
    stubBrowser()
    const fn = serve({
      ...base,
      'POST /v1/session': needsCode,
      'POST /v1/session/passkey/begin': () => reply(200, begun),
      'POST /v1/session/passkey/finish': () => reply(200, session),
    })
    const { w } = await open()
    w.findComponent(PynSignIn).vm.$emit('sign-in', { username: 'wendy', password: 'pw' })
    await flushPromises()
    expect(w.findComponent(PynSecondFactor).props('passkeys')).toBe(true)
    w.findComponent(PynSecondFactor).vm.$emit('passkey')
    await flushPromises()
    expect(sent(fn, 'POST /v1/session/passkey/begin')[0]).toEqual({ username: 'wendy' })
    expect(w.findComponent(PynSecondFactor).exists()).toBe(false)
  })

  it('shows a failed ceremony on the second-factor step', async () => {
    stubBrowser()
    serve({
      ...base,
      'POST /v1/session': needsCode,
      'POST /v1/session/passkey/begin': () =>
        reply(401, { code: 'passkey_invalid', message: 'no such passkey' }),
    })
    const { w } = await open()
    w.findComponent(PynSignIn).vm.$emit('sign-in', { username: 'wendy', password: 'pw' })
    await flushPromises()
    w.findComponent(PynSecondFactor).vm.$emit('passkey')
    await flushPromises()
    expect(w.findComponent(PynSecondFactor).props('error')).not.toBe('')
  })

  it('shows a friendly error when the prompt is dismissed', async () => {
    vi.stubGlobal('PublicKeyCredential', {})
    vi.stubGlobal('navigator', {
      credentials: {
        get: vi.fn(async () => {
          throw new DOMException('x', 'NotAllowedError')
        }),
      },
    })
    serve({ ...base, 'POST /v1/session/passkey/begin': () => reply(200, begun) })
    const { w } = await open()
    w.findComponent(PynSignIn).vm.$emit('passkey')
    await flushPromises()
    expect(w.findComponent(PynSignIn).props('error')).toContain('cancelled')
  })
})

describe('sign-in options fetched before setup', () => {
  const unset = () => reply(503, { code: 'not_initialised', message: 'x' })

  function serveSetup() {
    let done = false
    serve({
      ...base,
      'GET /v1/setup': () =>
        reply(200, done ? { initialised: true } : { initialised: false, registration: 'closed' }),
      'GET /v1/registration': () => (done ? reply(200, { registration: 'closed' }) : unset()),
      'GET /v1/sign-in-options': () =>
        done ? reply(200, { password: true, passkeys: true }) : unset(),
      'POST /v1/setup': () => ((done = true), reply(201, { user: 'wendy' })),
    })
  }

  it('offers the passkey after the setup wizard hands over to sign-in', async () => {
    vi.stubGlobal('PublicKeyCredential', {})
    vi.stubGlobal('navigator', { credentials: { get: vi.fn() } })
    serveSetup()
    const { w } = await open()
    const form = {
      token: 't',
      username: 'wendy',
      password: 'pw',
      email: '',
      server_name: '',
      public_url: '',
      registration: 'closed',
    }
    w.findComponent(PynSetup).vm.$emit('finish', form)
    await flushPromises()
    w.findComponent(PynSetup).vm.$emit('sign-in')
    await flushPromises()
    expect(w.findComponent(PynSignIn).props('passkeys')).toBe(true)
  })

  it('loads the sign-in page afresh after signing out, so its options are read again', async () => {
    serve({
      ...base,
      'GET /v1/sign-in-options': () => unset(),
      'GET /v1/session': () => reply(200, session),
      'DELETE /v1/session': () => reply(204, null),
    })
    const { w } = await open()
    w.findComponent(PynTopBar).vm.$emit('sign-out')
    await flushPromises()
    expect(reloadAt).toHaveBeenCalledWith('/login')
  })
})

describe('enforcement', () => {
  const due = { by: 'server', deadline: '2026-12-01T00:00:00Z', enforced: false }
  const signedIn = { ...base, 'GET /v1/session': () => reply(200, session) }

  it('nags from /v1/me until the security page is open', async () => {
    serve({
      ...signedIn,
      'GET /v1/me': () => reply(200, { id: 'a', user: 'wendy', two_factor_required: due }),
    })
    const { w } = await open()
    const notice = w.findComponent(PynSecurityNotice)
    expect(notice.props('required')).toBe(true)
    expect(notice.props('dismissible')).toBe(false)
    expect(w.find('a[href="/_/settings/security"]').exists()).toBe(true)
  })

  it('redirects to the security page when the server demands enrolment', async () => {
    serve({
      ...signedIn,
      'GET /v1/me': () => reply(403, { code: 'two_factor_enrolment_required', message: 'x' }),
      'GET /v1/me/two-factor': () =>
        reply(200, {
          enabled: false,
          factors: [],
          recovery_codes_left: 0,
          required: { ...due, enforced: true },
        }),
      'GET /v1/me/notices': () => reply(200, []),
    })
    const { router } = await open()
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/_/settings/security')
    expect(twoFactorDue.value?.enforced).toBe(true)
  })
})

describe('fresh check prompt', () => {
  it('verifies the code and settles the prompt', async () => {
    const fn = serve({
      ...base,
      'GET /v1/session': () => reply(200, session),
      'GET /v1/me/two-factor': () =>
        reply(200, {
          enabled: true,
          factors: [],
          recovery_codes_left: 1,
          passkeys_available: false,
        }),
      'POST /v1/me/two-factor/verify': () => reply(200, { fresh_until: 'x' }),
    })
    const { w } = await open()
    const { requestFresh } = await import('../src/state/fresh.state')
    const done = requestFresh()
    await flushPromises()
    w.findComponent(PynSecondFactor).vm.$emit('submit', { kind: 'totp', code: '654321' })
    await flushPromises()
    expect(await done).toBe(true)
    expect(sent(fn, 'POST /v1/me/two-factor/verify')[0]).toEqual({ code: '654321' })
    expect(w.findComponent(PynSecondFactor).exists()).toBe(false)
  })

  it.each([
    [
      'a passkey-only account',
      { enabled: true, factors: [], passkeys: [{ id: 'p' }], recovery_codes_left: 10 },
      ['passkey', 'recovery'],
    ],
    [
      'an authenticator-only account',
      { enabled: true, factors: [{ id: 'f' }], passkeys: [], recovery_codes_left: 0 },
      ['totp'],
    ],
  ])('asks %s only for its own methods', async (_name, status, methods) => {
    stubBrowser()
    serve({
      ...base,
      'GET /v1/session': () => reply(200, session),
      'GET /v1/me/two-factor': () => reply(200, { ...status, passkeys_available: true }),
    })
    const { w } = await open()
    const { requestFresh } = await import('../src/state/fresh.state')
    void requestFresh()
    await flushPromises()
    expect(w.findComponent(PynSecondFactor).props('methods')).toEqual(methods)
  })
})
