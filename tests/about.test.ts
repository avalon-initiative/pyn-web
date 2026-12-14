import { flushPromises } from '@vue/test-utils'
import { createMemoryHistory } from 'vue-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPynApp } from '../src/index'
import { makeRouter } from '../src/router'
import { openSignedOut } from '../src/state/sign-in.state'
import { COMMUNITY_FILES, REPOSITORIES } from '../src/state/site.state'
import { reply, stubFetch } from './helpers/http'

// No session, on a server in private access mode.
const privateSignedOut = (url: string): Response => {
  if (url === '/v1/setup') return reply(200, { initialised: true, access_mode: 'private' })
  if (url === '/v1/registration') return reply(200, { registration: 'closed' })
  if (url === '/v1/sign-in-options') return reply(200, { password: true })
  return reply(401, { code: 'unauthenticated', message: 'x' })
}

async function open(path: string) {
  stubFetch((url: string) => Promise.resolve(privateSignedOut(url)))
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

  it('names the released VS Code extension and keeps engines for later', async () => {
    const { el } = await open('/about')
    expect(el.textContent).toContain('Version 0.1.2 of the VS Code extension is on the Marketplace')
    expect(el.querySelectorAll('[data-later], .pyn-card--later').length).toBeLessThanOrEqual(1)
    expect(el.textContent).toContain('Engine and content-tool extensions')
    expect(el.textContent).toMatch(/PYN is open source under the Apache 2.0 license/)
    expect(el.textContent).not.toMatch(/licence|\bpyn is\b/)
  })

  it('is linked from the site footer, not the signed-out top bar', async () => {
    const { el } = await open('/platform')
    expect(el.querySelector('header a[href="/about"]')).toBeNull()
    expect(el.querySelector('footer a[href="/about"]')).not.toBeNull()
  })
})
