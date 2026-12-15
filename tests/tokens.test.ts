import { PynTokenForm, PynTokens } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { makeRouter } from '../src/router'
import { newTokenSecret } from '../src/state/new-secret.state'
import { sessionKey } from '../src/state/context.state'
import TokenNewView from '../src/views/TokenNewView.vue'
import TokensView from '../src/views/TokensView.vue'
import { jsonLater as json, stubFetch } from './helpers/http'

const info = (id: string, owner = 'ann') => ({
  id,
  user: 'ann',
  name: 'ci',
  owner,
  created_at: '2026-11-17T00:00:00Z',
  sign_in: false,
  repository_access: { mode: 'selected', repos: [`${owner}/game`] },
  permissions: [{ resource: 'contents', level: 'write' }],
})

const repo = (owner: string, name: string) => ({ owner, name, visibility: 'private' })

describe('TokensView', () => {
  const calls: { url: string; method: string; body?: unknown }[] = []

  const stub = () => {
    calls.length = 0
    stubFetch((path: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET'
      calls.push({
        url: path,
        method,
        body: init.body ? JSON.parse(String(init.body)) : undefined,
      })
      if (path === '/v1/tokens' && method === 'GET') return json([info('t1')])
      if (path === '/v1/tokens' && method === 'POST')
        return json({ token: 'pyn_secret', info: info('t2') }, 201)
      if (path.startsWith('/v1/tokens/') && method === 'DELETE')
        return Promise.resolve(new Response(null, { status: 204 }))
      if (path === '/v1/me/orgs') return json([{ name: 'acme', role: 'owner' }])
      if (path === '/v1/repos?owner=ann')
        return json({ repos: [repo('ann', 'game')], next_after: null })
      if (path === '/v1/repos?owner=acme')
        return json({ repos: [repo('acme', 'tools')], next_after: null })
      return json({ error: 'unexpected' }, 404)
    })
  }

  const open = async (view: typeof TokensView | typeof TokenNewView, path: string) => {
    stub()
    const router = makeRouter(createMemoryHistory())
    await router.push(path)
    await router.isReady()
    const w = mount(view, {
      global: {
        plugins: [router],
        provide: {
          [sessionKey as symbol]: { user: ref('ann'), admin: ref(false), expire: vi.fn() },
        },
      },
    })
    await flushPromises()
    return { w, router }
  }

  afterEach(() => {
    vi.unstubAllGlobals()
    newTokenSecret.value = ''
  })

  it('lists the tokens and opens the page of its own for a new one', async () => {
    const { w } = await open(TokensView, '/_/settings/tokens')
    const t = w.getComponent(PynTokens)
    expect(t.props('tokens')).toHaveLength(1)
    expect(t.props('newHref')).toBe('/_/settings/tokens/new')
  })

  it('shows the secret of a new token once and clears it on dismiss', async () => {
    newTokenSecret.value = 'pyn_secret'
    const { w } = await open(TokensView, '/_/settings/tokens')
    const t = w.getComponent(PynTokens)
    expect(t.props('secret')).toBe('pyn_secret')
    expect(newTokenSecret.value).toBe('')
    t.vm.$emit('dismiss')
    await flushPromises()
    expect(t.props('secret')).toBe('')
  })

  it('revokes by id and reloads', async () => {
    const { w } = await open(TokensView, '/_/settings/tokens')
    w.getComponent(PynTokens).vm.$emit('revoke', 't1')
    await flushPromises()
    expect(calls.some((c) => c.method === 'DELETE' && c.url === '/v1/tokens/t1')).toBe(true)
    expect(calls.filter((c) => c.method === 'GET' && c.url === '/v1/tokens')).toHaveLength(2)
  })

  describe('new token page', () => {
    it('offers the account and its orgs as owners and the account repos with their marks', async () => {
      const { w } = await open(TokenNewView, '/_/settings/tokens/new')
      const f = w.getComponent(PynTokenForm)
      expect(f.props('owners')).toEqual([
        { name: 'ann', kind: 'account' },
        { name: 'acme', kind: 'org' },
      ])
      expect(f.props('repos')).toEqual([{ name: 'ann/game', visibility: 'private' }])
      expect(f.props('hasMoreRepos')).toBe(false)
    })

    it('loads the chosen owner repositories on owner-change', async () => {
      const { w } = await open(TokenNewView, '/_/settings/tokens/new')
      const f = w.getComponent(PynTokenForm)
      f.vm.$emit('owner-change', 'acme')
      await flushPromises()
      expect(f.props('repos')).toEqual([{ name: 'acme/tools', visibility: 'private' }])
    })

    it('posts the form, then returns to the list with the secret', async () => {
      const { w, router } = await open(TokenNewView, '/_/settings/tokens/new')
      const form = {
        name: 'ci',
        owner: 'acme',
        repository_access: { mode: 'selected', repos: ['acme/tools'] },
        permissions: [{ resource: 'contents', level: 'write' }],
      }
      w.getComponent(PynTokenForm).vm.$emit('submit', form)
      await flushPromises()
      const post = calls.find((c) => c.method === 'POST')!
      expect(post.url).toBe('/v1/tokens')
      expect(post.body).toEqual(form)
      expect(newTokenSecret.value).toBe('pyn_secret')
      expect(router.currentRoute.value.path).toBe('/_/settings/tokens')
    })

    it('asks before a form reporting changes is left, not an untouched one, and cancel leaves silently', async () => {
      {
        stub()
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
        const router = createRouter({
          history: createMemoryHistory(),
          routes: [
            { path: '/new', component: TokenNewView },
            { path: '/list', component: { render: () => null } },
          ],
        })
        await router.push('/new')
        const w = mount(RouterView, {
          global: {
            plugins: [router],
            provide: {
              [sessionKey as symbol]: { user: ref('ann'), admin: ref(false), expire: vi.fn() },
            },
          },
        })
        await flushPromises()
        await router.push('/list')
        expect(confirm).not.toHaveBeenCalled()
        await router.push('/new')
        await flushPromises()
        w.getComponent(PynTokenForm).vm.$emit('dirty', true)
        await router.push('/list')
        expect(confirm).toHaveBeenCalledTimes(1)
        expect(router.currentRoute.value.path).toBe('/new')
        w.getComponent(PynTokenForm).vm.$emit('cancel')
        await flushPromises()
        expect(confirm).toHaveBeenCalledTimes(1)
        expect(router.currentRoute.value.path).toBe('/_/settings/tokens')
        confirm.mockRestore()
      }
    })
  })
})
