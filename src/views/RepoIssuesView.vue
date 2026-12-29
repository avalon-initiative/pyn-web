<script setup lang="ts">
import {
  ISSUE_TYPES,
  PynIssueList,
  PynViewNotice,
  PynViewSummary,
  repoPath,
} from '@avalon-initiative/pyn-common-ui'
import type { IssueLabel, IssueState, IssueSummary } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { listIssues, listLabels } from '../api/issues'
import { useAction } from '../state/action.state'
import { repoKey, sessionKey } from '../state/context.state'
import { useT } from '../state/i18n.state'
import { searchIssues, toIssueSummary, toLabel } from '../state/issue.state'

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
const type = computed(() => queryText(route.query.type) || null)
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
const newHref = computed(() =>
  signedIn.value && !frozen.value ? repoPath(target.value, 'issues/new') : undefined,
)

let seq = 0
async function load() {
  const mine = ++seq
  const repo = target.value
  const filter = { label: labelName.value || undefined, type: type.value ?? undefined }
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
      all.value = shown.out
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

const go = (change: Record<string, string | undefined>) =>
  router.replace({ query: { ...route.query, ...change } })
const setStatus = (s: IssueState) => go({ state: s === 'open' ? undefined : s })
const setLabel = (id: number | null) => go({ label: labels.value.find((l) => l.id === id)?.name })
const setType = (v: string | null) => go({ type: v ?? undefined })

watch(query, (q) => {
  page.value = 1
  if (q !== queryText(route.query.q)) void go({ q: q || undefined })
})
watch(
  () => route.query.q,
  (q) => (query.value = queryText(q)),
)
watch(target, () => void loadLabels(), { immediate: true })
watch(
  [target, status, labelName, type],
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
      :types="ISSUE_TYPES"
      :selected-type="type"
      :page="page"
      :page-size="PAGE_SIZE"
      :loading="loading"
      :error="error || undefined"
      :new-href="newHref"
      @update:status="setStatus"
      @select-label="setLabel"
      @select-type="setType"
      @update:page="page = $event"
    />
  </template>
</template>
