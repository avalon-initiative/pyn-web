import { afterEach, describe, expect, it, vi } from 'vitest'
import { profileHref } from '../src/state/links.state'
import { repo } from './fixtures/landing-data'
import { mountApp } from './helpers/app'
import { jsonLater as json, stubFetch } from './helpers/http'

afterEach(() => vi.unstubAllGlobals())

describe('profile links', () => {
  it('have the address of the account, except where the app uses it itself', () => {
    expect(profileHref('bob')).toBe('/bob')
    expect(profileHref('a/b?c')).toBe('/a%2Fb%3Fc')
    expect(profileHref('signin')).toBeUndefined()
    expect(profileHref('settings')).toBeUndefined()
  })

  it('open the profile of a lock holder in the app', async () => {
    const lock = {
      path: 'a.umap',
      owner: 'bob',
      acquired_at: '2026-10-08T10:00:00Z',
      expires_at: '2099-10-08T18:00:00Z',
    }
    stubFetch((url: string) => {
      const path = url.split('?')[0]!
      if (path === '/v1/session') return json({ user: 'alice', is_admin: false })
      if (path === '/v1/repos/acme/game') return json(repo)
      if (path === '/v1/repos/acme/game/me') return json({ permissions: ['read', 'lock'] })
      if (path === '/v1/repos/acme/game/locks') return json({ locks: [lock], next_after: null })
      return json({ code: 'not_found', message: 'x' }, 404)
    })
    const { w, router } = await mountApp('/acme/game/locks', document.body)
    const name = w.get('a[href="/bob"]')
    expect(name.text()).toBe('bob')
    await name.trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/bob'))
    w.unmount()
  })
})
