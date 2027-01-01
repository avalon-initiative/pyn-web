import { ref, watch } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import type { PullMergeMethod, RepoRef } from '@avalon-initiative/pyn-common-ui'
import type * as pullsApi from '../api/pulls'
import type * as reposApi from '../api/repos'
import { ApiError } from '../api/client'
import type { ServerPull } from '../types/pull.types'
import { refreshWorkCounts } from './my-work.state'
import type { PullScope } from './pull-scope.state'

export type PullMergeApi = Pick<typeof pullsApi, 'mergePull' | 'updatePull'> &
  Pick<typeof reposApi, 'forceUnlock' | 'fetchBranch' | 'createBranch' | 'deleteBranch'>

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
  const branch = scope.action()
  const branchDeleted = ref(false)
  // Set when the server refuses to delete a branch that is not merged into the default branch.
  const forceBranch = ref(false)

  // A merged pull request offers cleanup of its head branch, so whether it is still there is read.
  watch(
    [() => server.value?.state, () => server.value?.head, () => number.value],
    async ([state, head, n]) => {
      branchDeleted.value = false
      if (state !== 'merged' || !head) return
      try {
        await api.fetchBranch(target.value, head)
      } catch (e) {
        if (e instanceof ApiError && e.code === 'branch_not_found' && n === number.value)
          branchDeleted.value = true
      }
    },
    { immediate: true },
  )

  const onDeleteBranch = () =>
    scope.forPull(branch, async (stale) => {
      try {
        await api.deleteBranch(target.value, server.value!.head)
      } catch (e) {
        if (!stale() && e instanceof ApiError && e.code === 'branch_not_merged') {
          forceBranch.value = true
          return
        }
        throw e
      }
      if (stale()) return
      branchDeleted.value = true
      void opts.reloadBranches?.()
    })

  async function forceDeleteBranch() {
    await api.deleteBranch(target.value, server.value!.head, true)
    branchDeleted.value = true
    void opts.reloadBranches?.()
  }

  const onRestoreBranch = () =>
    scope.forPull(branch, async (stale) => {
      const p = server.value!
      await api.createBranch(target.value, p.head, p.head_commit ?? undefined)
      if (stale()) return
      branchDeleted.value = false
      void opts.reloadBranches?.()
    })

  const onMerge = (m: PullMergeMethod) =>
    scope.forPull(merge, async (stale) => {
      const p = server.value!
      try {
        const merged = await api.mergePull(target.value, number.value, {
          fast_forward: m,
          expect_target: p.base_commit,
          expect_head: p.head_commit,
        })
        void refreshWorkCounts()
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
      void refreshWorkCounts()
      if (!stale()) server.value = p
    })

  function reset() {
    method.value = 'allow'
    branchDeleted.value = false
    forceBranch.value = false
  }

  return {
    method,
    merge,
    unlock,
    ready,
    branch,
    branchDeleted,
    forceBranch,
    forceDeleteBranch,
    onDeleteBranch,
    onRestoreBranch,
    onMerge,
    onForceUnlock,
    markReady,
    reset,
  }
}
