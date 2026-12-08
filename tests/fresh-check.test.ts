import {
  PynDialog,
  PynIdentities,
  PynRegistrationMode,
  PynSecondFactor,
  PynTokens,
  PynWebhookDetail,
} from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { freshPrompt } from '../src/state/fresh.state'

const reply = (status: number, body: unknown) =>
  new Response(body === null ? null : JSON.stringify(body), { status })
const stale = () => reply(403, { code: 'fresh_check_required', message: 'x' })

/** A server that refuses `guarded` until a code has been verified. */
function serve(guarded: string, passed: () => Response) {
  let fresh = false
  const routes: Record<string, () => Response> = {
    'GET /v1/setup': () => reply(200, { initialised: true }),
    'GET /v1/registration': () => reply(200, { registration: 'closed' }),
    'GET /v1/sign-in-options': () =>
      reply(200, { password: true, external: { name: 'Acme', sign_in_url: '/x' } }),
    'GET /v1/session': () => reply(200, { user: 'ann', csrf_token: 't', expires_at: 'x' }),
    'GET /v1/me': () => reply(200, { id: 'a', user: 'ann', admin: true }),
    'GET /v1/me/identities': () => reply(200, []),
    'GET /v1/tokens': () => reply(200, []),
    'GET /v1/me/orgs': () => reply(200, []),
    'GET /v1/repos': () => reply(200, { repos: [], next_after: null }),
    'GET /v1/orgs': () => reply(200, []),
    'GET /v1/invitations': () => reply(200, []),
    'GET /v1/me/notices': () => reply(200, []),
    'GET /v1/admin/webhooks/event-types': () => reply(200, []),
    'GET /v1/me/two-factor': () =>
      reply(200, { enabled: true, factors: [], recovery_codes_left: 1 }),
    'POST /v1/me/two-factor/verify': () => ((fresh = true), reply(200, { fresh_until: 'x' })),
    [guarded]: () => (fresh ? passed() : stale()),
  }
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const line = `${init?.method ?? 'GET'} ${url.split('?')[0]}`
      calls.push(line)
      return Promise.resolve(routes[line]?.() ?? reply(404, { code: 'not_found', message: 'x' }))
    }),
  )
  return () => calls.filter((c) => c === guarded).length
}

async function open(path: string) {
  const router = makeRouter(createMemoryHistory())
  await router.push(path)
  await router.isReady()
  const { default: App } = await import('../src/App.vue')
  const w = mount(App, { global: { plugins: [router] } })
  await flushPromises()
  return { w, router }
}

async function enterCode(w: Awaited<ReturnType<typeof open>>['w']) {
  w.findComponent(PynSecondFactor).vm.$emit('submit', { kind: 'totp', code: '123456' })
  await flushPromises()
}

afterEach(() => {
  vi.unstubAllGlobals()
  freshPrompt.value = null
})

describe('fresh check over a page', () => {
  const form = {
    name: 'ci',
    owner: 'ann',
    repository_access: { mode: 'public' },
    permissions: [],
  }
  const created = () => reply(201, { token: 'pyn_secret', info: {} })

  it('keeps the page mounted and shows the repeated action’s secret', async () => {
    const count = serve('POST /v1/tokens', created)
    const { w } = await open('/_/settings/tokens')
    const page = w.findComponent(PynTokens)
    page.vm.$emit('create', form)
    await flushPromises()
    expect(w.findComponent(PynDialog).find('[role=dialog]').exists()).toBe(true)
    expect(w.findComponent(PynTokens).vm).toBe(page.vm)
    await enterCode(w)
    expect(count()).toBe(2)
    expect(page.props('secret')).toBe('pyn_secret')
    expect(w.findComponent(PynSecondFactor).exists()).toBe(false)
  })

  it('does not repeat when the dialog is closed, and says why', async () => {
    const count = serve('POST /v1/tokens', created)
    const { w } = await open('/_/settings/tokens')
    const page = w.findComponent(PynTokens)
    page.vm.$emit('create', form)
    await flushPromises()
    w.findComponent(PynDialog).vm.$emit('close')
    await flushPromises()
    expect(count()).toBe(1)
    expect(page.props('error')).toContain('second factor')
  })

  it('keeps an open drawer, so a webhook secret survives the check', async () => {
    const hook = {
      id: 1,
      name: 'ci',
      url: 'https://ci.example/h',
      enabled: true,
      event_types: [],
      secrets: [{ id: 11, created_at: '2026-10-01T00:00:00Z', encrypted: true }],
      created_by: 'root',
      created_at: '2026-10-01T00:00:00Z',
      updated_at: '2026-10-01T00:00:00Z',
    }
    let fresh = false
    serve('POST /v1/admin/webhooks/1/secrets', () => {
      fresh = true
      return reply(201, { secret: 'whsec_new' })
    })
    const base = globalThis.fetch
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        const path = url.split('?')[0]
        if (path === '/v1/admin/webhooks') return Promise.resolve(reply(200, [hook]))
        if (path === '/v1/admin/webhooks/1') return Promise.resolve(reply(200, hook))
        if (path.endsWith('/deliveries'))
          return Promise.resolve(reply(200, { deliveries: [], next_before: null }))
        return base(url, init)
      }),
    )
    const { w } = await open('/_/admin/webhooks')
    w.findComponent({ name: 'PynWebhooks' }).vm.$emit('select', 1)
    await flushPromises()
    const detail = w.findComponent(PynWebhookDetail)
    detail.vm.$emit('rotate-secret', 1)
    await flushPromises()
    await enterCode(w)
    expect(fresh).toBe(true)
    expect(detail.props('secret')).toBe('whsec_new')
  })
})

describe('fresh check over a registration change', () => {
  it('asks for a second factor, then changes the mode', async () => {
    const count = serve('PUT /v1/admin/registration', () => reply(200, { registration: 'invite' }))
    const base = globalThis.fetch
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) =>
        url === '/v1/setup'
          ? Promise.resolve(
              reply(200, {
                initialised: true,
                public_url: 'https://pyn.example.com',
                registration: 'closed',
                access_mode: 'private',
              }),
            )
          : base(url, init),
      ),
    )
    const { w } = await open('/_/admin/access')
    const panel = w.findComponent(PynRegistrationMode)
    panel.vm.$emit('change', 'invite')
    await flushPromises()
    await enterCode(w)
    expect(count()).toBe(2)
    expect(panel.props('registration')).toBe('invite')
    expect(panel.props('error')).toBeFalsy()
  })
})

describe('linking a provider identity', () => {
  it('asks for a code when the start is refused, then starts again', async () => {
    const assign = vi.fn()
    vi.spyOn(window, 'location', 'get').mockReturnValue({
      ...window.location,
      assign,
    } as unknown as Location)
    const count = serve('POST /v1/oidc/link', () => reply(200, { url: 'https://id.example/a' }))
    const { w } = await open('/_/settings/identities')
    w.findComponent(PynIdentities).vm.$emit('link')
    await flushPromises()
    await enterCode(w)
    expect(count()).toBe(2)
    expect(assign).toHaveBeenCalledWith('https://id.example/a')
    vi.restoreAllMocks()
  })

  it.each(['/login', '/sign-in'])(
    'explains a check that ran out at the provider, returned to %s',
    async (path) => {
      const count = serve('POST /v1/oidc/link', stale)
      const { w, router } = await open(`${path}?error=fresh_check_required`)
      expect(router.currentRoute.value.name).toBe('identities')
      expect(w.findComponent(PynIdentities).props('error')).toContain('nothing was linked')
      expect(count()).toBe(0)
    },
  )

  it.each([
    ['external_sign_in_failed', 'did not complete'],
    ['external_identity_taken', 'already linked to another account'],
    ['external_provider_unavailable', 'could not be reached'],
    ['oidc_not_configured', 'no external sign-in set up'],
    ['account_disabled', 'cannot link'],
    ['account_pending_deletion', 'cannot link'],
    ['approval_pending', 'cannot link'],
    ['email_not_verified', 'cannot link'],
    ['storage', 'did not finish'],
    ['invalid_request', 'did not finish'],
    ['constructor', 'did not finish'],
  ])('shows a signed-in person why %s failed', async (code, text) => {
    serve('POST /v1/oidc/link', stale)
    const { w, router } = await open(`/login?error=${code}`)
    expect(router.currentRoute.value.name).toBe('identities')
    expect(w.findComponent(PynIdentities).find('[role=alert]').text()).toContain(text)
  })

  it('leaves a signed-out failure on the sign-in page', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(
          url.includes('/v1/setup')
            ? reply(200, { initialised: true })
            : reply(401, { error: { code: 'unauthenticated', message: 'sign in' } }),
        ),
      ),
    )
    const { router } = await open('/login?error=external_account_not_linked')
    expect(router.currentRoute.value.fullPath).toBe('/login?error=external_account_not_linked')
  })

  it('leaves an unknown address with another error where it was', async () => {
    serve('POST /v1/oidc/link', stale)
    const { router } = await open('/sign-in?error=sign_in_failed')
    expect(router.currentRoute.value.path).toBe('/sign-in')
  })

  it('sends a signed-in person on /login without an error home', async () => {
    serve('POST /v1/oidc/link', stale)
    const { router } = await open('/login')
    expect(router.currentRoute.value.path).toBe('/')
  })
})
