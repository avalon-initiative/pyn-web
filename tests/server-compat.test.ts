import { PynTopBar } from '@avalon-initiative/pyn-common-ui'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { onPendingDeletion } from '../src/state/pending.state'
import { compareVersions, minServerVersion, serverTooOld } from '../src/state/server-compat.state'
import { reply, stubFetch } from './helpers/http'
import { mountApp } from './helpers/app'

describe('compareVersions', () => {
  it('compares X.Y.Z numerically', () => {
    expect(compareVersions('0.1.4', '0.1.5')).toBe(-1)
    expect(compareVersions('0.1.10', '0.1.9')).toBe(1)
    expect(compareVersions('1.0.0', '0.9.9')).toBe(1)
    expect(compareVersions('0.1.5', '0.1.5')).toBe(0)
  })

  it('ignores a pre-release suffix and a leading v', () => {
    expect(compareVersions('0.1.5-alpha', '0.1.5')).toBe(0)
    expect(compareVersions('v0.1.6-rc1', '0.1.5')).toBe(1)
    expect(compareVersions('0.1.4-alpha', '0.1.5')).toBe(-1)
  })

  it('is null for anything that is not a version', () => {
    expect(compareVersions('', '0.1.5')).toBeNull()
    expect(compareVersions('dev', '0.1.5')).toBeNull()
    expect(compareVersions('0.1', '0.1.5')).toBeNull()
  })
})

describe('serverTooOld', () => {
  it('is true only for a strictly older server', () => {
    expect(serverTooOld('0.1.4', '0.1.5')).toBe(true)
    expect(serverTooOld('0.1.5', '0.1.5')).toBe(false)
    expect(serverTooOld('0.2.0', '0.1.5')).toBe(false)
  })

  it('is false for a pre-release of an equal or newer version', () => {
    expect(serverTooOld('0.1.5-alpha', '0.1.5')).toBe(false)
    expect(serverTooOld('0.1.6-alpha', '0.1.5')).toBe(false)
  })

  it('is false when the server reports no or an unreadable version', () => {
    expect(serverTooOld(undefined, '0.1.5')).toBe(false)
    expect(serverTooOld('', '0.1.5')).toBe(false)
    expect(serverTooOld('weird', '0.1.5')).toBe(false)
  })

  it('reads the minimum from min-server.json', () => {
    expect(minServerVersion).toMatch(/^\d+\.\d+\.\d+$/)
  })
})

async function openWith(serverVersion: string | undefined, admin = true) {
  const routes: Record<string, unknown> = {
    '/v1/setup': { initialised: true },
    '/v1/registration': { registration: 'closed' },
    '/v1/session': { user: 'wendy', csrf_token: 't' },
    '/v1/me': { id: 'a', user: 'wendy', admin },
    '/v1/repos': [],
    '/v1/orgs': [],
    '/v1/invitations': [],
    '/v1/account/deletion': { window_days: 30, pending: false, user: 'wendy' },
    '/v1/capabilities': { local_commits: true, version: serverVersion, revision: 'abc' },
  }
  stubFetch((url: string) => {
    const body = routes[url.split('?')[0]]
    return Promise.resolve(
      body === undefined ? reply(404, { code: 'not_found', message: 'x' }) : reply(200, body),
    )
  })
  const { w } = await mountApp('/')
  return w
}

const warning = (w: Awaited<ReturnType<typeof openWith>>) =>
  w.findComponent(PynTopBar).props('warning')

afterEach(() => {
  vi.unstubAllGlobals()
  onPendingDeletion(null)
})

describe('outdated server notice', () => {
  it('warns an administrator in the top bar when the server is older than min_server', async () => {
    const w = await openWith('0.0.1')
    const shown = warning(w)
    expect(shown?.title).toBe('Server update available')
    expect(shown?.body).toContain(minServerVersion)
    expect(shown?.body).toContain('0.0.1')
    expect(w.text()).not.toContain('Server update')
  })

  it('tells nobody but an administrator', async () => {
    const w = await openWith('0.0.1', false)
    expect(warning(w)).toBeUndefined()
    expect(w.text()).not.toContain('Server update')
  })

  it('stays quiet for a newer server, no version, or an equal pre-release', async () => {
    for (const v of ['99.0.0', undefined, `${minServerVersion}-alpha`]) {
      expect(warning(await openWith(v))).toBeUndefined()
    }
  })
})
