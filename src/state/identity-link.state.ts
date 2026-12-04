import type { RouteLocationNormalized } from 'vue-router'
import { FRESH_CHECK_REQUIRED } from './fresh.state'

const CALLBACK_PATHS = new Set(['/login', '/sign-in'])

/** A link whose fresh check ran out returns to `/login?error=` (older servers: `/sign-in`); show it where linking starts. */
export function linkCheckGuard(to: Pick<RouteLocationNormalized, 'path' | 'query'>) {
  if (!CALLBACK_PATHS.has(to.path) || to.query.error !== FRESH_CHECK_REQUIRED) return true
  return { name: 'identities', query: { error: FRESH_CHECK_REQUIRED } }
}

export const linkCheckError = (error: unknown) =>
  error === FRESH_CHECK_REQUIRED
    ? 'The second-factor check ran out while you were at the provider, so nothing was linked. Link the account again.'
    : ''
