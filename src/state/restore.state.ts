import { ref } from 'vue'
import { ApiError } from '../api/client'
import type { Translate } from '../types/i18n.types'
import { useAction } from './action.state'
import { translate } from './i18n.state'

export interface RestoreHead {
  id: number
  commit?: string | null
}

export interface RestoreRequest {
  path: string
  branch?: string
  revision: number
  /** The current version as the page showed it; a newer one makes the server answer `stale_base`. */
  head: RestoreHead
}

export interface RestoreApi {
  restore: (r: RestoreRequest) => Promise<unknown>
  lockOn: (path: string) => Promise<{ owner?: string | null } | null>
  checkout: (r: RestoreRequest) => Promise<unknown>
  release: (path: string) => Promise<unknown>
}

/** Restores an earlier revision; an exclusive path is locked first when free, and that lock is given back if the restore fails. */
export function useRestore(
  api: RestoreApi,
  done: (r: RestoreRequest) => unknown,
  t: Translate = translate,
) {
  const { busy, error, attempt } = useAction()
  const failedFor = ref<number | undefined>()
  const stale = ref(false)

  async function run(r: RestoreRequest) {
    if (r.head.id === r.revision) throw new ApiError(409, 'stale_base', t('errors.alreadyCurrent'))
    try {
      await api.restore(r)
      return
    } catch (e) {
      if (!(e instanceof ApiError && e.code === 'lock_required')) throw e
    }
    const held = await api.lockOn(r.path)
    if (held)
      throw new ApiError(409, 'lock_held', t('errors.lockHeldBy', { owner: held.owner ?? '' }))
    await api.checkout(r)
    try {
      await api.restore(r)
    } catch (e) {
      await api.release(r.path).catch(() => undefined)
      throw e
    }
  }

  async function restore(r: RestoreRequest) {
    failedFor.value = r.revision
    stale.value = false
    const ok = await attempt(async () => {
      try {
        await run(r)
      } catch (e) {
        stale.value = e instanceof ApiError && e.code === 'stale_base'
        throw e
      }
    })
    if (!ok) return
    failedFor.value = undefined
    await done(r)
  }

  function clear() {
    error.value = ''
    failedFor.value = undefined
    stale.value = false
  }

  return { busy, error, failedFor, stale, restore, clear }
}

/** A link to a file at a commit that remembers the branch the person came from; the file view offers restore only then. */
export const withFrom = (href: string, branch?: string) =>
  branch ? `${href}${href.includes('?') ? '&' : '?'}from=${encodeURIComponent(branch)}` : href
