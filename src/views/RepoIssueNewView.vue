<script setup lang="ts">
import {
  ISSUE_TYPES,
  PynIssueForm,
  PynViewSummary,
  repoPath,
} from '@avalon-initiative/pyn-common-ui'
import type { Milestone, MilestoneScope, NewIssue } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { createIssue } from '../api/issues'
import { issueMilestones, setIssueMilestone } from '../api/milestones'
import { useAction } from '../state/action.state'
import { repoKey } from '../state/context.state'
import { describeError } from '../state/error.state'
import { canWrite } from '../state/freeze.state'
import { useT } from '../state/i18n.state'
import { issueKey, leaveNotice } from '../state/issue-notice.state'
import { useLeaveGuard } from '../state/leave-guard.state'
import { milestoneHref, toMilestone } from '../state/milestone.state'
import { hasRole } from '../state/repo-access.state'

const { t } = useT()
const { target, repo, permissions, frozen, issuesSupported, reloadIssues } = inject(repoKey)!
const router = useRouter()
const route = useRoute()
const create = useAction()
const title = ref('')
const body = ref('')
// The Epics page asks for its type in the address.
const asked = ISSUE_TYPES.find((v) => v === route.query.type)
const type = ref<string>(asked ?? 'issue')
const listHref = computed(() => repoPath(target.value, asked === 'epic' ? 'epics' : 'issues'))

const member = computed(() => hasRole(permissions.value, repo.value?.visibility))
const triage = computed(() => canWrite(permissions.value.includes('checkin'), frozen.value))
const milestones = ref<Milestone[]>([])
const milestone = ref<number | null>(null)
const milestoneScope = ref<MilestoneScope>()
watch(
  [() => target.value.owner, () => target.value.name, triage],
  async () => {
    const to = target.value
    milestones.value = []
    milestone.value = null
    milestoneScope.value = undefined
    if (!triage.value) return
    try {
      const open = await issueMilestones(to, 'open')
      if (to !== target.value) return
      milestones.value = open.map((m) => toMilestone(m, () => milestoneHref(to, m)))
      const asked = Number(route.query.milestone)
      // A milestone's page asks for a repository one.
      if (open.some((m) => m.number === asked && m.scope !== 'organization'))
        milestone.value = asked
    } catch {
      // Without them no milestone is offered.
    }
  },
  { immediate: true },
)

const guard = useLeaveGuard(t('issueViews.discard'))
watch([title, body], ([a, b]) => guard.mark(!!(a.trim() || b.trim())))

function submit(issue: NewIssue) {
  const to = target.value
  return create.attempt(async () => {
    const made = await createIssue(to, {
      title: issue.title,
      body: issue.body,
      type: issue.type,
      internal: issue.internal,
    })
    guard.settle()
    if (issue.milestone !== undefined) {
      try {
        await setIssueMilestone(to, made.number, issue.milestone, issue.milestoneScope)
      } catch (e) {
        // The issue exists: going to it, not staying, keeps a retry from opening another.
        leaveNotice(
          issueKey(to.owner, to.name, made.number),
          t('issueViews.milestoneNotSet', { error: describeError(e) }),
        )
      }
    }
    void reloadIssues?.()
    await router.push(repoPath(to, `issues/${made.number}`))
  })
}
</script>

<template>
  <PynViewSummary v-if="issuesSupported === false">{{
    t('issueViews.unsupported')
  }}</PynViewSummary>
  <PynIssueForm
    v-else
    v-model:title="title"
    v-model:body="body"
    v-model:type="type"
    v-model:milestone="milestone"
    v-model:milestone-scope="milestoneScope"
    :can-set-internal="member"
    :milestones="milestones"
    :busy="create.busy.value"
    :error="create.error.value || undefined"
    :cancel-href="listHref"
    @submit="submit"
  />
</template>
