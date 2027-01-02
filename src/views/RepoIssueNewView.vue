<script setup lang="ts">
import {
  ISSUE_TYPES,
  PynIssueTemplateChooser,
  PynNewIssue,
  PynViewNotice,
  PynViewSummary,
  repoPath,
} from '@avalon-initiative/pyn-common-ui'
import type {
  IssueFormValues,
  IssueLabel,
  IssueTemplate,
  Milestone,
  MilestoneScope,
  NewIssueDraft,
} from '@avalon-initiative/pyn-common-ui'
import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { addIssueTeam, createIssue, listIssueTemplates, listLabels } from '../api/issues'
import { issueMilestones, setIssueMilestone } from '../api/milestones'
import type { Schemas } from '../api/schema'
import { useAction } from '../state/action.state'
import { useAssigneeSearch } from '../state/assignee-search.state'
import { repoKey, sessionKey } from '../state/context.state'
import { describeError } from '../state/error.state'
import { canWrite } from '../state/freeze.state'
import { useT } from '../state/i18n.state'
import { issueKey, leaveNotice } from '../state/issue-notice.state'
import type { IssueNotice } from '../state/issue-notice.state'
import { draftTyped, issueBody, toTemplate } from '../state/issue-template.state'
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
const labelsLoaded = ref(false)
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
    labelsLoaded.value = false
    picked.value = []
    assignees.value = []
    teams.value = []
    made.value = undefined
    if (!triage.value) return
    void listLabels(to)
      .then((found) => {
        if (to !== target.value) return
        labels.value = found.map(toLabel)
        labelsLoaded.value = true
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

// Null while they load.
const offered = ref<Schemas['IssueTemplates'] | null>(null)
const values = ref<IssueFormValues>({})
const rechoosing = ref(false)
const templates = computed(() =>
  (offered.value?.templates ?? []).map((w) => toTemplate(w, t('issueViews.fieldUnsupported'))),
)
const contactLinks = computed(() => offered.value?.contact_links ?? [])
const offers = computed(() => !!(templates.value.length || contactLinks.value.length))
const blank = computed(() => !offers.value || !!offered.value?.blank_issues)
// The address holds the choice: a template's id, or `blank`. Undefined until one is made.
const choice = computed<IssueTemplate | null | undefined>(() => {
  if (!offered.value) return undefined
  const asked = route.query.template
  const found = templates.value.find((v) => v.id === asked)
  if (found) return found
  return !offers.value || (asked === 'blank' && blank.value) ? null : undefined
})
const chosen = computed(() => choice.value ?? null)
const problems = computed(() =>
  permissions.value.includes('checkin') ? (offered.value?.problems ?? []) : [],
)

const guard = useLeaveGuard(t('issueViews.discard'))
watch([title, body, values], () =>
  guard.mark(draftTyped(chosen.value, title.value, body.value, values.value)),
)

watch(
  [() => target.value.owner, () => target.value.name],
  async () => {
    const to = target.value
    offered.value = null
    rechoosing.value = false
    values.value = {}
    // What a template filled in does not follow to another repository.
    if (!guard.dirty.value) title.value = body.value = ''
    // Without them a blank issue can still be opened.
    const none = {
      blank_issues: true,
      contact_links: [],
      problems: [],
      templates: [],
      source: null,
    }
    const found = await listIssueTemplates(to).catch(() => none)
    if (to === target.value) offered.value = found
  },
  { immediate: true },
)

async function choose(template: IssueTemplate | null) {
  rechoosing.value = false
  await router.replace({ query: { ...route.query, template: template?.id ?? 'blank' } })
}

function closeChooser() {
  if (rechoosing.value) rechoosing.value = false
  else void router.push(listHref.value)
}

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
    'assignees',
    (v) => t('issueViews.assigneesNotSet', v),
    (issue.teamAssignees ?? []).map((slug) => () => addIssueTeam(to, number, slug)),
  )
  return failed
}

// Lists replace the template's, so they are sent only by someone who saw and could change them.
function createRequest(issue: NewIssueDraft): Schemas['CreateIssue'] {
  const template = chosen.value
  const wire = offered.value?.templates.find((w) => w.id === template?.id) ?? null
  const request: Schemas['CreateIssue'] = {
    title: issue.title,
    body: issueBody(wire, template, values.value, issue.body),
    type: issue.type,
    internal: issue.internal,
    template: template?.id,
  }
  if (!triage.value) return request
  if (template || issue.assignees) request.assignees = issue.assignees ?? []
  if (labelsLoaded.value && (template || issue.labels))
    request.labels = labels.value.filter((l) => issue.labels?.includes(l.id)).map((l) => l.name)
  return request
}

let left = false
onBeforeUnmount(() => (left = true))

async function submit(issue: NewIssueDraft) {
  const to = target.value
  made.value = undefined
  const opened = await create.attempt(async () => {
    const assigns = !!(issue.assignees || issue.teamAssignees || chosen.value?.assignees?.length)
    const { number } = await createIssue(to, createRequest(issue))
    guard.settle()
    const failed = await setRest(number, issue)
    if (assigns) void refreshWorkCounts()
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
    <PynViewNotice v-if="problems.length" tone="warning">
      <p>{{ t('issueViews.templateProblems') }}</p>
      <p v-for="p in problems" :key="`${p.path} ${p.message}`">
        {{ p.skipped ? t('issueViews.templateSkipped', p) : t('issueViews.templateProblem', p) }}
      </p>
    </PynViewNotice>
    <PynViewSummary v-if="!offered">{{ t('issueViews.loadingTemplates') }}</PynViewSummary>
    <PynIssueTemplateChooser
      v-else
      :open="rechoosing || choice === undefined"
      :templates="templates"
      :blank="blank"
      :contact-links="contactLinks"
      @choose="choose"
      @close="closeChooser"
    />
    <PynNewIssue
      v-if="choice !== undefined"
      ref="page"
      v-model:title="title"
      v-model:body="body"
      v-model:values="values"
      :template="chosen"
      :can-choose-template="offers"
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
      @choose-template="rechoosing = true"
    />
  </template>
</template>
