import { describe, expect, it } from 'vitest'
import { ApiError } from '../src/api/client'
import { describeSignInError } from '../src/state/error.state'
import { useSignInForm } from '../src/state/sign-in-form.state'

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

  it('shows it on the form when a password sign-in is refused', async () => {
    const form = useSignInForm()
    await form.attempt(
      async () => {
        throw refused
      },
      (e) => describeSignInError(e),
    )
    expect(form.error.value).toBe('Wrong user name or password.')
  })
})
