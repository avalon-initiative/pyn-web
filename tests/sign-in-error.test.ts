import { PynSecondFactor, PynSignIn } from '@avalon-initiative/pyn-common-ui'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../src/api/client'
import { describeSignInError } from '../src/state/error.state'
import { mountApp } from './helpers/app'
import { refuse, reply, stubFetch } from './helpers/http'

afterEach(() => vi.unstubAllGlobals())

const refused = new ApiError(
  401,
  'unauthenticated',
  'authentication failed: wrong user name or password',
)

describe('sign-in errors', () => {
  it('says plainly that the name or password is wrong, from the code', () => {
    expect(describeSignInError(refused)).toBe('Wrong user name or password.')
    expect(describeSignInError(new ApiError(401, 'unauthenticated', 'anything else'))).toBe(
      'Wrong user name or password.',
    )
  })

  it('keeps the message of other codes', () => {
    expect(describeSignInError(new ApiError(403, 'account_inactive', 'x'))).not.toBe(
      'Wrong user name or password.',
    )
    expect(describeSignInError(new ApiError(429, 'too_many_attempts', 'x'))).toMatch(/Too many/)
  })

  it('shows it on the page when a password sign-in is refused, at either step', async () => {
    let code = 'unauthenticated'
    stubFetch(async (url: string, init?: RequestInit) => {
      const line = `${init?.method ?? 'GET'} ${url.split('?')[0]}`
      if (line === 'GET /v1/setup') return reply(200, { initialised: true })
      if (line === 'GET /v1/registration') return reply(200, { registration: 'closed' })
      if (line === 'GET /v1/sign-in-options') return reply(200, { password: true, passkeys: false })
      if (line === 'POST /v1/session') return refuse(401, code, 'authentication failed: raw text')
      return refuse(401, 'unauthenticated')
    })
    const { w } = await mountApp('/')
    const credentials = { username: 'wendy', password: 'pw' }
    w.findComponent(PynSignIn).vm.$emit('sign-in', credentials)
    await flushPromises()
    expect(w.text()).toContain('Wrong user name or password.')
    expect(w.text()).not.toContain('raw text')

    code = 'second_factor_required'
    w.findComponent(PynSignIn).vm.$emit('sign-in', credentials)
    await flushPromises()
    code = 'unauthenticated'
    w.findComponent(PynSecondFactor).vm.$emit('submit', { kind: 'totp', code: '123456' })
    await flushPromises()
    expect(w.text()).toContain('Wrong user name or password.')
    expect(w.text()).not.toContain('raw text')
    w.unmount()
  })
})
