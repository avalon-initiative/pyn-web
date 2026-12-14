import { flushPromises } from '@vue/test-utils'
import { createMemoryHistory } from 'vue-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPynApp } from '../src/index'
import { reply } from './helpers/http'

async function homeLink(user: string | null): Promise<string | undefined> {
  const server = (url: string): Response => {
    const path = url.split('?')[0]
    if (path === '/v1/setup') return reply(200, { initialised: true, access_mode: 'public' })
    if (path === '/v1/registration') return reply(200, { registration: 'closed' })
    if (user && path === '/v1/session') return reply(200, { user, csrf_token: 'c' })
    if (user && path === '/v1/me') return reply(200, { user, admin: false })
    if (path === '/v1/repos' || path === '/v1/orgs') return reply(200, [])
    return user
      ? reply(404, { code: 'not_found', message: 'x' })
      : reply(401, { code: 'unauthenticated', message: 'x' })
  }
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => Promise.resolve(server(url))),
  )
  const history = createMemoryHistory()
  history.replace('/_/nothing')
  const el = document.createElement('div')
  document.body.append(el)
  createPynApp(undefined, history).mount(el)
  await flushPromises()
  await flushPromises()
  return el.querySelector('main [role="alert"] a[href="/"]')?.textContent?.trim()
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('the not-found page', () => {
  it('offers a visitor the home page', async () => {
    expect(await homeLink(null)).toBe('Go to the home page')
  })

  it('offers a signed-in person their repositories', async () => {
    expect(await homeLink('alice')).toBe('Back to your repositories')
  })
})
