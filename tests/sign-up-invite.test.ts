import { PynServerInvitations, PynSignIn, PynViewNotice } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { inviteFromAddress, withoutInvite } from '../src/state/invite-link.state'
import { PASSWORD_RULES } from '../src/state/password.state'
import { SITE_LINKS } from '../src/state/site.state'
import { joinedByInvite } from '../src/state/welcome.state'
import AdminInvitationsView from '../src/views/AdminInvitationsView.vue'
import DashboardView from '../src/views/DashboardView.vue'
import { mountApp } from './helpers/app'
import { reply, stubFetch } from './helpers/http'

afterEach(() => {
  vi.unstubAllGlobals()
  joinedByInvite.value = false
})

function serve(routes: Record<string, () => Response>) {
  stubFetch((url: string, init?: RequestInit) => {
    const make = routes[`${init?.method ?? 'GET'} ${url.split('?')[0]}`]
    return Promise.resolve(make ? make() : reply(404, { code: 'not_found', message: 'x' }))
  })
}

const signedOut = {
  'GET /v1/setup': () => reply(200, { initialised: true }),
  'GET /v1/registration': () => reply(200, { registration: 'invite' }),
  'GET /v1/sign-in-options': () => reply(200, { password: true }),
  'GET /v1/session': () => reply(401, { code: 'unauthenticated', message: 'x' }),
}

describe('sign-up links', () => {
  it('reads the code from the fragment or the query and leaves the rest', () => {
    const at = { path: '/signup', hash: '#invite=abc', query: { return_to: '/_/orgs' } }
    expect(inviteFromAddress(at)).toBe('abc')
    expect(withoutInvite(at)).toEqual({ ...at, hash: '' })
    const typed = { path: '/signup', hash: '#top', query: { invite: 'def' } }
    expect(inviteFromAddress(typed)).toBe('def')
    expect(withoutInvite(typed)).toEqual({ path: '/signup', hash: '#top', query: {} })
    expect(inviteFromAddress({ path: '/signup', hash: '', query: {} })).toBeUndefined()
  })

  it.each(['/signup#invite=pynv_abc', '/signup?invite=pynv_abc'])(
    'fills in the code from %s and removes it from the address',
    async (address) => {
      serve(signedOut)
      const { w, router } = await mountApp(address)
      await flushPromises()
      const form = w.findComponent(PynSignIn)
      expect(form.props('initialInvite')).toBe('pynv_abc')
      expect(form.props('passwordHint')).toBe(PASSWORD_RULES[0])
      expect(router.currentRoute.value.fullPath).toBe('/signup')
    },
  )

  it('offers the sign-up page for a new invitation', async () => {
    serve({ 'GET /v1/admin/invitations': () => reply(200, []) })
    const router = makeRouter(createMemoryHistory())
    const w = mount(AdminInvitationsView, { global: { plugins: [router] } })
    await flushPromises()
    expect(w.findComponent(PynServerInvitations).props('signUpUrl')).toBe(
      `${window.location.origin}/signup`,
    )
  })
})

describe('welcome after signing up with an invitation', () => {
  const dashboard = async (orgs: unknown[], repos: unknown[] = []) => {
    serve({
      'GET /v1/repos': () => reply(200, { repos, next_after: null }),
      'GET /v1/me/orgs': () => reply(200, orgs),
    })
    const w = mount(DashboardView, { global: { plugins: [makeRouter(createMemoryHistory())] } })
    await flushPromises()
    return w
  }
  const org = { name: 'development', role: 'member' }

  it('names the organization and links to it and the guide', async () => {
    joinedByInvite.value = true
    const w = await dashboard([org])
    const notice = w.findComponent(PynViewNotice)
    expect(notice.props('title')).toBe('You joined development')
    expect(notice.findAll('a').map((a) => a.attributes('href'))).toEqual([
      '/development',
      SITE_LINKS.gettingStarted,
    ])
    w.unmount()
    expect(joinedByInvite.value).toBe(false)
  })

  it('names a shared repository when no organization was given', async () => {
    joinedByInvite.value = true
    const w = await dashboard([], [{ owner: 'alice', name: 'game', kind: 'user' }])
    expect(w.findComponent(PynViewNotice).props('title')).toBe('You joined alice/game')
  })

  it('stays quiet for everyone else', async () => {
    const w = await dashboard([org])
    expect(w.findComponent(PynViewNotice).exists()).toBe(false)
  })

  it('is raised by signing up with an invitation', async () => {
    serve({
      ...signedOut,
      'POST /v1/register': () => reply(201, { user: 'wendy', status: 'active' }),
      'POST /v1/session': () => reply(200, { user: 'wendy', csrf_token: 't' }),
      'GET /v1/me/orgs': () => reply(200, [org]),
      'GET /v1/repos': () => reply(200, { repos: [], next_after: null }),
    })
    const { w } = await mountApp('/signup#invite=pynv_abc')
    w.findComponent(PynSignIn).vm.$emit('register', {
      username: 'wendy',
      password: 'a long password',
      invite: 'pynv_abc',
    })
    await flushPromises()
    expect(w.text()).toContain('You joined development')
  })
})
