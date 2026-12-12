import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { repo as repoInfo, rootListing, summary } from './fixtures/landing-data'
import { jsonLater as json, stubFetch } from './helpers/http'
import { mountApp } from './helpers/app'

const repo = { ...repoInfo, owner: 'acme', name: 'game' }

async function open(extra: object) {
  stubFetch((url: string) => {
    const [path] = url.split('?') as [string]
    if (path === '/v1/session')
      return json({ user: 'bob', csrf_token: 't', expires_at: '2030-01-01T00:00:00Z' })
    if (path === '/v1/setup') return json({ initialised: true })
    if (path === '/v1/me') return json({ user: 'bob', admin: false })
    if (path === '/v1/server') return json({ version: '0', revision: 'x' })
    if (path === '/v1/repos/acme/game') return json({ ...repo, ...extra })
    if (path === '/v1/repos/acme/game/me') return json({ permissions: ['read'] })
    if (path === '/v1/repos/acme/game/commits') return json({ commits: [], next_before: null })
    if (path === '/v1/repos/acme/game/usage')
      return json({ stored_bytes: 1, lfs_bytes: 0, revisions: 1, files: 1, storage_cap: null })
    if (path === '/v1/repos/acme/game/branches') return json({ branches: [], next_after: null })
    if (path === '/v1/repos/acme/game/tree') return json(rootListing)
    if (path === '/v1/repos/acme/game/summary') return json(summary)
    if (path === '/v1/repos/acme/game/locks') return json({ locks: [], next_after: null })
    if (path === '/v1/orgs/acme') return json({ code: 'org_not_found' }, 404)
    if (path.startsWith('/v1/owners/')) return json({ frozen: false })
    return json({ code: 'not_found', message: 'x' }, 404)
  })
  const { w } = await mountApp('/acme/game/insights')
  await flushPromises()
  return w.find('[data-lock-limit]')
}

afterEach(() => vi.unstubAllGlobals())

describe('repository details lock limit', () => {
  it('names the server default', async () => {
    const row = await open({ max_locks_per_user: 5, max_locks_set_by_policy: false })
    expect(row.text()).toContain('Lock limit 5 per person')
    expect(row.text()).toContain('server default')
  })

  it('names the repository setting', async () => {
    const row = await open({
      max_locks_per_user: 3,
      max_locks_per_user_setting: 3,
      max_locks_set_by_policy: false,
    })
    expect(row.text()).toContain('repository setting')
  })

  it('names the policy file', async () => {
    const row = await open({ max_locks_per_user: 2, max_locks_set_by_policy: true })
    expect(row.text()).toContain('set in pyn.toml')
  })
})
