import { VIEWED_KEY } from './pull-diff.state'
import { RECENT_KEY } from './recent.state'

// Keys that name private repositories, files or pull requests; preferences and the remembered user name stay.
const PRIVATE_PREFIXES = [RECENT_KEY, VIEWED_KEY]

export function clearPrivateStorage() {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '')
    for (const key of keys)
      if (PRIVATE_PREFIXES.some((p) => key.startsWith(p))) localStorage.removeItem(key)
  } catch {
    // storage unavailable: nothing was kept
  }
}

let appLoading = false

/** True once the app itself is loading a new page, which unsent-text guards must not hold up. */
export const appIsReloading = () => appLoading

/** Loads `href` as a new page, so no module state of the signed-out session survives. */
export function reloadAt(href: string) {
  appLoading = true
  window.location.assign(href)
}
