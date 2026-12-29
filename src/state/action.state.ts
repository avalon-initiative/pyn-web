import { inject, ref } from 'vue'
import { ApiError } from '../api/client'
import { describeError } from './error.state'
import { sessionKey } from './context.state'
import { withFreshCheck } from './fresh.state'

/** Busy flag and error text around a user-triggered request. */
/** A request whose 401 means a wrong password or code, not an ended session, passes `false`; `describe` words its errors. */
export function useAction(expiring = true, describe: (e: unknown) => string = describeError) {
  const session = inject(sessionKey, undefined)
  const busy = ref(false)
  const error = ref('')
  // The server answered 404: nothing there, or nothing the viewer may see.
  const missing = ref(false)

  async function attempt(action: () => Promise<void>): Promise<boolean> {
    busy.value = true
    error.value = ''
    missing.value = false
    try {
      await withFreshCheck(action)
      return true
    } catch (e) {
      if (e instanceof ApiError && e.status === 401 && expiring) session?.expire()
      missing.value = e instanceof ApiError && e.status === 404
      error.value = describe(e)
      return false
    } finally {
      busy.value = false
    }
  }

  return { busy, error, missing, attempt }
}
