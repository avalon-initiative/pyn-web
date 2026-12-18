import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, refuse, reply, stubFetch } from './helpers/http'
import { mountApp } from './helpers/app'

const repo = {
  id: 'r1',
  owner: 'ann',
  name: 'game',
  visibility: 'public',
  lease_hours: 8,
  created_at: '2026-10-01T09:00:00Z',
  star_count: 0,
  starred: false,
  watcher_count: 0,
  watching: null,
}

function serve(missing: (path: string) => Response | undefined) {
  stubFetch(async (url: string, init?: RequestInit) => {
    const path = url.split('?')[0]
    const line = `${init?.method ?? 'GET'} ${path}`
    const refused = missing(path)
    if (refused) return refused
    if (line === 'GET /v1/setup') return reply(200, { initialised: true, access_mode: 'public' })
    if (line === 'GET /v1/session') return reply(200, { user: 'wendy', csrf_token: 't' })
    if (line === 'GET /v1/me') return reply(200, { id: 'a', user: 'wendy' })
    if (path === '/v1/repos/ann/game') return json(repo)
    if (path === '/v1/repos/ann/game/me') return json({ permissions: ['read'] })
    if (path.endsWith('/branches')) return json([{ name: 'main', default: true }])
    if (path.startsWith('/v1/orgs/')) return refuse(404, 'org_not_found')
    if (path === '/v1/repos' || path.startsWith('/v1/me/')) return json([])
    return refuse(404, 'not_found')
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

async function open(path: string) {
  const el = document.createElement('div')
  document.body.append(el)
  const { w } = await mountApp(path, el)
  await flushPromises()
  return w
}

const NOT_FOUND = 'Page not found'

describe('addresses that lead nowhere', () => {
  it('shows the not-found page for an owner that does not exist', async () => {
    serve((p) => (p === '/v1/users/nobody' ? refuse(404, 'user_not_found') : undefined))
    expect(await open('/nobody').then((w) => w.text())).toContain(NOT_FOUND)
  })

  it('shows the same page for a repository that does not exist or is hidden', async () => {
    serve((p) => (p.startsWith('/v1/repos/ann/game') ? refuse(404, 'repo_not_found') : undefined))
    expect(await open('/ann/game').then((w) => w.text())).toContain(NOT_FOUND)
  })

  it('shows it for a pull request that does not exist', async () => {
    serve((p) =>
      p === '/v1/repos/ann/game/pulls/99' ? refuse(404, 'pull_request_not_found') : undefined,
    )
    expect(await open('/ann/game/pulls/99').then((w) => w.text())).toContain(NOT_FOUND)
  })

  it('still shows an error when the server fails', async () => {
    serve((p) => (p === '/v1/users/nobody' ? refuse(500, 'internal', 'broken') : undefined))
    const text = await open('/nobody').then((w) => w.text())
    expect(text).toContain('broken')
    expect(text).not.toContain(NOT_FOUND)
  })

  it('still shows an error for a failed pull request or repository', async () => {
    serve((p) =>
      p.startsWith('/v1/repos/ann/game/pulls') ? refuse(500, 'internal', 'down') : undefined,
    )
    const text = await open('/ann/game/pulls/99').then((w) => w.text())
    expect(text).toContain('down')
    expect(text).not.toContain(NOT_FOUND)
  })
})
