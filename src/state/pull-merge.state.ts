import { ref } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import type { PullMergeMethod, RepoRef } from '@avalon-initiative/pyn-common-ui'
import type * as pullsApi from '../api/pulls'
import type * as reposApi from '../api/repos'
import { ApiError } from '../api/client'
import type { ServerPull } from '../types/pull.types'
import type { PullScope } from './pull-scope.state'

export type PullMergeApi = Pick<typeof pullsApi, 'mergePull' | 'updatePull'> &
  Pick<typeof reposApi, 'forceUnlock'>

/** Merging, with what can stand in the way: draft state and other people's locks. */
export function usePullMerge(opts: {
  api: PullMergeApi
  target: ComputedRef<RepoRef>
  number: ComputedRef<number>
  scope: PullScope
  server: Ref<ServerPull | null>
  loadPull: () => Promise<unknown>
  refresh: (p: ServerPull) => Promise<void>
  reloadBranches?: () => Promise<void>
  reloadPulls?: () => Promise<void>
}) {
  const { api, target, number, scope, server } = opts
  const method = ref<PullMergeMethod>('allow')
  const merge = scope.action()
  const unlock = scope.action()
  const ready = scope.action()

  const onMerge = (m: PullMergeMethod) =>
    scope.forPull(merge, async (stale) => {
      const p = server.value!
      try {
        const merged = await api.mergePull(target.value, number.value, {
          fast_forward: m,
          expect_target: p.base_commit,
          expect_head: p.head_commit,
        })
        if (stale()) return
        await opts.refresh(merged)
        void opts.reloadBranches?.()
        void opts.reloadPulls?.()
      } catch (e) {
        // The page reloads so the locks, conflicts or moved branches behind the refusal show.
        if (!stale() && e instanceof ApiError && e.status === 409) await opts.loadPull()
        throw e
      }
    })

  // Each lock is released in turn; the pull request reloads even when one fails, so the list shows what is left.
  const onForceUnlock = (paths: string[], reason: string) =>
    scope.forPull(unlock, async (stale) => {
      merge.error.value = ''
      try {
        for (const path of paths) {
          if (stale()) return
          await api.forceUnlock(target.value, path, reason)
        }
      } finally {
        if (!stale()) await opts.loadPull()
      }
    })

  const markReady = () =>
    scope.forPull(ready, async (stale) => {
      const p = await api.updatePull(target.value, number.value, { draft: false })
      if (!stale()) server.value = p
    })

  function reset() {
    method.value = 'allow'
  }

  return { method, merge, unlock, ready, onMerge, onForceUnlock, markReady, reset }
}
