<script setup lang="ts">
import {
  PynCommentForm,
  PynLoading,
  PynPullRequestPage,
  PynViewError,
  PynViewNotice,
  repoPath,
  threadCounts,
} from '@avalon-initiative/pyn-common-ui'
import type {
  DiffDiscussion,
  DiffExpand,
  DiffLayout,
  DiffLineRef,
  PullCommit,
  PullEvent,
  PullLineComment,
  PullMergeMethod,
  PullReviewSubmit,
  PullTab,
  PullThread,
} from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ApiError } from '../api/client'
import {
  closePull,
  commentPull,
  createThread,
  dismissReview,
  fileLines,
  getPull,
  listThreads,
  mergePull,
  pullCommits,
  pullDiff,
  pullEvents,
  removeReviewer,
  reopenPull,
  replyThread,
  requestReviewers,
  resolveThread,
  submitReview,
  unresolveThread,
  updatePull,
} from '../api/pulls'
import { forceUnlock, listMembers, listRoles } from '../api/repos'
import { useAction } from '../state/action.state'
import { repoKey, sessionKey } from '../state/context.state'
import { commentOrder, ensurePreferences } from '../state/preferences.state'
import {
  applyExpand,
  expandRange,
  readLayout,
  readViewed,
  toDiffFile,
  viewedPaths,
  writeLayout,
  writeViewed,
} from '../state/pull-diff.state'
import {
  pullAbilities,
  reviewerCandidates,
  toPull,
  toPullCommit,
  toPullEvent,
  toThread,
} from '../state/pull.state'
import type { ServerPull, ServerRepoDiff } from '../types/pull.types'

const TABS: Record<string, PullTab> = {
  pull: 'overview',
  'pull-commits': 'commits',
  'pull-checks': 'checks',
  'pull-files': 'files',
}

const { target, permissions, frozen, reloadBranches, reloadPulls } = inject(repoKey)!
const me = inject(sessionKey)!.user
const route = useRoute()
const number = computed(() => Number(route.params.number))
const tab = computed(() => TABS[String(route.name)] ?? 'overview')
const basePath = computed(() => repoPath(target.value, `pulls/${number.value}`))
const viewedKey = computed(() => `${target.value.owner}/${target.value.name}#${number.value}`)

const server = ref<ServerPull | null>(null)
const threads = ref<PullThread[] | null>(null)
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
const events = ref<PullEvent[] | null>(null)
const commits = ref<PullCommit[] | null>(null)
const diff = ref<ServerRepoDiff | null>(null)
const files = computed(() => diff.value?.files.map(toDiffFile))
const viewed = ref<string[]>([])
const layout = ref<DiffLayout>(readLayout())
const filter = ref('')
const method = ref<PullMergeMethod>('allow')
const page = useAction()
const filesAction = useAction()
const expand = useAction()
const merge = useAction()
const unlock = useAction()
const manage = useAction()
const ready = useAction()
const titleAction = useAction()
const bodyAction = useAction()
const comment = useAction()
const review = useAction()
const dismiss = useAction()
const reviewers = useAction()
const threadAction = useAction()
const threadsLoad = useAction()
const moreEvents = useAction()
const draft = ref('')
const pending = ref<PullLineComment[]>([])
const composing = ref<DiffLineRef | null>(null)
const replying = ref<number | null>(null)
const acting = ref<number | null>(null)
const lineDraft = ref('')
const reviewing = ref(false)
const dismissing = ref<number | null>(null)
const candidates = ref<string[] | undefined>(undefined)
const actions = [
  page,
  filesAction,
  expand,
  merge,
  unlock,
  manage,
  ready,
  titleAction,
  bodyAction,
  comment,
  review,
  dismiss,
  reviewers,
  threadAction,
  threadsLoad,
  moreEvents,
]
const abilities = computed(() =>
  pullAbilities(permissions.value, me.value, server.value?.author.user, frozen.value),
)
const isOpen = computed(() => server.value?.state === 'open')
// Without a candidate list the menu can still withdraw open requests.
const canRequestReviewers = computed(
  () =>
    abilities.value.canRequestReviewers &&
    isOpen.value &&
    (candidates.value !== undefined || !!server.value?.review.requested_reviewers.length),
)
const discussion = computed<DiffDiscussion | undefined>(() =>
  threads.value
    ? {
        threads: threads.value,
        pending: pending.value,
        canComment: abilities.value.canComment && isOpen.value && !!diff.value,
        canReply: abilities.value.canComment,
        canResolve: abilities.value.canResolveAny,
        me: me.value || undefined,
        composing: composing.value,
        replying: replying.value,
        acting: acting.value,
        draft: lineDraft.value,
        frozen: frozen.value,
        busy: threadAction.busy.value,
        error: threadAction.error.value || undefined,
        owner: target.value.owner,
        name: target.value.name,
      }
    : undefined,
)

let seq = 0
type Action = ReturnType<typeof useAction>

// A result or failure that arrives after the page moved to another pull is dropped.
function forPull(action: Action, run: (stale: () => boolean) => Promise<void>) {
  const mine = seq
  const stale = () => mine !== seq
  return action.attempt(async () => {
    try {
      await run(stale)
    } catch (e) {
      if (!stale()) throw e
    }
  })
}

const loadPull = () =>
  forPull(page, async (stale) => {
    const p = await getPull(target.value, number.value)
    if (!stale()) server.value = p
  })

const EVENTS_PAGE = 100
// The next page starts after this id; null once a page came back short.
const eventsAfter = ref<string | null>(null)
// Events from the server; those after it were posted here and move behind each loaded page.
let served = 0
let eventLoads = 0

const nextAfter = (batch: { id: string }[]) =>
  batch.length < EVENTS_PAGE ? null : (batch.at(-1)?.id ?? null)

async function loadEvents(stale: () => boolean) {
  const mine = ++eventLoads
  const batch = await pullEvents(target.value, number.value, undefined, EVENTS_PAGE)
  if (stale() || mine !== eventLoads) return
  events.value = batch.map(toPullEvent)
  served = batch.length
  eventsAfter.value = nextAfter(batch)
}

function loadMoreEvents() {
  const after = eventsAfter.value
  if (!after || moreEvents.busy.value) return
  return forPull(moreEvents, async (stale) => {
    const mine = eventLoads
    const batch = await pullEvents(target.value, number.value, after, EVENTS_PAGE)
    if (stale() || mine !== eventLoads || !events.value) return
    const shown = new Set(events.value.slice(0, served).map((e) => e.id))
    const fresh = batch.map(toPullEvent).filter((e) => !shown.has(e.id))
    const ids = new Set(fresh.map((e) => e.id))
    const posted = events.value.slice(served).filter((e) => !ids.has(e.id))
    events.value = [...events.value.slice(0, served), ...fresh, ...posted]
    served += fresh.length
    // A cursor that does not move would ask for the same page forever.
    const next = nextAfter(batch)
    eventsAfter.value = next === after ? null : next
  })
}

// Only the latest load lands: a refresh can start one while an older one is in flight.
let threadLoads = 0
async function loadThreads(stale: () => boolean) {
  const mine = ++threadLoads
  const list = (await listThreads(target.value, number.value)).map(toThread)
  if (!stale() && mine === threadLoads) threads.value = list
}

// Only those who may list members can be offered reviewers by name.
async function loadCandidates(stale: () => boolean) {
  const p = server.value
  if (!p || !permissions.value.includes('manage_users') || !abilities.value.canRequestReviewers)
    return
  try {
    const [members, roles] = await Promise.all([listMembers(target.value), listRoles(target.value)])
    if (!stale()) candidates.value = reviewerCandidates(members, roles, p.author.user)
  } catch {
    // The menu still withdraws open requests without the list.
  }
}

async function loadTab() {
  const t = target.value
  const n = number.value
  if (!threads.value) void forPull(threadsLoad, loadThreads)
  if (tab.value === 'overview' && candidates.value === undefined) {
    const mine = seq
    void loadCandidates(() => mine !== seq)
  }
  if (tab.value === 'overview' && !events.value) await forPull(page, loadEvents)
  if (tab.value === 'commits' && !commits.value)
    await forPull(page, async (stale) => {
      const list = (await pullCommits(t, n)).map((c) => toPullCommit(c, t))
      if (!stale()) commits.value = list
    })
  if (tab.value === 'files' && !diff.value)
    await forPull(filesAction, async (stale) => {
      const d = await pullDiff(t, n)
      if (stale()) return
      diff.value = d
      viewed.value = viewedPaths(readViewed(viewedKey.value), d.files)
    })
}

watch(
  [target, number],
  async () => {
    seq++
    server.value = null
    events.value = null
    commits.value = null
    diff.value = null
    threads.value = null
    candidates.value = undefined
    pending.value = []
    composing.value = null
    replying.value = null
    acting.value = null
    lineDraft.value = ''
    reviewing.value = false
    dismissing.value = null
    viewed.value = []
    filter.value = ''
    method.value = 'allow'
    draft.value = ''
    for (const a of actions) a.error.value = ''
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

// Everything the page shows may have moved after a state change.
async function refresh(p: ServerPull) {
  server.value = p
  events.value = null
  commits.value = null
  diff.value = null
  threads.value = null
  await loadTab()
}

// After a review action the pull request's review status and the timeline have moved.
async function reloadReviews(stale: () => boolean) {
  const p = await getPull(target.value, number.value)
  if (stale()) return
  server.value = p
  events.value = null
  await loadTab()
}

// A head that moved under the reviewer reloads what they were looking at; an open comment form,
// its text and the pending comments stay, and those the new diff lacks show below their file.
async function onHeadMoved(e: unknown, stale: () => boolean) {
  if (stale() || !(e instanceof ApiError) || e.code !== 'pull_head_moved') return
  const p = await getPull(target.value, number.value)
  if (!stale()) await refresh(p)
}

const seenHead = () => diff.value?.head_commit ?? server.value?.head_commit ?? null

const onReview = (r: PullReviewSubmit) =>
  forPull(review, async (stale) => {
    try {
      await submitReview(target.value, number.value, {
        state: r.state,
        body: r.body || null,
        comments: pending.value.map(({ path, side, line, body }) => ({ path, side, line, body })),
        commit: seenHead(),
      })
    } catch (e) {
      await onHeadMoved(e, stale)
      throw e
    }
    if (stale()) return
    pending.value = []
    reviewing.value = false
    threads.value = null
    await reloadReviews(stale)
  })

const onDismiss = (d: { review: number; message: string }) =>
  forPull(dismiss, async (stale) => {
    await dismissReview(target.value, number.value, d.review, d.message)
    if (stale()) return
    dismissing.value = null
    await reloadReviews(stale)
  })

const onReviewer = (change: 'request' | 'remove', user: string) =>
  forPull(reviewers, async (stale) => {
    const t = target.value
    const n = number.value
    if (change === 'request') await requestReviewers(t, n, [user])
    else await removeReviewer(t, n, user)
    await reloadReviews(stale)
  })

function setThread(next: PullThread) {
  threads.value = (threads.value ?? []).map((t) => (t.id === next.id ? next : t))
}

const onLineComment = (c: PullLineComment) =>
  forPull(threadAction, async (stale) => {
    try {
      const made = await createThread(target.value, number.value, { ...c, commit: seenHead() })
      if (stale()) return
      threads.value = [...(threads.value ?? []), toThread(made)]
      composing.value = null
      lineDraft.value = ''
    } catch (e) {
      await onHeadMoved(e, stale)
      throw e
    }
  })

function onPend(c: PullLineComment) {
  pending.value = [...pending.value, c]
  composing.value = null
  lineDraft.value = ''
}

const onDiscard = (c: PullLineComment) => (pending.value = pending.value.filter((p) => p !== c))

const onReply = (r: { thread: number; body: string }) =>
  forPull(threadAction, async (stale) => {
    const reply = await replyThread(target.value, number.value, r.thread, r.body)
    if (stale()) return
    const t = threads.value?.find((x) => x.id === r.thread)
    if (t) setThread({ ...t, comments: [...t.comments, reply] })
    replying.value = null
  })

const onResolve = (thread: number, resolved: boolean) => {
  acting.value = thread
  replying.value = null
  return forPull(threadAction, async (stale) => {
    const t = target.value
    const n = number.value
    const next = resolved ? await resolveThread(t, n, thread) : await unresolveThread(t, n, thread)
    if (stale()) return
    setThread(toThread(next))
    acting.value = null
  })
}

function onCompose(line: DiffLineRef | null) {
  threadAction.error.value = ''
  acting.value = null
  const key = (l: DiffLineRef | null) => (l ? `${l.path}:${l.side}:${l.line}` : '')
  if (key(line) !== key(composing.value)) lineDraft.value = ''
  composing.value = line
}

function onReplyTo(thread: number | null) {
  threadAction.error.value = ''
  acting.value = null
  replying.value = thread
}

const onMerge = (m: PullMergeMethod) =>
  forPull(merge, async (stale) => {
    const p = server.value!
    try {
      const merged = await mergePull(target.value, number.value, {
        fast_forward: m,
        expect_target: p.base_commit,
        expect_head: p.head_commit,
      })
      if (stale()) return
      await refresh(merged)
      void reloadBranches?.()
      void reloadPulls?.()
    } catch (e) {
      // The page reloads so the locks, conflicts or moved branches behind the refusal show.
      if (!stale() && e instanceof ApiError && e.status === 409) await loadPull()
      throw e
    }
  })

// Each lock is released in turn; the pull request reloads even when one fails, so the list shows what is left.
const onForceUnlock = (paths: string[], reason: string) =>
  forPull(unlock, async (stale) => {
    merge.error.value = ''
    try {
      for (const path of paths) {
        if (stale()) return
        await forceUnlock(target.value, path, reason)
      }
    } finally {
      if (!stale()) await loadPull()
    }
  })

const onState = (action: typeof reopenPull) => {
  if (manage.busy.value) return
  return forPull(manage, async (stale) => {
    const p = await action(target.value, number.value)
    if (stale()) return
    void reloadPulls?.()
    await refresh(p)
  })
}

const markReady = () =>
  forPull(ready, async (stale) => {
    const p = await updatePull(target.value, number.value, { draft: false })
    if (!stale()) server.value = p
  })

// The page's editors close when the saved value comes back on the pull request.
const save = (action: Action, change: { title: string } | { body: string }) =>
  forPull(action, async (stale) => {
    const p = await updatePull(target.value, number.value, change)
    if (!stale()) server.value = p
  })

async function postComment(body: string, stale: () => boolean) {
  const event = await commentPull(target.value, number.value, { body })
  if (stale()) return
  draft.value = ''
  if (events.value) events.value = [...events.value, toPullEvent(event)]
  if (server.value) server.value = { ...server.value, comments: server.value.comments + 1 }
}

const onComment = (body: string) => forPull(comment, (stale) => postComment(body, stale))

// The comment is posted first, so a refused comment leaves the pull request open.
const closeWithComment = (body: string) =>
  forPull(comment, async (stale) => {
    if (body.trim()) await postComment(body, stale)
    if (stale()) return
    const p = await closePull(target.value, number.value)
    if (stale()) return
    void reloadPulls?.()
    await refresh(p)
  })

function setViewed(paths: string[]) {
  viewed.value = paths
  if (diff.value) writeViewed(viewedKey.value, paths, diff.value.files)
}

async function onExpand(e: DiffExpand) {
  const d = diff.value
  const file = d?.files.find((f) => f.path === e.path)
  const range = file && expandRange(file, e)
  if (!d || !file || !range) return
  await forPull(expand, async () => {
    const got = await fileLines(target.value, file.path, d.head_commit, range.start, range.end)
    if (diff.value !== d) return
    const next = applyExpand(file, e, got.start, got.lines)
    diff.value = { ...d, files: d.files.map((f) => (f === file ? next : f)) }
  })
}

const pageError = computed(() => page.error.value || undefined)
</script>

<template>
  <PynViewError v-if="!pull && pageError">{{ pageError }}</PynViewError>
  <PynLoading v-else-if="!pull" variant="block" />
  <template v-else>
    <PynViewError v-if="pageError">{{ pageError }}</PynViewError>
    <PynViewError v-if="manage.error.value">{{ manage.error.value }}</PynViewError>
    <PynViewError v-if="tab === 'overview' && moreEvents.error.value">{{
      moreEvents.error.value
    }}</PynViewError>
    <PynViewError v-if="tab === 'files' && expand.error.value">{{
      expand.error.value
    }}</PynViewError>
    <PynViewError v-if="tab === 'files' && threadsLoad.error.value">{{
      threadsLoad.error.value
    }}</PynViewError>
    <PynViewNotice v-if="tab === 'files' && diff?.truncated" tone="warning">
      More files changed than this page lists.
    </PynViewNotice>
    <PynPullRequestPage
      v-model:method="method"
      v-model:layout="layout"
      v-model:filter="filter"
      v-model:reviewing="reviewing"
      v-model:dismissing="dismissing"
      :pull="pull"
      :tab="tab"
      :base-path="basePath"
      :owner="target.owner"
      :name="target.name"
      :me="me || undefined"
      :commits="commits ?? []"
      :events="events ?? []"
      :has-more-events="!!events && eventsAfter !== null"
      :events-busy="moreEvents.busy.value"
      :order="commentOrder"
      :files="files ?? []"
      :viewed="viewed"
      :files-loading="tab === 'files' && !diff && !filesAction.error.value"
      :files-error="filesAction.error.value || undefined"
      :editable="abilities.canManage"
      :title-saving="titleAction.busy.value"
      :title-error="titleAction.error.value || undefined"
      :body-saving="bodyAction.busy.value"
      :body-error="bodyAction.error.value || undefined"
      :can-merge="abilities.canMerge"
      :can-mark-ready="abilities.canManage"
      :can-force-unlock="abilities.canForceUnlock"
      :unlock-busy="unlock.busy.value"
      :unlock-error="unlock.error.value || undefined"
      :can-manage="abilities.canManage"
      :merging="merge.busy.value || ready.busy.value"
      :merge-error="merge.error.value || ready.error.value || undefined"
      :discussion="discussion"
      :can-review="abilities.canComment"
      :can-approve="abilities.canApprove"
      :approve-note="abilities.approveNote"
      :review-busy="review.busy.value"
      :review-error="review.error.value || undefined"
      :can-dismiss-reviews="abilities.canDismiss"
      :dismiss-busy="dismiss.busy.value"
      :dismiss-error="dismiss.error.value || undefined"
      :can-request-reviewers="canRequestReviewers"
      :reviewer-candidates="candidates"
      :reviewers-busy="reviewers.busy.value"
      :reviewers-error="reviewers.error.value || undefined"
      @merge="onMerge"
      @force-unlock="onForceUnlock([$event.path], $event.reason)"
      @force-unlock-all="onForceUnlock($event.paths, $event.reason)"
      @ready="markReady"
      @edit-title="titleAction.error.value = ''"
      @save-title="(title) => save(titleAction, { title })"
      @save-body="(body) => save(bodyAction, { body })"
      @more-events="loadMoreEvents"
      @reopen="onState(reopenPull)"
      @expand="onExpand"
      @update:viewed="setViewed"
      @review="onReview"
      @dismiss="onDismiss"
      @request-reviewer="onReviewer('request', $event)"
      @remove-reviewer="onReviewer('remove', $event)"
      @compose="onCompose"
      @reply-to="onReplyTo"
      @comment="onLineComment"
      @pend="onPend"
      @discard="onDiscard"
      @reply="onReply"
      @resolve="onResolve($event, true)"
      @unresolve="onResolve($event, false)"
      @draft="lineDraft = $event"
    >
      <template #notices>
        <PynViewNotice v-if="pull.draft && pull.state === 'open'" tone="info" title="Draft">
          This pull request is a draft and cannot be merged until it is marked ready for review.
        </PynViewNotice>
      </template>
      <template v-if="abilities.canComment" #comment>
        <PynCommentForm
          v-model="draft"
          heading="Add a comment"
          card
          :busy="comment.busy.value || manage.busy.value"
          :error="comment.error.value || undefined"
          :can-close="abilities.canManage && pull.state === 'open'"
          @submit="onComment"
          @close="closeWithComment"
        />
      </template>
    </PynPullRequestPage>
  </template>
</template>
