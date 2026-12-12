import type { Router } from 'vue-router'
import { RESERVED_NAMES } from './extension.state'

/** A plain left click that the app may handle in place of the browser. */
export const plainClick = (e: MouseEvent) =>
  !(e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)

/** The in-app path of a plain left click on a same-origin link, or null to let the browser handle it,
 * as it does for server addresses under /v1/. */
export function internalPath(e: MouseEvent, origin: string): string | null {
  if (!plainClick(e)) return null
  const a = (e.target as Element | null)?.closest?.('a')
  if (!a || a.target || a.hasAttribute('download')) return null
  const url = new URL(a.href, origin)
  if (url.origin !== origin || url.pathname.startsWith('/v1/')) return null
  return url.pathname + url.search + url.hash
}

/** Navigates in place on a plain click; other clicks keep the browser's default. */
export function followClick(router: Router, e: MouseEvent, path: string) {
  if (!plainClick(e)) return
  e.preventDefault()
  void router.push(path)
}

/** The profile page of an account; none for a name whose address the app uses itself. */
export const profileHref = (user: string): string | undefined =>
  RESERVED_NAMES.includes(user) ? undefined : `/${encodeURIComponent(user)}`
