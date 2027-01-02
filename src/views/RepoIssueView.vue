<script setup lang="ts">
import {
  PynIssuePage,
  PynLoading,
  PynSignInPrompt,
  PynViewError,
  PynViewSummary,
} from '@avalon-initiative/pyn-common-ui'
import { computed, inject } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute } from 'vue-router'
import type { RouteLocationNormalized } from 'vue-router'
import { repoKey, sessionKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'
import { useT } from '../state/i18n.state'
import { useIssuePage } from '../state/issue-page.state'
import { commentOrder } from '../state/preferences.state'
import { hasRole } from '../state/repo-access.state'
import { signInHref } from '../state/sign-in.state'
import { SECURITY_PATH, twoFactorDue } from '../state/two-factor.state'
import { useUnloadGuard } from '../state/unload-guard.state'
import NotFoundView from './NotFoundView.vue'

const { t } = useT()
const { target, repo, permissions, frozen, issuesSupported, reloadIssues } = inject(repoKey)!
const me = inject(sessionKey)!.user
const route = useRoute()
const number = computed(() => Number(route.params.number))
const triage = computed(() => canWrite(permissions.value.includes('checkin'), frozen.value))

const p = useIssuePage({
  target,
  number,
  me,
  triage,
  frozen,
  changed: () => void reloadIssues?.(),
})

const canPostInternal = computed(
  () => p.signedIn.value && hasRole(permissions.value, repo.value?.visibility),
)

useUnloadGuard(() => !!me.value && p.unsent.value)

/** Leaving drops text that was not sent, so it asks, except where the app itself sends the person. */
function mayLeave(to: RouteLocationNormalized) {
  const same =
    to.name === 'issue' &&
    ['owner', 'name', 'number'].every((k) => to.params[k] === route.params[k])
  const sentAway = !me.value || (!!twoFactorDue.value && to.path === SECURITY_PATH)
  return same || sentAway || !p.unsent.value || window.confirm(t('issueViews.discard'))
}
onBeforeRouteLeave(mayLeave)
onBeforeRouteUpdate(mayLeave)
</script>

<template>
  <PynViewSummary v-if="issuesSupported === false">{{
    t('issueViews.unsupported')
  }}</PynViewSummary>
  <NotFoundView v-else-if="!p.issue.value && p.page.missing.value && issuesSupported" />
  <PynViewError v-else-if="!p.issue.value && p.page.error.value && issuesSupported">{{
    p.page.error.value
  }}</PynViewError>
  <PynLoading v-else-if="!p.issue.value" variant="block" />
  <template v-else>
    <PynViewError v-if="p.page.error.value">{{ p.page.error.value }}</PynViewError>
    <PynIssuePage
      v-model:comment="p.comment.value"
      v-model:comment-internal="p.commentInternal.value"
      v-model:editing-title="p.editingTitle.value"
      v-model:title-draft="p.titleDraft.value"
      v-model:editing-id="p.editingId.value"
      v-model:edit-draft="p.editDraft.value"
      :issue="p.issue.value"
      :owner="target.owner"
      :name="target.name"
      :timeline="p.timeline.value"
      :order="commentOrder"
      :editable="p.editable.value"
      :editable-comments="p.editableComments.value"
      :title-saving="p.title.busy.value"
      :title-error="p.title.error.value || undefined"
      :edit-saving="p.edit.busy.value"
      :edit-error="p.edit.error.value || undefined"
      :can-comment="p.signedIn.value"
      :can-post-internal="canPostInternal"
      :can-set-internal="triage"
      :internal-busy="p.visibility.busy.value"
      :internal-error="p.visibility.error.value || undefined"
      :deletable-comments="p.deletableComments.value"
      :comment-deleting="p.remove.busy.value"
      :comment-delete-error="p.remove.error.value || undefined"
      :comment-saving="p.post.busy.value"
      :comment-error="p.post.error.value || undefined"
      :can-close="p.editable.value"
      :can-reopen="p.canReopen.value"
      :state-saving="p.state.busy.value"
      :state-error="p.state.error.value || undefined"
      :can-assign="triage"
      :assignee-candidates="p.candidates.value"
      :team-candidates="p.teamCandidates.value"
      assignee-searchable
      :assignee-search-busy="p.searchBusy.value"
      :assignee-search-error="p.searchError.value || undefined"
      :assignees-busy="p.assign.busy.value"
      :assignees-error="p.assign.error.value || undefined"
      :can-label="triage"
      :labels="p.labels.value"
      :labels-busy="p.label.busy.value"
      :labels-error="p.label.error.value || undefined"
      @save-title="p.saveTitle"
      @save-body="p.saveBody"
      @save-comment="p.saveComment"
      @submit-comment="p.submitComment"
      @close="p.close"
      @reopen="p.reopen"
      @set-internal="p.setInternal"
      @delete-comment="p.deleteComment"
      @assign="p.addAssignee"
      @unassign="p.removeAssignee"
      @assign-team="p.addTeam"
      @unassign-team="p.removeTeam"
      @search-assignees="p.searchAssignees"
      :can-milestone="triage && !!p.milestones.value"
      :milestones="p.milestones.value ?? undefined"
      :milestone-busy="p.milestone.busy.value"
      :milestone-error="p.milestone.error.value || undefined"
      @set-milestone="p.setMilestone"
      @add-label="p.addLabel"
      @remove-label="p.removeLabel"
    >
      <template v-if="!me" #comment>
        <PynSignInPrompt
          :message="t('issueViews.signInToComment')"
          :sign-in-href="signInHref(route.fullPath)"
          :heading-level="2"
        />
      </template>
    </PynIssuePage>
  </template>
</template>
