import type { NavItem } from '@avalon-initiative/pyn-common-ui'
import type { Component } from 'vue'
import type { RouteRecordRaw } from 'vue-router'
import type {
  AccountMenuItem,
  InviteAction,
  PublicPage,
  PynExtension,
} from '../types/extension.types'
import { SITE_NAV } from './site.state'
import { isLanguageTag } from './language.state'
import en from '../locales/en.json'
import { checkMessages } from './extension-texts.state'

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
  'platform',
  'pricing',
  'privacy',
  'readyz',
  'register',
  'search',
  'security',
  'settings',
  'sign-in',
  'sign-up',
  'signin',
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
  'about',
  'api',
  'assets',
  'healthz',
  'login',
  'logout',
  'openapi',
  'platform',
  'readyz',
  'register',
  'sign-in',
  'sign-up',
  'signin',
  'signup',
  'static',
  'v1',
])

/** Top-level names an extension's public page may take. */
export const PUBLIC_PAGE_NAMES: readonly string[] = RESERVED_NAMES.filter((n) => !SERVED.has(n))

const underPrefix = (path: string) =>
  path === EXTENSION_PREFIX || path.startsWith(`${EXTENSION_PREFIX}/`)

const internal = (href: string) => href.startsWith('/') && !href.startsWith('//')

/** Normalizes a page given as a bare component. */
export const publicPage = (page: Component | PublicPage): PublicPage =>
  typeof page === 'object' && 'component' in page
    ? (page as PublicPage)
    : { component: page as Component }

/** Routes for the extension's public pages, open to signed-out visitors on any server. */
export const publicPageRoutes = (pages: PynExtension['publicPages'] = {}): RouteRecordRaw[] =>
  Object.entries(pages).map(([name, page]) => {
    const { component, flush } = publicPage(page)
    return {
      path: `/${name}`,
      name: `page-${name}`,
      component,
      meta: { public: true, anyAccess: true, flush: flush === true },
    }
  })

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
  checkEntries(ext.signedOutNav ?? [], new Set([...taken.navIds, ...SIGNED_OUT_IDS]), true)
  for (const link of ext.footerLinks ?? []) {
    if (!link.label.trim()) throw new Error(`footer link "${link.href}" needs a label`)
    if (!internal(link.href) && !/^(https:\/\/|mailto:)/i.test(link.href))
      throw new Error(`footer link "${link.label}" needs an internal, https or mailto href`)
  }
  checkTexts(ext.texts)
  const invite = ext.inviteAction
  if (invite && !invite.label.trim()) throw new Error('inviteAction needs a label')
  if (invite && !internal(invite.href)) throw new Error('inviteAction needs an internal href')
}

const TEXT_KEYS = ['namespace', 'languages']

function checkTexts(texts: PynExtension['texts']): void {
  if (!texts) return
  for (const key of Object.keys(texts))
    if (!TEXT_KEYS.includes(key)) throw new Error(`texts: unknown field "${key}"`)
  if (!/^[a-z][A-Za-z0-9]*$/.test(texts.namespace ?? ''))
    throw new Error('texts.namespace must be camelCase, such as "cloud"')
  if (texts.namespace in en)
    throw new Error(`texts.namespace "${texts.namespace}" is already used by the app`)
  for (const lang of Object.keys(texts.languages ?? {}))
    if (!isLanguageTag(lang)) throw new Error(`texts language "${lang}" is not a language tag`)
  checkMessages(texts)
}

const INVITE_ID = 'request-invite'
const SIGNED_OUT_IDS = [
  'home',
  'explore',
  'sign-in',
  'sign-up',
  INVITE_ID,
  'about',
  ...SITE_NAV.map((l) => l.id),
]

/** An absolute https address with a host and no credentials or backslashes. */
function plainHttps(href: string): boolean {
  if (!/^https:\/\/[^/\\\s]/i.test(href) || href.includes('\\')) return false
  const url = URL.parse(href)
  return !!url?.hostname && !url.username && !url.password
}

function checkEntries(
  items: { id: string; href?: string }[],
  taken: Set<string>,
  allowHttps = false,
): void {
  const ids = new Set(taken)
  for (const item of items) {
    if (item.href && !internal(item.href) && !(allowHttps && plainHttps(item.href)))
      throw new Error(`entry "${item.id}" needs an internal${allowHttps ? ' or https' : ''} href`)
    if (ids.has(item.id)) throw new Error(`entry id "${item.id}" is already used`)
    ids.add(item.id)
  }
}

/** Runs the handler of the account-menu button with this id, if it has one. */
export function selectAccountItem(items: AccountMenuItem[], id: string): void {
  items.find((i) => i.id === id)?.onSelect?.()
}

/** The signed-out top bar: site links, the build's links, then Sign up (open server) or the invite link (invite-only). */
export function signedOutBar(
  registration: string | undefined,
  signUpHref: string,
  ext: { signedOutNav: NavItem[]; inviteAction?: InviteAction },
): { signUpHref?: string; links: NavItem[] } {
  const invite =
    registration === 'invite' && ext.inviteAction ? [{ id: INVITE_ID, ...ext.inviteAction }] : []
  return {
    signUpHref: registration === 'open' ? signUpHref : undefined,
    links: [...SITE_NAV, ...ext.signedOutNav, ...invite],
  }
}
