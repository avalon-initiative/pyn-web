<script setup lang="ts">
import {
  ISSUE_TYPES,
  PynNewIssue,
  PynViewNotice,
  PynViewSummary,
  repoPath,
} from '@avalon-initiative/pyn-common-ui'
import type {
  IssueLabel,
  Milestone,
  MilestoneScope,
  NewIssueDraft,
} from '@avalon-initiative/pyn-common-ui'
import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import {
  addIssueAssignee,
  addIssueLabel,
  addIssueTeam,
  createIssue,
  listLabels,
} from '../api/issues'
import { issueMilestones, setIssueMilestone } from '../api/milestones'
import { useAction } from '../state/action.state'
import { useAssigneeSearch } from '../state/assignee-search.state'
import { repoKey, sessionKey } from '../state/context.state'
import { describeError } from '../state/error.state'
import { canWrite } from '../state/freeze.state'
import { useT } from '../state/i18n.state'
import { issueKey, leaveNotice } from '../state/issue-notice.state'
import type { IssueNotice } from '../state/issue-notice.state'
import { toLabel } from '../state/issue.state'
import { useLeaveGuard } from '../state/leave-guard.state'
import { milestoneHref, toMilestone } from '../state/milestone.state'
import { refreshWorkCounts } from '../state/my-work.state'
import { hasRole } from '../state/repo-access.state'

const { t } = useT()
const { target, repo, permissions, frozen, issuesSupported, reloadIssues } = inject(repoKey)!
const me = inject(sessionKey)!.user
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
const viewer = computed(() => (me.value ? { user: me.value } : undefined))
const people = useAssigneeSearch({ target, me, may: triage })
const page = ref<InstanceType<typeof PynNewIssue> | null>(null)
const internal = ref(false)
const createMore = ref(false)
const labels = ref<IssueLabel[]>([])
const picked = ref<number[]>([])
const assignees = ref<string[]>([])
const teams = ref<string[]>([])
// The last issue opened with "Create more" on, and what of it was not set.
const made = ref<{ number: number; failed: string[] }>()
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
    labels.value = []
    picked.value = []
    assignees.value = []
    teams.value = []
    made.value = undefined
    if (!triage.value) return
    void listLabels(to)
      .then((found) => {
        if (to === target.value) labels.value = found.map(toLabel)
      })
      // Without them no label is offered.
      .catch(() => {})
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

// The issue exists by now: a failure is reported, never retried by opening another.
async function setRest(number: number, issue: NewIssueDraft): Promise<IssueNotice> {
  const to = target.value
  const failed: IssueNotice = {}
  async function set(
    part: keyof IssueNotice,
    message: (values: { error: string }) => string,
    writes: (() => Promise<unknown>)[],
  ) {
    try {
      for (const write of writes) await write()
    } catch (e) {
      failed[part] = message({ error: describeError(e) })
    }
  }
  const { milestone, milestoneScope } = issue
  if (milestone !== undefined)
    await set('milestone', (v) => t('issueViews.milestoneNotSet', v), [
      () => setIssueMilestone(to, number, milestone, milestoneScope),
    ])
  await set(
    'labels',
    (v) => t('issueViews.labelsNotSet', v),
    (issue.labels ?? []).map((id) => () => addIssueLabel(to, number, id)),
  )
  await set('assignees', (v) => t('issueViews.assigneesNotSet', v), [
    ...(issue.assignees ?? []).map((user) => () => addIssueAssignee(to, number, user)),
    ...(issue.teamAssignees ?? []).map((slug) => () => addIssueTeam(to, number, slug)),
  ])
  if (issue.assignees || issue.teamAssignees) void refreshWorkCounts()
  return failed
}

let left = false
onBeforeUnmount(() => (left = true))

async function submit(issue: NewIssueDraft) {
  const to = target.value
  made.value = undefined
  const opened = await create.attempt(async () => {
    const { number } = await createIssue(to, {
      title: issue.title,
      body: issue.body,
      type: issue.type,
      internal: issue.internal,
    })
    guard.settle()
    const failed = await setRest(number, issue)
    void reloadIssues?.()
    // Someone who has moved on is not pulled back.
    if (left || to !== target.value) return
    if (issue.createMore) {
      made.value = { number, failed: Object.values(failed) }
    } else {
      leaveNotice(issueKey(to.owner, to.name, number), failed)
      await router.push(repoPath(to, `issues/${number}`))
    }
  })
  // The fields take focus again only once they are no longer busy.
  if (opened && issue.createMore && to === target.value) await page.value?.reset()
}
</script>

<template>
  <PynViewSummary v-if="issuesSupported === false">{{
    t('issueViews.unsupported')
  }}</PynViewSummary>
  <template v-else>
    <PynViewNotice v-if="made" :tone="made.failed.length ? 'warning' : 'success'">
      <RouterLink :to="repoPath(target, `issues/${made.number}`)">{{
        t('issueViews.created', { number: made.number })
      }}</RouterLink>
      <p v-for="message in made.failed" :key="message">{{ message }}</p>
    </PynViewNotice>
    <PynNewIssue
      ref="page"
      v-model:title="title"
      v-model:body="body"
      v-model:type="type"
      v-model:internal="internal"
      v-model:picked-labels="picked"
      v-model:assignees="assignees"
      v-model:teams="teams"
      v-model:milestone="milestone"
      v-model:milestone-scope="milestoneScope"
      v-model:create-more="createMore"
      :viewer="viewer"
      :owner="target.owner"
      :name="target.name"
      :can-set-internal="member"
      :can-assign="triage"
      :assignee-candidates="people.candidates.value"
      :team-candidates="people.teamCandidates.value"
      assignee-searchable
      :assignee-search-busy="people.searchBusy.value"
      :assignee-search-error="people.searchError.value || undefined"
      :can-label="triage"
      :labels="labels"
      :can-milestone="triage && !!milestones.length"
      :milestones="triage ? milestones : undefined"
      :busy="create.busy.value"
      :error="create.error.value || undefined"
      :cancel-href="listHref"
      @search-assignees="people.searchAssignees"
      @submit="submit"
    />
  </template>
</template>
