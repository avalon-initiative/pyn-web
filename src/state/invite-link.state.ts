import type { LocationQuery, RouteLocationNormalizedLoaded } from 'vue-router'

type Where = Pick<RouteLocationNormalizedLoaded, 'path' | 'hash' | 'query'>

/** The code of a sign-up link: `#invite=` as generated, or `?invite=` as typed by hand. */
export function inviteFromAddress(to: Where): string | undefined {
  const fromHash = new URLSearchParams(to.hash.slice(1)).get('invite')
  const fromQuery = typeof to.query.invite === 'string' ? to.query.invite : ''
  return fromHash || fromQuery || undefined
}

/** The same address without the code, to replace it once read. */
export function withoutInvite(to: Where): { path: string; query: LocationQuery; hash: string } {
  const query = { ...to.query }
  delete query.invite
  const hash = new URLSearchParams(to.hash.slice(1)).has('invite') ? '' : to.hash
  return { path: to.path, query, hash }
}
