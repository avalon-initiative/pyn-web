import { ref } from 'vue'
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router'
import type * as passwordApi from '../api/password'
import { ApiError } from '../api/client'
import { describeError } from './error.state'

export const FORGOT_PASSWORD_PATH = '/forgot-password'
export const RESET_PASSWORD_PATH = '/reset-password'
export const TROUBLE_PATH = '/trouble-signing-in'
const AUTH_PAGES = new Set(['verify-email', 'forgot-password', 'reset-password', 'trouble'])

/** Pages a signed-out visitor reaches on any server, shown on the sign-in layout. */
export const isAuthPage = (to: { name?: string | symbol | null }) =>
  AUTH_PAGES.has(String(to.name ?? ''))

export type PasswordResetApi = Pick<typeof passwordApi, 'requestPasswordReset' | 'resetPassword'>

/** The request page: the same sent state whatever the server found. */
export function useResetRequest(api: Pick<PasswordResetApi, 'requestPasswordReset'>) {
  const sent = ref(false)
  const busy = ref(false)
  const rateLimited = ref(false)
  const retryAfter = ref<number>()
  const unavailable = ref(false)

  async function submit(account: string) {
    busy.value = true
    rateLimited.value = false
    retryAfter.value = undefined
    unavailable.value = false
    try {
      await api.requestPasswordReset(account)
      sent.value = true
    } catch (e) {
      if (e instanceof ApiError && e.status === 404 && e.code === 'password_reset_off')
        unavailable.value = true
      else {
        // Any other failure reads as "try again later", the library's no-time wording.
        rateLimited.value = true
        if (e instanceof ApiError && e.status === 429) retryAfter.value = e.retryAfter
      }
    } finally {
      busy.value = false
    }
  }

  return { sent, busy, rateLimited, retryAfter, unavailable, submit }
}

/** The link page: reads the token once, takes it out of the address, and never stores it. */
export function useResetForm(
  api: Pick<PasswordResetApi, 'resetPassword'>,
  route: RouteLocationNormalizedLoaded,
  router: Router,
) {
  const token = [route.query.token].flat()[0] || ''
  const invalidLink = ref(!token)
  const weakMessage = ref('')
  const busy = ref(false)

  if (route.query.token !== undefined) {
    const query = { ...route.query }
    delete query.token
    void router.replace({ name: route.name ?? undefined, query, hash: route.hash })
  }

  async function submit(password: string) {
    busy.value = true
    weakMessage.value = ''
    try {
      await api.resetPassword(token, password)
      await router.push('/login')
    } catch (e) {
      if (e instanceof ApiError && e.code === 'invalid_password_reset') invalidLink.value = true
      else weakMessage.value = describeError(e)
    } finally {
      busy.value = false
    }
  }

  return { invalidLink, weakMessage, busy, submit }
}
