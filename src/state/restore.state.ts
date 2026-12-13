import { ref } from 'vue'
import { ApiError } from '../api/client'
import { useAction } from './action.state'

interface Head {
  id: number
  commit?: string | null
}

export interface RestoreApi {
  head: (path: string) => Promise<Head | undefined>
  restore: (path: string, revision: number, head: number) => Promise<unknown>
  lockOn: (path: string) => Promise<{ owner?: string | null } | null>
  checkout: (path: string, baseCommit?: string | null) => Promise<unknown>
  release: (path: string) => Promise<unknown>
}

/** Restores an earlier revision; an exclusive path is locked first when free, and that lock is given back if the restore fails. */
export function useRestore(api: RestoreApi, done: () => unknown) {
  const { busy, error, attempt } = useAction()
  const failedFor = ref<number | undefined>()

  async function run(path: string, revision: number) {
    const head = await api.head(path)
    if (!head)
      throw new ApiError(404, 'no_current_version', 'This file has no current version to replace.')
    if (head.id === revision)
      throw new ApiError(409, 'stale_base', 'This is already the current version.')
    try {
      await api.restore(path, revision, head.id)
      return
    } catch (e) {
      if (!(e instanceof ApiError && e.code === 'lock_required')) throw e
    }
    const held = await api.lockOn(path)
    if (held) throw new ApiError(409, 'lock_held', `${held.owner} holds the lock on this file.`)
    await api.checkout(path, head.commit)
    try {
      await api.restore(path, revision, head.id)
    } catch (e) {
      await api.release(path).catch(() => undefined)
      throw e
    }
  }

  async function restore(path: string, revision: number) {
    failedFor.value = revision
    if (await attempt(() => run(path, revision))) {
      failedFor.value = undefined
      await done()
    }
  }

  return { busy, error, failedFor, restore }
}
