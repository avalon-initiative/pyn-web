import { computed, ref } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import type {
  PullEvent,
  PullLineComment,
  PullReviewSubmit,
  RepoRef,
} from '@avalon-initiative/pyn-common-ui'
import { ApiError } from '../api/client'
import { describeError } from './error.state'
import type * as pullsApi from '../api/pulls'
import type * as reposApi from '../api/repos'
import type { ServerPull } from '../types/pull.types'
import { reviewerCandidates } from './pull.state'
import type { pullAbilities } from './pull.state'
import type { PullScope, Stale } from './pull-scope.state'
import { refreshWorkCounts } from './my-work.state'

export type PullReviewApi = Pick<
  typeof pullsApi,
  'dismissReview' | 'findReviewers' | 'removeReviewer' | 'requestReviewers' | 'submitReview'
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
  reloadThreads: () => void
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
  // Set once the server's search answered; the member list of an older server cannot be searched.
  const reviewerSearchable = ref(false)
  const reviewerSearching = ref(false)
  const reviewerLoadingMore = ref(false)
  const reviewerSearchError = ref('')
  const after = ref<string | undefined>(undefined)
  const reviewerHasMore = computed(() => after.value !== undefined)
  let query = ''
  // The newest search wins; answers to older ones are dropped.
  let newest = 0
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

  function search(q: string) {
    const mine = ++newest
    query = q
    after.value = undefined
    reviewerLoadingMore.value = false
    reviewerSearchError.value = ''
    reviewerSearching.value = true
    return { superseded: () => mine !== newest }
  }

  async function findFirst(q: string, stale: Stale) {
    const { superseded } = search(q)
    try {
      const found = await api.findReviewers(target.value, number.value, q ? { q } : {})
      if (stale() || superseded()) return
      listed.value = found.reviewers.map((r) => r.user)
      after.value = found.next_after ?? undefined
      reviewerSearchable.value = true
    } finally {
      if (!superseded()) reviewerSearching.value = false
    }
  }

  const mayAsk = () =>
    !!server.value && opts.isOpen.value && abilities.value.canRequestReviewers && !refused.value

  async function loadCandidates(stale: Stale) {
    const p = server.value
    if (!p || !mayAsk()) return
    try {
      await findFirst('', stale).catch(async (e) => {
        if (!(e instanceof ApiError && e.status === 404)) throw e
        const names = await fromMembers(p.author.user)
        if (!stale()) listed.value = names
      })
    } catch (e) {
      // Any other failure keeps the menu to withdrawing, and the next load tries again.
      if (!stale() && e instanceof ApiError && e.status === 403) refused.value = true
    }
  }

  async function onSearchReviewers(q: string) {
    if (!mayAsk()) return
    const stale = scope.watcher()
    const mine = newest + 1
    try {
      await findFirst(q, stale)
    } catch (e) {
      if (stale() || mine !== newest) return
      listed.value = []
      reviewerSearchError.value = describeError(e)
    }
  }

  async function onMoreReviewers() {
    const cursor = after.value
    if (!cursor || reviewerLoadingMore.value || !mayAsk()) return
    const stale = scope.watcher()
    const mine = newest
    const superseded = () => stale() || mine !== newest
    reviewerLoadingMore.value = true
    reviewerSearchError.value = ''
    try {
      const next = { after: cursor, ...(query && { q: query }) }
      const found = await api.findReviewers(target.value, number.value, next)
      if (superseded()) return
      listed.value = [...(listed.value ?? []), ...found.reviewers.map((r) => r.user)]
      // A cursor sent back unchanged would repeat the page forever.
      after.value = found.next_after === cursor ? undefined : (found.next_after ?? undefined)
    } catch (e) {
      if (!superseded()) reviewerSearchError.value = describeError(e)
    } finally {
      if (!superseded()) reviewerLoadingMore.value = false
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
      void refreshWorkCounts()
      if (stale()) return
      pending.value = []
      reviewing.value = false
      opts.reloadThreads()
      await opts.reloadReviews(stale, (e) => e.kind === 'reviewed' && e.review === done.id)
    })

  const onDismiss = (d: { review: number; message: string }) =>
    scope.forPull(dismiss, async (stale) => {
      await api.dismissReview(target.value, number.value, d.review, d.message)
      void refreshWorkCounts()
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
      void refreshWorkCounts()
      const kind = change === 'request' ? 'review_requested' : 'review_request_removed'
      await opts.reloadReviews(stale, (e) => e.kind === kind && e.subject?.user === user)
    })

  function reset() {
    search('')
    reviewerSearching.value = false
    reviewerSearchable.value = false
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
    reviewerSearchable,
    reviewerSearching,
    reviewerSearchError,
    reviewerHasMore,
    reviewerLoadingMore,
    loadCandidates,
    onSearchReviewers,
    onMoreReviewers,
    onReview,
    onDismiss,
    onReviewer,
    reset,
  }
}
