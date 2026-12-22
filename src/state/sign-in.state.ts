import type { LocationQueryValue, RouteMeta } from 'vue-router'

export const LOGIN_PATH = '/login'
export const SIGNUP_PATH = '/signup'
export const PLATFORM_LINK = { label: 'What is PYN?', href: '/platform' }
const SIGN_IN_ROUTES = new Set(['login', 'signup'])

interface Where {
  name?: string | symbol | null
  fullPath: string
  query: Record<string, LocationQueryValue | LocationQueryValue[] | undefined>
  matched: { meta: RouteMeta }[]
}

export const isSignInRoute = (to: Pick<Where, 'name'>) => SIGN_IN_ROUTES.has(String(to.name ?? ''))

/** The value as a same-origin path to return to after sign-in, or null when it is anything else. */
export function safeReturnTo(value: unknown): string | null {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return null
  // Browsers drop tabs and newlines and read "\" as "/", so "/\t/host" or "/\host" would leave the origin.
  if ([...value].some((c) => c === '\\' || c < ' ' || c === '\u007f')) return null
  const base = 'http://pyn.invalid'
  const url = new URL(value, base)
  if (url.origin !== base || SIGN_IN_ROUTES.has(url.pathname.slice(1))) return null
  return value
}

const RETURN_AFTER_SIGN_IN = ['/login/device', '/_/invitations', '/_/admin/accounts']

/** The `return_to` to follow after sign-in: only flows that need one; everything else lands on the dashboard. */
export function signInLanding(value: unknown): string {
  const back = safeReturnTo(value)
  if (!back) return '/'
  const path = new URL(back, 'http://pyn.invalid').pathname
  const kept = RETURN_AFTER_SIGN_IN.some((p) => path === p || path.startsWith(`${p}/`))
  return kept ? back : '/'
}

/** The sign-in (or sign-up) address that comes back to `path`; plain for the home page. */
export function signInHref(path: string, base = LOGIN_PATH): string {
  const back = safeReturnTo(path)
  return back && back !== '/' ? `${base}?return_to=${encodeURIComponent(back)}` : base
}

export interface SessionView {
  signedIn: boolean
  /** The server refuses signed-out reads, so its public pages would only show errors. */
  privateServer: boolean
  /** The build has a signed-out home page. */
  home: boolean
  /** The server takes sign-ups (open or by invitation). */
  registration: boolean
}

/** Whether a signed-out visitor may see this page in the public shell. */
export function openSignedOut(to: Where, s: Pick<SessionView, 'privateServer' | 'home'>): boolean {
  if (to.name === 'dashboard') return s.home
  if (to.matched.some((r) => r.meta.anyAccess === true)) return true
  return !s.privateServer && to.matched.some((r) => r.meta.public === true)
}

/** Where the session sends this page, or null to stay. */
export function sessionRedirect(to: Where, s: SessionView): string | null {
  const back = safeReturnTo(to.query.return_to)
  if (s.signedIn) return isSignInRoute(to) ? signInLanding(to.query.return_to) : null
  if (to.name === 'login' || to.name === 'verify-email') return null
  if (to.name === 'signup') return s.registration ? null : signInHref(back ?? '/')
  return openSignedOut(to, s) ? null : signInHref(to.fullPath)
}

/** Focuses the first empty field under `root`, else the first field. */
export function focusFirstField(root: HTMLElement | null | undefined): void {
  const fields = [
    ...(root?.querySelectorAll<HTMLInputElement>('input:not([type="checkbox"])') ?? []),
  ]
  ;(fields.find((f) => !f.value) ?? fields[0])?.focus()
}
