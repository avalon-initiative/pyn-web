<script setup lang="ts">
import {
  ISSUE_TYPES,
  milestoneKey,
  PynIssueList,
  PynViewAction,
  PynViewHeader,
  PynViewNotice,
  PynViewSummary,
  repoPath,
} from '@avalon-initiative/pyn-common-ui'
import type {
  IssueLabel,
  IssueState,
  IssueSummary,
  MilestoneRef,
  MilestoneScope,
} from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { listIssues, listLabels } from '../api/issues'
import { issueMilestones } from '../api/milestones'
import { useAction } from '../state/action.state'
import { repoKey, sessionKey } from '../state/context.state'
import { useT } from '../state/i18n.state'
import { searchIssues, toIssueSummary, toLabel } from '../state/issue.state'
import { milestoneHref, toMilestone } from '../state/milestone.state'

// Set on a milestone's own page and the Epics page, which show only those issues.
const props = defineProps<{ fixedMilestone?: number; fixedType?: string }>()

const PAGE_SIZE = 30
// The search runs in the browser, so it reads at most this many pages of the newest.
const MAX_PAGES = 10

const { t } = useT()
const { target, frozen, issuesSupported } = inject(repoKey)!
const signedIn = inject(sessionKey)!.user
const route = useRoute()
const router = useRouter()

const queryText = (v: unknown) => (typeof v === 'string' ? v : '')
const status = computed<IssueState>(() => (route.query.state === 'closed' ? 'closed' : 'open'))
const labelName = computed(() => queryText(route.query.label))
const type = computed(() => props.fixedType ?? (queryText(route.query.type) || null))
// The address holds the library's key: a number, `organization:<number>` or `none`.
const milestoneQuery = computed(() => {
  const v = queryText(route.query.milestone)
  if (props.fixedMilestone !== undefined) return ''
  return /^((organization:)?\d+|none)$/.test(v) ? v : ''
})
const selectedMilestone = computed(() => {
  const v = milestoneQuery.value
  if (!v) return null
  return v === 'none' ? v : Number(v.split(':').pop())
})
const selectedMilestoneScope = computed<MilestoneScope | undefined>(() =>
  milestoneQuery.value.startsWith('organization:') ? 'organization' : undefined,
)
// Null without milestones: an older server, or they could not be read.
const milestones = ref<MilestoneRef[] | null>(null)
const query = ref(queryText(route.query.q))
const page = ref(1)
const all = ref<IssueSummary[]>([])
const labels = ref<IssueLabel[]>([])
const total = ref(0)
const otherTotal = ref(0)
const capped = ref(false)
const loading = ref(true)
const { error, attempt } = useAction()

const found = computed(() => searchIssues(all.value, query.value))
const rows = computed(() => found.value.slice((page.value - 1) * PAGE_SIZE, page.value * PAGE_SIZE))
const counts = computed(() => {
  const shown = query.value.trim() ? found.value.length : total.value
  return status.value === 'open'
    ? { open: shown, closed: otherTotal.value }
    : { open: otherTotal.value, closed: shown }
})
const selectedLabel = computed(
  () => labels.value.find((l) => l.name === labelName.value)?.id ?? null,
)
// The Epics page's own type is not a filter the reader chose.
const filtered = computed(() =>
  props.fixedType
    ? !!(query.value.trim() || labelName.value) || selectedMilestone.value !== null
    : undefined,
)
const newHref = computed(() => {
  if (!signedIn.value || frozen.value) return undefined
  const href = repoPath(target.value, 'issues/new')
  if (props.fixedType) return `${href}?type=${props.fixedType}`
  return props.fixedMilestone === undefined ? href : `${href}?milestone=${props.fixedMilestone}`
})

let seq = 0
async function load() {
  const mine = ++seq
  const repo = target.value
  const only = props.fixedMilestone?.toString() ?? milestoneQuery.value
  const filter = {
    label: labelName.value || undefined,
    type: type.value ?? undefined,
    milestone: only || undefined,
  }
  const state = status.value
  loading.value = true
  all.value = []
  const read = async () => {
    const out: IssueSummary[] = []
    let before: number | undefined
    let count = 0
    let more = false
    for (let i = 0; i < MAX_PAGES; i++) {
      const res = await listIssues(repo, { ...filter, state, before, limit: 100 })
      if (i === 0) count = res.total
      out.push(...res.issues.map((x) => toIssueSummary(x, repo)))
      more = res.next_before != null
      if (!more) break
      before = res.next_before!
    }
    return { out, count, more }
  }
  await attempt(async () => {
    try {
      const other = state === 'open' ? 'closed' : 'open'
      const [shown, rest] = await Promise.all([
        read(),
        listIssues(repo, { ...filter, state: other, limit: 1 }),
      ])
      if (mine !== seq) return
      all.value =
        props.fixedMilestone === undefined
          ? shown.out
          : shown.out.map((i) => ({ ...i, milestone: null }))
      total.value = shown.count
      otherTotal.value = rest.total
      capped.value = shown.more
    } catch (e) {
      if (mine === seq) throw e
    }
  })
  if (mine === seq) loading.value = false
}

async function loadLabels() {
  const repo = target.value
  labels.value = []
  try {
    const found = await listLabels(repo)
    if (repo === target.value) labels.value = found.map(toLabel)
  } catch {
    // Without them there is no label filter.
  }
}

async function loadMilestones() {
  const repo = target.value
  milestones.value = null
  if (props.fixedMilestone !== undefined) return
  try {
    const [open, closed] = await Promise.all([
      issueMilestones(repo, 'open'),
      issueMilestones(repo, 'closed'),
    ])
    if (repo === target.value)
      milestones.value = [...open, ...closed].map((m) =>
        toMilestone(m, () => milestoneHref(repo, m)),
      )
  } catch {
    // Without them there is no milestone filter or link.
  }
}

const go = (change: Record<string, string | undefined>) =>
  router.replace({ query: { ...route.query, ...change } })
const setStatus = (s: IssueState) => go({ state: s === 'open' ? undefined : s })
const setLabel = (id: number | null) => go({ label: labels.value.find((l) => l.id === id)?.name })
const setType = (v: string | null) => go({ type: v ?? undefined })
const setMilestone = (v: number | 'none' | null, scope?: MilestoneScope) =>
  go({ milestone: typeof v === 'number' ? milestoneKey(v, scope) : (v ?? undefined) })

watch(query, (q) => {
  page.value = 1
  if (q !== queryText(route.query.q)) void go({ q: q || undefined })
})
watch(
  () => route.query.q,
  (q) => (query.value = queryText(q)),
)
watch(
  target,
  () => {
    void loadLabels()
    void loadMilestones()
  },
  { immediate: true },
)
watch(
  [target, status, labelName, type, milestoneQuery, () => props.fixedMilestone],
  () => {
    page.value = 1
    total.value = 0
    otherTotal.value = 0
    capped.value = false
    void load()
  },
  { immediate: true },
)
</script>

<template>
  <PynViewSummary v-if="issuesSupported === false">{{
    t('issueViews.unsupported')
  }}</PynViewSummary>
  <template v-else>
    <PynViewHeader v-if="fixedType" :title="t('issueViews.epicsTab')">
      <PynViewAction v-if="newHref" :href="newHref" primary>{{
        t('issueViews.newEpic')
      }}</PynViewAction>
    </PynViewHeader>
    <PynViewHeader v-else-if="milestones" :title="t('issueViews.tab')">
      <PynViewAction :href="repoPath(target, 'milestones')">{{
        t('milestoneViews.title')
      }}</PynViewAction>
    </PynViewHeader>
    <PynViewNotice v-if="capped" tone="info">{{
      t('issueViews.capped', { shown: all.length, total })
    }}</PynViewNotice>
    <PynIssueList
      v-model:query="query"
      :issues="rows"
      :count="found.length"
      :counts="counts"
      :status="status"
      :labels="labels"
      :selected-label="selectedLabel"
      :kind="fixedType === 'epic' ? 'epic' : undefined"
      :types="fixedType ? undefined : ISSUE_TYPES"
      :milestones="milestones ?? undefined"
      :selected-milestone="selectedMilestone"
      :selected-milestone-scope="selectedMilestoneScope"
      :selected-type="type"
      :filtered="filtered"
      :page="page"
      :page-size="PAGE_SIZE"
      :loading="loading"
      :error="error || undefined"
      :new-href="fixedType ? undefined : newHref"
      @update:status="setStatus"
      @select-label="setLabel"
      @select-type="setType"
      @select-milestone="setMilestone"
      @update:page="page = $event"
    />
  </template>
</template>
