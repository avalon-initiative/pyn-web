import type { NavItem } from '@avalon-initiative/pyn-common-ui'
import type { RouteRecordRaw } from 'vue-router'
import type { AccountMenuItem, PynExtension } from '../types/extension.types'

/** Neither "_" nor "-" can be a user, organization or repository name, so nothing here can shadow `/:owner/:name`. */
export const EXTENSION_PREFIX = '/_/x'

/** Mirrors pyn-core's `account::RESERVED_NAMES`: no user or organization can take these. */
export const RESERVED_NAMES: readonly string[] = [
  '_',
  '-',
  'about',
  'admin',
  'api',
  'assets',
  'contact',
  'enterprise',
  'explore',
  'features',
  'healthz',
  'help',
  'login',
  'logout',
  'new',
  'notifications',
  'openapi',
  'orgs',
  'pricing',
  'privacy',
  'readyz',
  'register',
  'search',
  'security',
  'settings',
  'signup',
  'static',
  'status',
  'terms',
  'user',
  'users',
  'v1',
]

// Served by the app or the server itself.
const SERVED = new Set([
  '_',
  '-',
  'api',
  'assets',
  'healthz',
  'login',
  'logout',
  'openapi',
  'readyz',
  'register',
  'signup',
  'static',
  'v1',
])

/** Top-level names an extension's public page may take. */
export const PUBLIC_PAGE_NAMES: readonly string[] = RESERVED_NAMES.filter((n) => !SERVED.has(n))

const underPrefix = (path: string) =>
  path === EXTENSION_PREFIX || path.startsWith(`${EXTENSION_PREFIX}/`)

const internal = (href: string) => href.startsWith('/') && !href.startsWith('//')

/** Routes for the extension's public pages, open to signed-out visitors on any server. */
export const publicPageRoutes = (pages: PynExtension['publicPages'] = {}): RouteRecordRaw[] =>
  Object.entries(pages).map(([name, component]) => ({
    path: `/${name}`,
    name: `page-${name}`,
    component,
    meta: { public: true, anyAccess: true },
  }))

/** Throws on the first entry that would collide with a built-in route, name or nav id. */
export function validateExtension(
  ext: PynExtension,
  taken: { routeNames: Set<string>; navIds: Set<string> },
): void {
  const names = new Set(taken.routeNames)
  for (const r of publicPageRoutes(ext.publicPages)) {
    const name = r.path.slice(1)
    if (!PUBLIC_PAGE_NAMES.includes(name))
      throw new Error(`public page "${name}" must be one of: ${PUBLIC_PAGE_NAMES.join(', ')}`)
    names.add(r.name as string)
  }
  for (const r of ext.routes ?? []) {
    if (!underPrefix(r.path))
      throw new Error(`extra route "${r.path}" must be under ${EXTENSION_PREFIX}/`)
    if (r.alias) throw new Error(`extra route "${r.path}" must not declare an alias`)
    if (typeof r.name === 'string') {
      if (names.has(r.name)) throw new Error(`extra route name "${r.name}" is already used`)
      names.add(r.name)
    }
  }
  checkEntries([...(ext.navItems ?? []), ...(ext.accountMenuItems ?? [])], taken.navIds)
  // The signed-out bar is its own menu, so its ids only need to avoid the built-in ones.
  checkEntries(ext.signedOutNav ?? [], new Set([...taken.navIds, ...SIGNED_OUT_IDS]))
}

const SIGNED_OUT_IDS = ['home', 'explore', 'sign-in', 'sign-up']

function checkEntries(items: { id: string; href?: string }[], taken: Set<string>): void {
  const ids = new Set(taken)
  for (const item of items) {
    if (item.href && !internal(item.href))
      throw new Error(`entry "${item.id}" needs an internal href`)
    if (ids.has(item.id)) throw new Error(`entry id "${item.id}" is already used`)
    ids.add(item.id)
  }
}

/** The extra nav entry whose href is the current path or a parent of it. */
export function activeExtraNav(path: string, items: NavItem[]): string {
  const hit = items.find((i) => path === i.href || path.startsWith(`${i.href}/`))
  return hit?.id ?? ''
}

/** Runs the handler of the account-menu button with this id, if it has one. */
export function selectAccountItem(items: AccountMenuItem[], id: string): void {
  items.find((i) => i.id === id)?.onSelect?.()
}
