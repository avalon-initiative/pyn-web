import { flushPromises } from '@vue/test-utils'
import { createMemoryHistory } from 'vue-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPynApp } from '../src/index'
import { makeRouter } from '../src/router'
import { AGENTS_HREF, SITE_LINKS, siteFooterColumns, siteVersions } from '../src/state/site.state'
import { openSignedOut } from '../src/state/sign-in.state'
import { reply } from './helpers/http'

// No session, on a server in private access mode.
const privateSignedOut = (url: string): Response => {
  if (url === '/v1/setup') return reply(200, { initialised: true, access_mode: 'private' })
  if (url === '/v1/registration') return reply(200, { registration: 'closed' })
  if (url === '/v1/sign-in-options') return reply(200, { password: true })
  return reply(401, { code: 'unauthenticated', message: 'x' })
}

const signedIn = (url: string): Response => {
  if (url.split('?')[0] === '/v1/session') return reply(200, { user: 'alice', csrf_token: 'c' })
  if (url === '/v1/me') return reply(200, { user: 'alice', admin: false })
  if (url === '/v1/setup') return reply(200, { initialised: true })
  if (url === '/v1/repos' || url === '/v1/orgs') return reply(200, [])
  return reply(404, { code: 'not_found', message: 'x' })
}

async function open(path: string, server: (url: string) => Response) {
  const fetch = vi.fn((url: string) => Promise.resolve(server(url)))
  vi.stubGlobal('fetch', fetch)
  const history = createMemoryHistory()
  history.replace(path)
  const el = document.createElement('div')
  document.body.append(el)
  createPynApp(undefined, history).mount(el)
  await flushPromises()
  await flushPromises()
  return { el, fetch, path: () => history.location }
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('/platform', () => {
  const route = makeRouter(createMemoryHistory()).resolve('/platform')

  it('is its own route, open to signed-out visitors on any server', () => {
    expect(route.name).toBe('platform')
    expect(openSignedOut(route, { privateServer: true, home: false })).toBe(true)
    expect(route.meta.flush).toBe(true)
  })

  it('renders on a private server for a signed-out visitor, with the site footer', async () => {
    const { el, path } = await open('/platform', privateSignedOut)
    expect(path()).toBe('/platform')
    expect(el.querySelector('h1')?.textContent).toContain('Lock deliberately')
    expect(el.textContent).toContain('Shared or exclusive, path by path')
    expect(el.textContent).toContain('pyn lock art/hero.psd')
    expect(el.textContent).toContain('Self-host in minutes')
    expect(el.textContent).toContain('it never runs git or loads a git library')
    expect(el.querySelector('#install')).not.toBeNull()
    expect(el.querySelector('footer a[href="/platform"]')).not.toBeNull()
  })

  it('has a coding agents section right after the hero, before Policy', async () => {
    const { el } = await open('/platform', privateSignedOut)
    const agents = el.querySelector('#agents')!
    expect(agents.textContent).toContain('Give every coding agent its own locks')
    expect(agents.textContent).toContain('a lock is enforced by the server')
    expect(agents.textContent).toContain('lock_held (409)')
    expect(agents.querySelector(`a[href="${SITE_LINKS.agents}"]`)?.textContent).toContain(
      'Set up an agent',
    )
    expect(el.textContent).not.toMatch(/\bAI\b/)
    const text = el.textContent ?? ''
    expect(text.indexOf('Give every coding agent')).toBeGreaterThan(
      text.indexOf('Lock deliberately'),
    )
    expect(text.indexOf('Give every coding agent')).toBeLessThan(
      text.indexOf('Shared or exclusive, path by path'),
    )
  })

  it('scrolls to the section when the footer link is followed from another page', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      bottom: 5000,
    } as DOMRect)
    const { el } = await open('/about', privateSignedOut)
    expect(el.querySelector(`footer a[href="${AGENTS_HREF}"]`)?.textContent).toBe('Coding agents')
    el.querySelector<HTMLAnchorElement>(`footer a[href="${AGENTS_HREF}"]`)!.click()
    await flushPromises()
    await flushPromises()
    expect(scroll).toHaveBeenCalledWith({ block: 'start' })
  })

  it('needs no API call of its own', async () => {
    const { fetch } = await open('/platform', privateSignedOut)
    const baseline = new Set(fetch.mock.calls.map(([url]) => url))
    document.body.innerHTML = ''
    const other = await open('/login', privateSignedOut)
    for (const url of baseline) expect(other.fetch.mock.calls.map(([u]) => u)).toContain(url)
  })

  it('keeps About out of the signed-out top bar', async () => {
    const { el } = await open('/platform', privateSignedOut)
    expect(el.querySelector('header a[href="/about"]')).toBeNull()
  })

  it('links Platform from the signed-out top bar', async () => {
    const { el } = await open('/_/explore', (url) =>
      url === '/v1/setup' ? reply(200, { initialised: true }) : privateSignedOut(url),
    )
    expect(el.querySelector('header a[href="/platform"]')?.textContent).toContain('Platform')
  })

  it('shows the slim bar, not the site footer, to a signed-in visitor', async () => {
    const { el } = await open('/platform', signedIn)
    expect(el.textContent).toContain('Built for teams that mix code and art')
    expect(el.querySelector('[data-slim-footer]')).not.toBeNull()
    expect(el.querySelector('footer a[href="/_/explore"]')).toBeNull()
  })
})

describe('documentation links', () => {
  it('point at the documentation site, never at Markdown on GitHub', () => {
    const docs = [
      SITE_LINKS.docs,
      SITE_LINKS.gettingStarted,
      SITE_LINKS.modes,
      SITE_LINKS.commands,
      SITE_LINKS.install,
      SITE_LINKS.agents,
    ]
    for (const href of docs) expect(href).toMatch(/^https:\/\/docs\.pynlab\.cloud\//)
    for (const href of docs.slice(1)) expect(href).toContain('/server/latest/')
    expect(SITE_LINKS.docs).toBe('https://docs.pynlab.cloud/')
  })
})

describe('site footer', () => {
  it('drops the support link when the host hides it', () => {
    const hrefs = (s: boolean) => siteFooterColumns(s).flatMap((c) => c.links.map((l) => l.label))
    expect(hrefs(true)).toContain('Support PYN')
    expect(hrefs(false)).not.toContain('Support PYN')
  })

  it('formats the version line', () => {
    expect(siteVersions('0.3.1', 'v0.3.0')).toBe('web v0.3.1 · server v0.3.0')
    expect(siteVersions('0.3.1')).toBe('web v0.3.1')
  })
})
