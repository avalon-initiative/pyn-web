import { computed, ref } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import type {
  PullLineComment,
  PullReviewSubmit,
  PullThread,
  RepoRef,
} from '@avalon-initiative/pyn-common-ui'
import type * as pullsApi from '../api/pulls'
import type * as reposApi from '../api/repos'
import type { ServerPull } from '../types/pull.types'
import { reviewerCandidates } from './pull.state'
import type { pullAbilities } from './pull.state'
import type { PullScope, Stale } from './pull-scope.state'

export type PullReviewApi = Pick<
  typeof pullsApi,
  'dismissReview' | 'removeReviewer' | 'requestReviewers' | 'submitReview'
> &
  Pick<typeof reposApi, 'allMembers' | 'listRoles'>

/** Submitting and dismissing reviews, and asking people for one. */
export function usePullReview(opts: {
  api: PullReviewApi
  target: ComputedRef<RepoRef>
  number: ComputedRef<number>
  scope: PullScope
  server: Ref<ServerPull | null>
  permissions: Ref<string[]>
  abilities: ComputedRef<ReturnType<typeof pullAbilities>>
  isOpen: ComputedRef<boolean>
  pending: Ref<PullLineComment[]>
  threads: Ref<PullThread[] | null>
  seenHead: () => string | null
  onHeadMoved: (e: unknown, stale: Stale) => Promise<void>
  reloadReviews: (stale: Stale) => Promise<void>
}) {
  const { api, target, number, scope, server, permissions, abilities, pending } = opts
  const review = scope.action()
  const dismiss = scope.action()
  const reviewers = scope.action()
  const reviewing = ref(false)
  const dismissing = ref<number | null>(null)
  const candidates = ref<string[] | undefined>(undefined)

  // Without a candidate list the menu can still withdraw open requests.
  const canRequestReviewers = computed(
    () =>
      abilities.value.canRequestReviewers &&
      opts.isOpen.value &&
      (candidates.value !== undefined || !!server.value?.review.requested_reviewers.length),
  )

  // Only those who may list members can be offered reviewers by name.
  async function loadCandidates(stale: Stale) {
    const p = server.value
    if (!p || !permissions.value.includes('manage_users') || !abilities.value.canRequestReviewers)
      return
    try {
      const [members, roles] = await Promise.all([
        api.allMembers(target.value),
        api.listRoles(target.value),
      ])
      if (!stale()) candidates.value = reviewerCandidates(members, roles, p.author.user)
    } catch {
      // The menu still withdraws open requests without the list.
    }
  }

  const onReview = (r: PullReviewSubmit) =>
    scope.forPull(review, async (stale) => {
      try {
        await api.submitReview(target.value, number.value, {
          state: r.state,
          body: r.body || null,
          comments: pending.value.map(({ path, side, line, body }) => ({ path, side, line, body })),
          commit: opts.seenHead(),
        })
      } catch (e) {
        await opts.onHeadMoved(e, stale)
        throw e
      }
      if (stale()) return
      pending.value = []
      reviewing.value = false
      opts.threads.value = null
      await opts.reloadReviews(stale)
    })

  const onDismiss = (d: { review: number; message: string }) =>
    scope.forPull(dismiss, async (stale) => {
      await api.dismissReview(target.value, number.value, d.review, d.message)
      if (stale()) return
      dismissing.value = null
      await opts.reloadReviews(stale)
    })

  const onReviewer = (change: 'request' | 'remove', user: string) =>
    scope.forPull(reviewers, async (stale) => {
      const t = target.value
      const n = number.value
      if (change === 'request') await api.requestReviewers(t, n, [user])
      else await api.removeReviewer(t, n, user)
      await opts.reloadReviews(stale)
    })

  function reset() {
    candidates.value = undefined
    reviewing.value = false
    dismissing.value = null
  }

  return {
    review,
    dismiss,
    reviewers,
    reviewing,
    dismissing,
    candidates,
    canRequestReviewers,
    loadCandidates,
    onReview,
    onDismiss,
    onReviewer,
    reset,
  }
}
