import type { RouteLocationNormalized } from 'vue-router'
import { FRESH_CHECK_REQUIRED } from './fresh.state'

const CALLBACK_PATHS = new Set(['/login', '/sign-in'])

/** A link whose fresh check ran out returns to `/login?error=` (older servers: `/sign-in`); show it where linking starts. */
export function linkCheckGuard(to: Pick<RouteLocationNormalized, 'path' | 'query'>) {
  if (!CALLBACK_PATHS.has(to.path) || to.query.error !== FRESH_CHECK_REQUIRED) return true
  return { name: 'identities', query: { error: FRESH_CHECK_REQUIRED } }
}

/** Any failed link opened with a live session; a signed-out visitor's error stays on the sign-in page. */
export function linkFailureRedirect(to: Pick<RouteLocationNormalized, 'path' | 'query'>) {
  const { error } = to.query
  if (to.path !== '/login' || typeof error !== 'string' || !error) return null
  return { name: 'identities', query: { error } }
}

const INACTIVE = 'This account cannot link a sign-in right now, so nothing was linked.'

const LINK_ERRORS = new Map([
  [
    FRESH_CHECK_REQUIRED,
    'The second-factor check ran out while you were at the provider, so nothing was linked. Link the account again.',
  ],
  [
    'external_sign_in_failed',
    'The step at the provider did not complete: it was cancelled, took too long, or your session here ended. Nothing was linked. Link the account again.',
  ],
  [
    'external_identity_taken',
    'That provider account is already linked to another account here, so nothing was linked.',
  ],
  [
    'external_provider_unavailable',
    'The provider could not be reached, so nothing was linked. Try again later.',
  ],
  ['oidc_not_configured', 'This server has no external sign-in set up, so nothing was linked.'],
  ['account_disabled', INACTIVE],
  ['account_pending_deletion', INACTIVE],
  ['approval_pending', INACTIVE],
  ['email_not_verified', INACTIVE],
])

/** Storage and unlisted codes can follow a saved link, so the fallback does not claim otherwise. */
export function linkError(code: unknown): string {
  if (typeof code !== 'string' || !code) return ''
  return (
    LINK_ERRORS.get(code) ??
    'Linking did not finish. Check the list for the account, and link it again if it is missing.'
  )
}
