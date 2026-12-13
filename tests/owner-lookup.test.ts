import { afterEach, describe, expect, it, vi } from 'vitest'
import { findOrg } from '../src/api/orgs'
import { restoreSession } from '../src/api/auth'
import { json, refuse, stubFetch } from './helpers/http'

afterEach(() => vi.unstubAllGlobals())

const acme = { id: 'o', name: 'acme', created_at: '2026-01-02T03:04:05Z', role: 'member' }

describe('owner lookup', () => {
  it('reads an organization through the owner lookup', async () => {
    const fetch = stubFetch(
      async (url: string) =>
        url === '/v1/owners/acme' ? json({ kind: 'org', name: 'acme' }) : json(acme),
      false,
    )
    expect((await findOrg('acme'))?.name).toBe('acme')
    expect(fetch.mock.calls.map(([u]) => u)).toEqual(['/v1/owners/acme', '/v1/orgs/acme'])
  })

  it('stops at a user and at an unknown name', async () => {
    const fetch = stubFetch(
      async (url: string) =>
        url === '/v1/owners/ada'
          ? json({ kind: 'user', name: 'ada' })
          : refuse(404, 'owner_not_found'),
      false,
    )
    expect(await findOrg('ada')).toBeNull()
    expect(await findOrg('nobody')).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('falls back to the organization lookup on an older server', async () => {
    stubFetch(async (url: string) =>
      url === '/v1/orgs/acme' ? json(acme) : refuse(404, 'org_not_found'),
    )
    expect((await findOrg('acme'))?.name).toBe('acme')
    expect(await findOrg('ada')).toBeNull()
  })
})

describe('restoring a session', () => {
  it('asks for an optional session and reads null as signed out', async () => {
    const fetch = stubFetch(async (_url: string) => json(null), false)
    expect(await restoreSession()).toBeNull()
    expect(fetch.mock.calls[0][0]).toBe('/v1/session?optional=true')
  })

  it('reads the 401 of an older server as signed out', async () => {
    stubFetch(async () => refuse(401, 'unauthenticated'), false)
    expect(await restoreSession()).toBeNull()
  })
})
