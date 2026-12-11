import { computed, ref } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import type {
  PullEvent,
  PullLineComment,
  PullReviewSubmit,
  PullThread,
  RepoRef,
} from '@avalon-initiative/pyn-common-ui'
import { ApiError } from '../api/client'
import type * as pullsApi from '../api/pulls'
import type * as reposApi from '../api/repos'
import type { ServerPull } from '../types/pull.types'
import { reviewerCandidates } from './pull.state'
import type { pullAbilities } from './pull.state'
import type { PullScope, Stale } from './pull-scope.state'

export type PullReviewApi = Pick<
  typeof pullsApi,
  'allReviewerCandidates' | 'dismissReview' | 'removeReviewer' | 'requestReviewers' | 'submitReview'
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
  /** `added` picks the timeline event the action wrote. */
  reloadReviews: (stale: Stale, added: (e: PullEvent) => boolean) => Promise<void>
}) {
  const { api, target, number, scope, server, permissions, abilities, pending } = opts
  const review = scope.action()
  const dismiss = scope.action()
  const reviewers = scope.action()
  const reviewing = ref(false)
  const dismissing = ref<number | null>(null)
  const listed = ref<string[] | undefined>(undefined)
  const refused = ref(false)
  const candidates = computed(() => {
    const asked = new Set(server.value?.review.requested_reviewers.map((r) => r.reviewer.user))
    return listed.value?.filter((user) => !asked.has(user))
  })

  // Without a candidate list the menu can still withdraw open requests.
  const canRequestReviewers = computed(
    () =>
      abilities.value.canRequestReviewers &&
      opts.isOpen.value &&
      !refused.value &&
      (listed.value !== undefined || !!server.value?.review.requested_reviewers.length),
  )

  // A server without the candidates route: only those who may list members get names.
  async function fromMembers(author: string) {
    if (!permissions.value.includes('manage_users')) return undefined
    const [members, roles] = await Promise.all([
      api.allMembers(target.value),
      api.listRoles(target.value),
    ])
    return reviewerCandidates(members, roles, author)
  }

  async function loadCandidates(stale: Stale) {
    const p = server.value
    if (!p || !opts.isOpen.value || !abilities.value.canRequestReviewers || refused.value) return
    try {
      const names = await api.allReviewerCandidates(target.value, number.value).catch((e) => {
        if (e instanceof ApiError && e.status === 404) return fromMembers(p.author.user)
        throw e
      })
      if (!stale()) listed.value = names
    } catch (e) {
      // Any other failure keeps the menu to withdrawing, and the next load tries again.
      if (!stale() && e instanceof ApiError && e.status === 403) refused.value = true
    }
  }

  const onReview = (r: PullReviewSubmit) =>
    scope.forPull(review, async (stale) => {
      let done: { id: number }
      try {
        done = await api.submitReview(target.value, number.value, {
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
      await opts.reloadReviews(stale, (e) => e.kind === 'reviewed' && e.review === done.id)
    })

  const onDismiss = (d: { review: number; message: string }) =>
    scope.forPull(dismiss, async (stale) => {
      await api.dismissReview(target.value, number.value, d.review, d.message)
      if (stale()) return
      dismissing.value = null
      await opts.reloadReviews(stale, (e) => e.kind === 'review_dismissed' && e.review === d.review)
    })

  const onReviewer = (change: 'request' | 'remove', user: string) =>
    scope.forPull(reviewers, async (stale) => {
      const t = target.value
      const n = number.value
      if (change === 'request') await api.requestReviewers(t, n, [user])
      else await api.removeReviewer(t, n, user)
      const kind = change === 'request' ? 'review_requested' : 'review_request_removed'
      await opts.reloadReviews(stale, (e) => e.kind === kind && e.subject?.user === user)
    })

  function reset() {
    listed.value = undefined
    refused.value = false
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
