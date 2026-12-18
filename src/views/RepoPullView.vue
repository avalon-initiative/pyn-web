<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
import {
  PynCommentForm,
  PynBranchDialog,
  PynLoading,
  PynPullRequestPage,
  PynViewError,
  PynViewNotice,
  blobPath,
  repoPath,
} from '@avalon-initiative/pyn-common-ui'
import type { PullTab } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute } from 'vue-router'
import type { RouteLocationNormalized } from 'vue-router'
import {
  closePull,
  commentPull,
  createThread,
  dismissReview,
  findReviewers,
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
import {
  allMembers,
  createBranch,
  fetchBranch,
  forceUnlock,
  listRoles,
  deleteBranch,
} from '../api/repos'
import { repoKey, sessionKey } from '../state/context.state'
import { SECURITY_PATH, twoFactorDue } from '../state/two-factor.state'
import { POLICY_PATH } from '../state/policy.state'
import { useHashScroll } from '../state/hash.state'
import { useUnloadGuard } from '../state/unload-guard.state'
import { commentOrder } from '../state/preferences.state'
import NotFoundView from './NotFoundView.vue'
import { usePullPage } from '../state/pull-page.state'
import { useBranchDialog } from '../state/branch-dialog.state'
import { usePullUnsent } from '../state/pull-unsent.state'

const DISCARD = 'Discard what you have written and not sent?'
const TABS: Record<string, PullTab> = {
  pull: 'overview',
  'pull-commits': 'commits',
  'pull-checks': 'checks',
  'pull-files': 'files',
}

const repo = inject(repoKey)!
const { target } = repo
const me = inject(sessionKey)!.user
const route = useRoute()
const number = computed(() => Number(route.params.number))
const tab = computed(() => TABS[String(route.name)] ?? 'overview')
const basePath = computed(() => repoPath(target.value, `pulls/${number.value}`))

const {
  page,
  pull,
  commits,
  abilities,
  diff,
  files,
  viewed,
  layout,
  filter,
  filesAction,
  expand,
  setViewed,
  onExpand,
  lineDraft,
  pending,
  threads,
  threadsLoad,
  discussion,
  onLineComment,
  onPend,
  onDiscard,
  onReply,
  onResolve,
  onCompose,
  onReplyTo,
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
  onSearchReviewers,
  onMoreReviewers,
  onReview,
  onDismiss,
  onReviewer,
  events,
  eventsAfter,
  eventsMoreAt,
  draft,
  manage,
  titleAction,
  bodyAction,
  comment,
  moreEvents,
  loadMoreEvents,
  onState,
  save,
  onComment,
  closeWithComment,
  method,
  merge,
  unlock,
  ready,
  onMerge,
  onForceUnlock,
  markReady,
  branch,
  branchDeleted,
  forceBranch,
  forceDeleteBranch,
  onDeleteBranch,
  onRestoreBranch,
} = usePullPage({
  api: {
    allMembers,
    closePull,
    commentPull,
    createBranch,
    createThread,
    deleteBranch,
    dismissReview,
    findReviewers,
    fileLines,
    fetchBranch,
    forceUnlock,
    getPull,
    listRoles,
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
  },
  repo,
  me,
  number,
  tab,
})

const pageError = computed(() => page.error.value || undefined)

// A link to a line comment lands on its thread once both the diff and the threads are drawn.
useHashScroll(() => tab.value === 'files' && !!diff.value && !!threads.value)

const typed = usePullUnsent()
watch(number, typed.reset)
watch(
  () => pull.value?.state,
  (state) => {
    if (state && state !== 'open') {
      typed.reviewBody.value = ''
      typed.reviewVerdict.value = 'comment'
    }
  },
)

const head = computed(() => pull.value?.head ?? '')
const defaultBranch = computed(() => repo.branches.value.find((b) => b.isDefault)?.name)
const forceDialog = useBranchDialog({
  create: async () => undefined,
  remove: async (_name, force) => {
    if (force) await forceDeleteBranch()
  },
})
watch(forceBranch, (asked) => {
  if (!asked) return
  forceBranch.value = false
  forceDialog.openForce(head.value)
})

// Text on its way to the server is not counted.
const unsent = computed(
  () =>
    (!!draft.value.trim() && !comment.busy.value) ||
    (!!lineDraft.value.trim() && !discussion.value?.busy) ||
    (pending.value.length > 0 && !review.busy.value) ||
    (!!typed.reviewBody.value.trim() &&
      reviewing.value &&
      pull.value?.state === 'open' &&
      !review.busy.value) ||
    (!!typed.replyDraft.value.trim() &&
      discussion.value?.replying != null &&
      !discussion.value.busy) ||
    (!!typed.dismissMessage.value.trim() && dismissing.value !== null && !dismiss.busy.value) ||
    (typed.editingTitle.value &&
      typed.titleDraft.value.trim() !== pull.value?.title &&
      !titleAction.busy.value) ||
    (typed.editingBody.value &&
      typed.bodyDraft.value !== pull.value?.body &&
      !bodyAction.busy.value),
)
useUnloadGuard(() => !!me.value && unsent.value)

/** Leaving the pull request drops comments that were not sent, so it asks, except where the app itself sends a
 * signed-out person or one who has to set up two-factor. */
function mayLeave(to: RouteLocationNormalized, from: RouteLocationNormalized) {
  const same =
    String(to.name) in TABS &&
    (['owner', 'name', 'number'] as const).every((k) => to.params[k] === from.params[k])
  const sentAway = !me.value || (!!twoFactorDue.value && to.path === SECURITY_PATH)
  return same || sentAway || !unsent.value || window.confirm(DISCARD)
}
onBeforeRouteLeave(mayLeave)
onBeforeRouteUpdate(mayLeave)
</script>

<template>
  <NotFoundView v-if="!pull && page.missing.value" />
  <PynViewError v-else-if="!pull && pageError">{{ pageError }}</PynViewError>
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
      v-model:editing-title="typed.editingTitle.value"
      v-model:title-draft="typed.titleDraft.value"
      v-model:editing-body="typed.editingBody.value"
      v-model:body-draft="typed.bodyDraft.value"
      v-model:review-body="typed.reviewBody.value"
      v-model:review-verdict="typed.reviewVerdict.value"
      v-model:dismiss-message="typed.dismissMessage.value"
      v-model:reply-draft="typed.replyDraft.value"
      :pull="pull"
      :tab="tab"
      :base-path="basePath"
      :owner="target.owner"
      :name="target.name"
      :me="me || undefined"
      :commits="commits ?? []"
      :events="events ?? []"
      :has-more-events="!!events && eventsAfter !== null"
      :events-more-at="eventsMoreAt"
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
      :can-delete-branch="abilities.canMerge && !!head && head !== defaultBranch"
      :branch-deleted="branchDeleted"
      :branch-busy="branch.busy.value"
      :branch-error="branch.error.value || undefined"
      :policy-href="blobPath(target, POLICY_PATH)"
      @delete-branch="onDeleteBranch"
      @restore-branch="onRestoreBranch"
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
      :reviewer-searchable="reviewerSearchable"
      :reviewer-search-busy="reviewerSearching"
      :reviewer-search-error="reviewerSearchError || undefined"
      :reviewer-has-more="reviewerHasMore"
      :reviewer-loading-more="reviewerLoadingMore"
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
      @search-reviewers="onSearchReviewers"
      @more-reviewers="onMoreReviewers"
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
  <PynBranchDialog
    :open="forceDialog.open.value"
    mode="delete"
    :name="forceDialog.name.value"
    :branches="repo.branches.value"
    :unmerged="forceDialog.unmerged.value"
    :busy="forceDialog.busy.value"
    :error="forceDialog.error.value || undefined"
    @close="forceDialog.close"
    @delete="forceDialog.remove"
  />
</template>
