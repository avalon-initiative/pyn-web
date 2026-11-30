import { flushPromises } from '@vue/test-utils'
import { createMemoryHistory } from 'vue-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPynApp } from '../src/index'
import { makeRouter } from '../src/router'
import { openSignedOut } from '../src/state/sign-in.state'
import { COMMUNITY_FILES, REPOSITORIES } from '../src/state/site.state'

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

// No session, on a server in private access mode.
const privateSignedOut = (url: string): Response => {
  if (url === '/v1/setup') return reply(200, { initialised: true, access_mode: 'private' })
  if (url === '/v1/registration') return reply(200, { registration: 'closed' })
  if (url === '/v1/sign-in-options') return reply(200, { password: true })
  return reply(401, { code: 'unauthenticated', message: 'x' })
}

async function open(path: string) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => Promise.resolve(privateSignedOut(url))),
  )
  const history = createMemoryHistory()
  history.replace(path)
  const el = document.createElement('div')
  document.body.append(el)
  createPynApp(undefined, history).mount(el)
  await flushPromises()
  await flushPromises()
  return { el, path: () => history.location }
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('/about', () => {
  it('is its own route, open to signed-out visitors on any server', () => {
    const route = makeRouter(createMemoryHistory()).resolve('/about')
    expect(route.name).toBe('about')
    expect(openSignedOut(route, { privateServer: true, home: false })).toBe(true)
  })

  it('says what pyn is and links the repositories and community files', async () => {
    const { el, path } = await open('/about')
    expect(path()).toBe('/about')
    expect(el.querySelector('h1')?.textContent).toContain('lock what shouldn')
    expect(el.textContent).toContain('Apache 2.0')
    expect(el.textContent).toContain('never runs git or loads a git library')
    for (const { href } of [...REPOSITORIES, ...COMMUNITY_FILES])
      expect(el.querySelector(`main a[href="${href}"]`), href).not.toBeNull()
  })

  it('is linked from the signed-out top bar and the site footer', async () => {
    const { el } = await open('/platform')
    expect(el.querySelector('header a[href="/about"]')?.textContent).toContain('About')
    expect(el.querySelector('footer a[href="/about"]')).not.toBeNull()
  })
})
