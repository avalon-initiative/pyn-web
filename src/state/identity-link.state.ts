import type { RouteLocationNormalized } from 'vue-router'
import { FRESH_CHECK_REQUIRED } from './fresh.state'

/** The server returns a link whose fresh check ran out to `/sign-in?error=`; show it where linking starts. */
export function linkCheckGuard(to: Pick<RouteLocationNormalized, 'path' | 'query'>) {
  if (to.path !== '/sign-in' || to.query.error !== FRESH_CHECK_REQUIRED) return true
  return { name: 'identities', query: { error: FRESH_CHECK_REQUIRED } }
}

export const linkCheckError = (error: unknown) =>
  error === FRESH_CHECK_REQUIRED
    ? 'The second-factor check ran out while you were at the provider, so nothing was linked. Link the account again.'
    : ''
