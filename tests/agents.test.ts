import { PynAccountSettings, PynAgentForm, PynAgents } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { agentNames } from '../src/api/lock-agents'
import { makeRouter } from '../src/router'
import { agentInfo, agentRequest } from '../src/state/agents.state'
import { resetCapabilities, useAgentTokens } from '../src/state/capabilities.state'
import { sessionKey } from '../src/state/context.state'
import { newAgent } from '../src/state/new-secret.state'
import { heldByViewer } from '../src/state/my-locks.state'
import AccountView from '../src/views/AccountView.vue'
import AgentNewView from '../src/views/AgentNewView.vue'
import AgentsView from '../src/views/AgentsView.vue'
import TokensView from '../src/views/TokensView.vue'
import { jsonLater as json, stubFetch } from './helpers/http'

const token = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  user: 'ann',
  name: id,
  owner: 'ann',
  created_at: '2026-11-17T00:00:00Z',
  sign_in: false,
  repository_access: { mode: 'selected', repos: ['acme/game'] },
  permissions: [
    { resource: 'metadata', level: 'read' },
    { resource: 'contents', level: 'read' },
  ],
  ...extra,
})

const held = {
  owner: 'acme',
  name: 'game',
  path: 'a.umap',
  acquired_at: '2026-12-01T00:00:00Z',
  expires_at: '2026-12-02T00:00:00Z',
  agent: { id: 'ag1', name: 'builder' },
  yours: false,
}

const session = { [sessionKey as symbol]: { user: ref('ann'), admin: ref(false), expire: vi.fn() } }

type Call = { url: string; method: string; body?: unknown }

function serve(opts: { agentTokens?: boolean; create?: () => Promise<Response> } = {}) {
  const calls: Call[] = []
  stubFetch((url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    calls.push({ url, method, body: init.body ? JSON.parse(String(init.body)) : undefined })
    if (url === '/v1/capabilities') return json({ agent_tokens: opts.agentTokens ?? true })
    if (url === '/v1/tokens' && method === 'GET')
      return json([token('ci'), token('ag1', { agent: true, name: 'builder' })])
    if (url === '/v1/tokens' && method === 'POST')
      return (
        opts.create?.() ?? json({ token: 'pyn_secret', info: token('ag2', { agent: true }) }, 201)
      )
    if (url.startsWith('/v1/me/locks')) return json({ locks: [held], next_after: null })
    if (url === '/v1/repos' || url.startsWith('/v1/repos?'))
      return json({
        repos: [{ owner: 'acme', name: 'game', role: 'writer', visibility: 'private' }],
        next_after: null,
      })
    if (url.startsWith('/v1/repos/acme/game/tree'))
      return json({
        path: '',
        entries: [
          {
            name: 'a.umap',
            path: 'a.umap',
            kind: 'file',
            mode: 'exclusive',
            last_change: { id: 2, commit: 'c'.repeat(40) },
          },
        ],
      })
    if (url.endsWith('/checkout'))
      return JSON.parse(String(init.body)).base_commit
        ? json({ path: 'a.umap', owner: 'ann' })
        : json({ code: 'stale_base', message: 'stale base for a.umap: you have none' }, 409)
    if (url.endsWith('/release')) return Promise.resolve(new Response(null, { status: 204 }))
    if (method === 'DELETE') return Promise.resolve(new Response(null, { status: 204 }))
    return json({ code: 'x', message: 'x' }, 404)
  })
  return calls
}

beforeEach(resetCapabilities)
afterEach(() => vi.unstubAllGlobals())

describe('agent lock names', () => {
  it('reads each agent object as its name and keeps the rest', () => {
    const out = agentNames({ locks: [held], next: null })
    expect(out.locks[0]).toMatchObject({ agent: 'builder', yours: false, owner: 'acme' })
  })

  it('takes the server answer for whose lock it is, else compares names', () => {
    expect(heldByViewer({ path: 'a', owner: 'ann', yours: false, agent: 'builder' }, 'ann')).toBe(
      false,
    )
    expect(heldByViewer({ path: 'a', owner: 'bob', yours: true }, 'ann')).toBe(true)
    expect(heldByViewer({ path: 'a', owner: 'ann' }, 'ann')).toBe(true)
    expect(heldByViewer({ path: 'a', owner: 'bob' }, 'ann')).toBe(false)
  })
})

describe('agent requests', () => {
  const base = { name: 'builder', repositories: { mode: 'all' as const }, permissions: [] }

  it('sends fixed grants for read and write, and full access without grants', () => {
    expect(agentRequest({ ...base, access: 'read' }).permissions).toEqual([
      { resource: 'metadata', level: 'read' },
      { resource: 'contents', level: 'read' },
    ])
    expect(agentRequest({ ...base, access: 'write' }).permissions).toContainEqual({
      resource: 'locks',
      level: 'write',
    })
    const full = agentRequest({ ...base, access: 'full' })
    expect(full).toMatchObject({ full_access: true })
    expect(full).not.toHaveProperty('permissions')
    expect(full).not.toHaveProperty('owner')
  })

  it('shows an agent with its access and its own locks', () => {
    const info = agentInfo(
      token('ag1', { agent: true }) as never,
      [held, { ...held, agent: { id: 'x', name: 'x' } }] as never,
    )
    expect(info).toMatchObject({ access: 'read', locks: [{ path: 'a.umap', agent: 'builder' }] })
    expect(agentInfo(token('f', { full_access: true, permissions: [] }) as never, []).access).toBe(
      'full',
    )
  })
})

describe('Agents settings', () => {
  const open = async (view: typeof AgentsView | typeof AgentNewView = AgentsView) => {
    const router = makeRouter(createMemoryHistory())
    await router.push('/_/settings/agents')
    await router.isReady()
    const w = mount(view, { global: { provide: session, plugins: [router] } })
    await flushPromises()
    return { w, router }
  }
  beforeEach(resetCapabilities)
  afterEach(() => {
    newAgent.value = undefined
  })

  it('shows no form on a server without agent tokens', async () => {
    serve({ agentTokens: false })
    const { w } = await open(AgentNewView)
    expect(w.findComponent(PynAgentForm).exists()).toBe(false)
  })

  it('asks before a form reporting changes is left, not before an untouched one, and cancel leaves silently', async () => {
    serve()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/new', component: AgentNewView },
        { path: '/list', component: { render: () => null } },
      ],
    })
    await router.push('/new')
    const w = mount(RouterView, { global: { plugins: [router], provide: session } })
    await flushPromises()
    await router.push('/list')
    expect(confirm).not.toHaveBeenCalled()
    await router.push('/new')
    await flushPromises()
    w.getComponent(PynAgentForm).vm.$emit('dirty', true)
    await router.push('/list')
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/new')
    w.getComponent(PynAgentForm).vm.$emit('cancel')
    await flushPromises()
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/_/settings/agents')
    confirm.mockRestore()
    w.unmount()
  })

  it('lists only agent tokens', async () => {
    serve()
    const { w } = await open()
    const page = w.getComponent(PynAgents)
    expect(page.props('agents').map((a: { id: string }) => a.id)).toEqual(['ag1'])
    expect(page.props('agents')[0].locks).toHaveLength(1)
  })

  it('opens the page of its own for a new agent', async () => {
    serve()
    const { w } = await open()
    expect(w.getComponent(PynAgents).props('addHref')).toBe('/_/settings/agents/new')
  })

  it('shows the secret of a new agent once', async () => {
    serve()
    newAgent.value = { secret: 'pyn_secret', server: 'https://x', repo: 'acme/game' }
    const { w } = await open()
    const page = w.getComponent(PynAgents)
    expect(page.props('created')).toMatchObject({ secret: 'pyn_secret' })
    expect(newAgent.value).toBeUndefined()
    page.vm.$emit('dismiss')
    await flushPromises()
    expect(page.props('created')).toBeUndefined()
  })

  it('offers the repositories the person can use, with their level and visibility', async () => {
    serve()
    const { w } = await open(AgentNewView)
    expect(w.getComponent(PynAgentForm).props('repos')).toEqual([
      { name: 'acme/game', you: 'write', visibility: 'private' },
    ])
  })

  it('creates an agent token with the agent flag and no owner, then returns to the list', async () => {
    const calls = serve()
    const { w, router } = await open(AgentNewView)
    w.getComponent(PynAgentForm).vm.$emit('submit', {
      name: 'builder',
      repositories: { mode: 'selected', repos: ['acme/game'] },
      access: 'write',
      permissions: [],
    })
    await flushPromises()
    const post = calls.find((c) => c.method === 'POST')!
    expect(post.body).toMatchObject({ agent: true, name: 'builder' })
    expect(post.body).not.toHaveProperty('owner')
    expect(newAgent.value).toMatchObject({ secret: 'pyn_secret', repo: 'acme/game' })
    expect(router.currentRoute.value.path).toBe('/_/settings/agents')
  })

  it('shows a name already in use beside the name field and stays on the page', async () => {
    serve({
      create: () => json({ code: 'agent_token_exists', message: 'taken' }, 409),
    })
    const { w, router } = await open(AgentNewView)
    w.getComponent(PynAgentForm).vm.$emit('submit', {
      name: 'builder',
      repositories: { mode: 'all' },
      access: 'read',
      permissions: [],
    })
    await flushPromises()
    const page = w.getComponent(PynAgentForm)
    expect(page.props('errors')?.name).toMatch(/already/)
    expect(page.props('error')).toBe('')
    expect(newAgent.value).toBeUndefined()
    expect(router.currentRoute.value.path).toBe('/_/settings/agents')
  })

  it('releases an agent lock through the repository release route', async () => {
    const calls = serve()
    const { w } = await open()
    w.getComponent(PynAgents).vm.$emit('releaseLock', 'ag1', {
      owner: 'acme',
      name: 'game',
      path: 'a.umap',
    })
    await flushPromises()
    const release = calls.find((c) => c.url === '/v1/repos/acme/game/release')!
    expect(release.body).toEqual({ path: 'a.umap' })
  })

  it('takes a lock over from the agent with a checkout that says so', async () => {
    const calls = serve()
    const { w } = await open()
    const page = w.getComponent(PynAgents)
    expect(page.props('takeable')).toBe(true)
    page.vm.$emit('takeOver', 'ag1', { owner: 'acme', name: 'game', path: 'a.umap' })
    await flushPromises()
    const taken = calls.find((c) => c.url === '/v1/repos/acme/game/checkout')!
    expect(taken.body).toEqual({ path: 'a.umap', take_over: true, base_commit: 'c'.repeat(40) })
  })

  it('links the tokens and agents pages to each other', async () => {
    serve()
    const { w: agents } = await open()
    expect(agents.getComponent(PynAgents).props('tokensHref')).toBe('/_/settings/tokens')
    const { w: tokens } = await open(TokensView as never)
    expect(tokens.getComponent({ name: 'PynTokens' }).props('agentsHref')).toBe(
      '/_/settings/agents',
    )
  })

  it('keeps agents out of the ordinary token list', async () => {
    serve()
    const { w } = await open(TokensView as never)
    expect(
      w
        .getComponent({ name: 'PynTokens' })
        .props('tokens')
        .map((t: { id: string }) => t.id),
    ).toEqual(['ci'])
  })
})

describe('settings navigation', () => {
  const nav = async () => {
    const router = makeRouter(createMemoryHistory())
    await router.push('/_/settings/tokens')
    await router.isReady()
    const w = mount(AccountView, { global: { plugins: [router], stubs: { RouterView: true } } })
    await flushPromises()
    return w
      .getComponent(PynAccountSettings)
      .props('items')
      .map((i: { id: string }) => i.id)
  }

  it('lists Agents beside the tokens when the server has agent tokens', async () => {
    serve()
    const ids = await nav()
    expect(ids.indexOf('agents')).toBe(ids.indexOf('tokens') + 1)
  })

  it('leaves it out for a server without them', async () => {
    serve({ agentTokens: false })
    expect(await nav()).not.toContain('agents')
  })
})

describe('agent capabilities', () => {
  const run = (answer: () => Promise<Response>) => {
    resetCapabilities()
    stubFetch(answer)
    return useAgentTokens()
  }

  it('reads a missing route as unsupported and keeps that', async () => {
    const a = run(() => json({ code: 'not_found', message: 'x' }, 404))
    await a.ready
    expect(a.supported.value).toBe(false)
  })

  it('asks again after any other failure', async () => {
    let n = 0
    const a = run(() =>
      n++ ? json({ agent_tokens: true }) : json({ code: 'x', message: 'x' }, 500),
    )
    await a.ready
    expect(a.supported.value).toBeUndefined()
    const b = useAgentTokens()
    await b.ready
    expect(b.supported.value).toBe(true)
  })
})
