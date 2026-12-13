import { computed, ref, watch } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import { threadCounts } from '@avalon-initiative/pyn-common-ui'
import type { PullCommit, PullEvent, PullTab } from '@avalon-initiative/pyn-common-ui'
import type * as pullsApi from '../api/pulls'
import { ApiError } from '../api/client'
import type { ServerPull } from '../types/pull.types'
import type { RepoContext } from './context.state'
import { ensurePreferences } from './preferences.state'
import { pullAbilities, toPull, toPullCommit } from './pull.state'
import { usePullConversation, type PullConversationApi } from './pull-conversation.state'
import { writeLayout } from './pull-diff.state'
import { usePullFiles } from './pull-files.state'
import { usePullMerge, type PullMergeApi } from './pull-merge.state'
import { usePullReview, type PullReviewApi } from './pull-review.state'
import { usePullScope, type Stale } from './pull-scope.state'
import { usePullThreads, type PullThreadsApi } from './pull-threads.state'

// The timeline event a state change writes, by the state it leaves the pull request in.
const STATE_EVENT = { open: 'reopened', closed: 'closed', merged: 'merged' } as const

export type PullPageApi = PullConversationApi &
  PullMergeApi &
  PullReviewApi &
  PullThreadsApi &
  Pick<typeof pullsApi, 'fileLines' | 'getPull' | 'pullCommits' | 'pullDiff'>

/** One pull request: loads what the open tab shows and reloads it after each change. */
export function usePullPage(opts: {
  api: PullPageApi
  repo: RepoContext
  me: Ref<string>
  number: ComputedRef<number>
  tab: ComputedRef<PullTab>
}) {
  const { api, me, number, tab } = opts
  const { target, permissions, frozen, reloadBranches, reloadPulls } = opts.repo
  const viewedKey = computed(() => `${target.value.owner}/${target.value.name}#${number.value}`)
  const scope = usePullScope()
  const { forPull } = scope
  const page = scope.action()
  const server = ref<ServerPull | null>(null)
  const commits = ref<PullCommit[] | null>(null)
  const abilities = computed(() =>
    pullAbilities(permissions.value, me.value, server.value?.author.user, frozen.value),
  )
  const isOpen = computed(() => server.value?.state === 'open')

  const changes = usePullFiles({ api, target, scope, viewedKey })
  const { diff, layout } = changes
  const seenHead = () => diff.value?.head_commit ?? server.value?.head_commit ?? null

  const conversations = usePullThreads({
    api,
    target,
    number,
    scope,
    me,
    frozen,
    abilities,
    isOpen,
    diff,
    seenHead,
    onHeadMoved,
  })
  const { threads } = conversations
  const reviews = usePullReview({
    api,
    target,
    number,
    scope,
    server,
    permissions,
    abilities,
    isOpen,
    pending: conversations.pending,
    reloadThreads,
    seenHead,
    onHeadMoved,
    reloadReviews,
  })
  const timeline = usePullConversation({
    api,
    target,
    number,
    scope,
    server,
    refresh: changeState,
    reloadPulls,
  })
  const { events } = timeline
  const merging = usePullMerge({
    api,
    target,
    number,
    scope,
    server,
    loadPull,
    refresh: changeState,
    reloadBranches,
    reloadPulls,
  })

  // The thread counts follow the loaded threads, which change without reloading the pull request.
  const pull = computed(() => {
    if (!server.value) return null
    const p = toPull(server.value)
    if (!threads.value) return p
    const counts = threadCounts(threads.value)
    return {
      ...p,
      threads: counts,
      reviews: p.reviews && { ...p.reviews, unresolved_threads: counts.total - counts.resolved },
    }
  })

  // Threads already shown stay until the new ones arrive, so an open reply is not lost.
  function reloadThreads() {
    if (threads.value) void forPull(conversations.threadsLoad, conversations.loadThreads)
  }

  function loadPull() {
    return forPull(page, async (stale) => {
      const p = await api.getPull(target.value, number.value)
      if (!stale()) server.value = p
    })
  }

  async function loadTab() {
    const t = target.value
    const n = number.value
    if (!threads.value) void forPull(conversations.threadsLoad, conversations.loadThreads)
    if (tab.value === 'overview' && reviews.candidates.value === undefined)
      void reviews.loadCandidates(scope.watcher())
    if (tab.value === 'overview' && !events.value) await forPull(page, timeline.loadEvents)
    if (tab.value === 'commits' && !commits.value)
      await forPull(page, async (stale) => {
        const list = (await api.pullCommits(t, n)).map((c) => toPullCommit(c, t))
        if (!stale()) commits.value = list
      })
    // The Overview shows a review's line comments with their diff lines.
    if ((tab.value === 'files' || tab.value === 'overview') && !diff.value)
      await changes.loadFiles(t, n)
  }

  // Everything the page shows beside the timeline, which only grows, may have moved.
  function drop(p: ServerPull) {
    server.value = p
    commits.value = null
    changes.drop()
    reloadThreads()
  }

  async function refresh(p: ServerPull) {
    events.value = null
    drop(p)
    await loadTab()
  }

  async function changeState(p: ServerPull) {
    drop(p)
    await forPull(page, (s) => timeline.showEvent((e) => e.kind === STATE_EVENT[p.state], s))
    await loadTab()
  }

  // After a review action the pull request's review status and the timeline have moved.
  async function reloadReviews(stale: Stale, added: (e: PullEvent) => boolean) {
    const p = await api.getPull(target.value, number.value)
    if (stale()) return
    server.value = p
    await forPull(page, (s) => timeline.showEvent(added, s))
    await loadTab()
  }

  // A head that moved under the reviewer reloads what they were looking at; an open comment form,
  // its text and the pending comments stay, and those the new diff lacks show below their file.
  async function onHeadMoved(e: unknown, stale: Stale) {
    if (stale() || !(e instanceof ApiError) || e.code !== 'pull_head_moved') return
    const p = await api.getPull(target.value, number.value)
    if (!stale()) await refresh(p)
  }

  watch(
    [target, number],
    async () => {
      scope.supersede()
      server.value = null
      commits.value = null
      timeline.reset()
      changes.reset()
      conversations.reset()
      reviews.reset()
      merging.reset()
      scope.clearErrors()
      await loadPull()
      if (server.value) await loadTab()
    },
    { immediate: true },
  )
  watch(tab, () => {
    if (server.value) void loadTab()
  })
  watch(layout, writeLayout)
  watch(
    me,
    (name) => {
      if (name) void ensurePreferences(name)
    },
    { immediate: true },
  )

  return {
    page,
    pull,
    commits,
    abilities,
    ...changes,
    ...conversations,
    ...reviews,
    ...timeline,
    ...merging,
  }
}
