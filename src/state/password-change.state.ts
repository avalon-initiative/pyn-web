import { ref } from 'vue'
import type { NavigationGuard, RouteLocationNormalizedLoaded, Router } from 'vue-router'
import { isSignInRoute, safeReturnTo } from './sign-in.state'

/** True while an administrator's one-time password is still the account's password. */
export const passwordChangeRequired = ref(false)

export const PASSWORD_CHANGE_REASON =
  'An administrator set a one-time password for this account. Choose your own password now to continue.'

/** Confirms a finished required change on the page it returns to, until the next navigation. */
export const passwordChanged = ref(false)

let returnPath = '/'

/** Keeps the page the person was going to, or the one the sign-in page would have opened. */
export function keepReturnPath(
  to: Pick<RouteLocationNormalizedLoaded, 'name' | 'fullPath' | 'query'>,
) {
  if (to.name === 'password') return
  returnPath = isSignInRoute(to) ? (safeReturnTo(to.query.return_to) ?? '/') : to.fullPath
}

export function forgetReturnPath() {
  returnPath = '/'
}

export async function leaveChangedPassword(router: Router) {
  const path = returnPath
  forgetReturnPath()
  await router.replace(path)
  passwordChanged.value = true
  const stop = router.afterEach(() => {
    passwordChanged.value = false
    stop()
  })
}

/** The server does not enforce the change, so every other page sends the person here until it is done. */
export const passwordChangeGuard: NavigationGuard = (to) => {
  if (!passwordChangeRequired.value || to.name === 'password') return true
  keepReturnPath(to)
  return { name: 'password' }
}
