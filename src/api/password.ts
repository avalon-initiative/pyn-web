import { api, call } from './http'

/** Omit `current` to set a first password on an account that has none. */
export const changePassword = (current: string | undefined, next: string) =>
  call<void>(api.PUT('/v1/me/password', { body: { current, new: next } }))

/** Always answers 202 with no body, whether or not the account exists. */
export const requestPasswordReset = (account: string) =>
  call<void>(api.POST('/v1/password-reset', { body: { account } }))

/** The token travels as a path segment only; a 204 starts no session. */
export const resetPassword = (token: string, next: string) =>
  call<void>(
    api.POST('/v1/password-reset/{token}', { params: { path: { token } }, body: { new: next } }),
  )
