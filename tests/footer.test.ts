import { flushPromises } from '@vue/test-utils'
import { createMemoryHistory } from 'vue-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { createPynApp, EXTENSION_PREFIX } from '../src/index'
import type { PynExtension } from '../src/index'
import { clearActing } from '../src/state/acting.state'
import { applyHostConfig, parseHostConfig } from '../src/state/host-config.state'
import { SITE_LINKS } from '../src/state/site.state'
import { reply, stubFetch } from './helpers/http'

const signedIn = (url: string) => {
  if (url === '/v1/session') return reply(200, { user: 'alice', csrf_token: 'c' })
  if (url === '/v1/me') return reply(200, { user: 'alice', admin: true })
  if (url === '/v1/setup') return reply(200, { initialised: true })
  if (url === '/v1/capabilities') return reply(200, { version: '99.0.0', revision: 'b41c0de' })
  if (url === '/v1/repos' || url === '/v1/orgs') return reply(200, [])
  return reply(404, { code: 'not_found', message: 'x' })
}

const signedOut = (url: string) => {
  if (url === '/v1/setup') return reply(200, { initialised: true })
  return reply(401, { code: 'unauthenticated', message: 'x' })
}

const Footer = defineComponent({ setup: () => () => h('div', { id: 'site-footer' }, 'legal') })
const Page = defineComponent({ setup: () => () => h('section', 'page') })

async function open(path: string, ext?: PynExtension, server = signedIn, hostConfig?: unknown) {
  stubFetch((url: string) => Promise.resolve(server(url)))
  const history = createMemoryHistory()
  history.replace(path)
  const el = document.createElement('div')
  document.body.append(el)
  const app = createPynApp(ext, history)
  if (hostConfig !== undefined)
    applyHostConfig(app, parseHostConfig(hostConfig), document.createElement('html'))
  app.mount(el)
  await flushPromises()
  await flushPromises()
  return el
}

const bar = (el: HTMLElement) => el.querySelector<HTMLElement>('[data-slim-footer]')
const links = (el: HTMLElement) =>
  [...bar(el)!.querySelectorAll('nav a')].map((a) => [a.textContent, a.getAttribute('href')])
const standard = [
  ['Documentation', SITE_LINKS.docs],
  ['Contact', SITE_LINKS.contact],
]

afterEach(() => {
  document.body.innerHTML = ''
  clearActing()
  vi.unstubAllGlobals()
})

describe('signed-in footer', () => {
  it.each(['/', '/platform', '/about', '/_/explore', '/_/admin/accounts', '/_/settings/profile'])(
    'is the one slim bar on %s',
    async (path) => {
      const el = await open(path)
      expect(el.querySelectorAll('footer')).toHaveLength(1)
      expect(links(el)).toEqual(standard)
      expect(bar(el)!.textContent).toContain('Avalon Initiative')
      expect(bar(el)!.querySelector('[data-support-button]')).not.toBeNull()
    },
  )

  it('shows both versions and flags a mismatch', async () => {
    const footer = bar(await open('/'))!
    expect(footer.textContent).toContain('web v')
    expect(footer.textContent).toContain('server v99.0.0')
    expect(footer.getAttribute('data-mismatch')).toBe('true')
    expect(footer.getAttribute('title')).toContain('b41c0de')
  })

  it.each([
    '/alice/game',
    '/alice/game/locks',
    '/alice/game/pulls/1',
    '/alice/game/settings/rules',
  ])('is absent on the repository page %s', async (path) => {
    const el = await open(path, { footer: Footer })
    expect(el.querySelector('#pyn-main')).not.toBeNull()
    expect(el.querySelector('footer')).toBeNull()
    expect(el.querySelector('#site-footer')).toBeNull()
  })

  it('hides the support button when the host or the build turns it off', async () => {
    const host = await open('/', undefined, signedIn, { support: false })
    expect(bar(host)).not.toBeNull()
    expect(host.querySelector('[data-support-button]')).toBeNull()
    document.body.innerHTML = ''
    const build = await open('/', { support: false })
    expect(build.querySelector('[data-support-button]')).toBeNull()
  })

  it('lists a build links after Contact', async () => {
    const footerLinks = [
      { label: 'Status', href: 'https://status.example.org' },
      { label: 'Terms', href: '/terms' },
    ]
    const el = await open('/', { footerLinks })
    expect(links(el)).toEqual([...standard, ...footerLinks.map((l) => [l.label, l.href] as const)])
  })

  it('leaves out reserved-prefix links while acting as an account', async () => {
    const session = {
      id: 's1',
      admin: 'root',
      reason: 'support_request',
      expires_at: new Date(Date.now() + 3_600_000).toISOString(),
      csrf_token: 'pyna_access',
    }
    const el = await open(
      '/',
      {
        footerLinks: [
          { label: 'Usage', href: `${EXTENSION_PREFIX}/usage` },
          { label: 'Terms', href: '/terms' },
        ],
      },
      (url) =>
        url === '/v1/me'
          ? reply(200, { user: 'bob', admin: false, access_session: session })
          : signedIn(url),
    )
    expect(links(el)).toEqual([...standard, ['Terms', '/terms']])
  })

  it('points Contact at a build contact page', async () => {
    const el = await open('/', { publicPages: { contact: Page } })
    expect(links(el)[1]).toEqual(['Contact', '/contact'])
  })

  it('rejects a footer link without a label or with an unsafe address', () => {
    const build = (label: string, href: string) => () =>
      createPynApp({ footerLinks: [{ label, href }] })
    expect(build(' ', '/terms')).toThrow(/label/)
    for (const href of ['http://example.org', '//example.org', 'javascript:alert(1)'])
      expect(build('X', href)).toThrow(/href/)
    expect(build('Mail', 'mailto:team@example.org')).not.toThrow()
  })
})

describe('signed-out footer', () => {
  it('keeps the site footer and takes no slim bar or build links', async () => {
    const footerLinks = [{ label: 'Status', href: `${EXTENSION_PREFIX}/status` }]
    const el = await open('/platform', { footerLinks }, signedOut)
    expect(el.querySelector('footer a[href="/_/explore"]')).not.toBeNull()
    expect(bar(el)).toBeNull()
    expect(el.textContent).not.toContain('Status')
  })

  it('keeps the build footer', async () => {
    const el = await open('/platform', { footer: Footer }, signedOut)
    expect(el.querySelector('#site-footer')).not.toBeNull()
    expect(bar(el)).toBeNull()
  })
})
