let csrfToken = ''
let accessToken = ''

export function setCsrfToken(token: string): void {
  csrfToken = token
}

/** The token of the access session this page shows; empty when it shows the person's own account. */
export function setAccessToken(token: string): void {
  accessToken = token
}

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS'])
// Leaving and signing out only give access up, and the web session's own token always does for them.
const GIVES_UP = new Set(['/v1/session', '/v1/session/access'])

/** The CSRF header: an access session's token goes on reads too, so the page is never answered as anyone else. */
export function csrfHeaders(method: string, path = ''): Record<string, string> {
  const verb = method.toUpperCase()
  const own = SAFE.has(verb) ? '' : csrfToken
  const token = verb === 'DELETE' && GIVES_UP.has(path) ? csrfToken : accessToken || own
  return token ? { 'X-Pyn-CSRF': token } : {}
}
