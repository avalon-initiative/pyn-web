<script setup lang="ts">
import {
  PynMilestoneList,
  PynViewAction,
  PynViewHeader,
  PynViewSummary,
  repoPath,
} from '@avalon-initiative/pyn-common-ui'
import type { IssueState, Milestone, NewMilestone } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ApiError } from '../api/client'
import * as api from '../api/milestones'
import { useAction } from '../state/action.state'
import { repoKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'
import { useT } from '../state/i18n.state'
import { milestoneBody, toMilestone } from '../state/milestone.state'
import { usePagedList } from '../state/paged.state'

const { t } = useT()
const { target, permissions, frozen } = inject(repoKey)!
const route = useRoute()
const router = useRouter()

const canEdit = computed(() => canWrite(permissions.value.includes('checkin'), frozen.value))
const status = computed<IssueState>(() => (route.query.state === 'closed' ? 'closed' : 'open'))
const totals = ref({ open: 0, closed: 0 })
const editing = ref<number | 'new' | null>(null)
const save = useAction()
const change = useAction()
const remove = useAction()
const exists = ref(false)

async function read(state: IssueState, after?: string, limit?: number) {
  const repo = target.value
  const page = await api.listMilestones(repo, state, after, limit)
  if (repo === target.value) totals.value[state] = page.total
  return { items: page.milestones.map((m) => toMilestone(m, repo)), next: page.next_after }
}
const list = usePagedList<Milestone, string>((after) => read(status.value, after))
// An older server has no milestones route and answers 404.
const unsupported = computed(
  () => list.failure.value instanceof ApiError && list.failure.value.status === 404,
)

// The count of the tab that is not shown.
async function readOther() {
  try {
    await read(status.value === 'open' ? 'closed' : 'open', undefined, 1)
  } catch {
    // Its count stays as it was.
  }
}
const reload = () => Promise.all([list.refresh(), readOther()])

// `milestone_exists` belongs under the title field.
const write = (request: () => Promise<unknown>) => {
  exists.value = false
  return save.attempt(async () => {
    try {
      await request()
    } catch (e) {
      exists.value = e instanceof ApiError && e.code === 'milestone_exists'
      throw e
    }
    await reload()
  })
}
const create = (m: NewMilestone) => write(() => api.createMilestone(target.value, milestoneBody(m)))
const update = (m: NewMilestone & { number: number }) =>
  write(() => api.updateMilestone(target.value, m.number, milestoneBody(m)))
const setState = (number: number, state: IssueState) =>
  change.attempt(async () => {
    await api.updateMilestone(target.value, number, { state })
    await reload()
  })
const onDelete = (number: number) =>
  remove.attempt(async () => {
    await api.deleteMilestone(target.value, number)
    await reload()
  })

const setStatus = (s: IssueState) =>
  router.replace({ query: { ...route.query, state: s === 'open' ? undefined : s } })

watch(editing, () => {
  save.error.value = ''
  exists.value = false
})
watch(
  target,
  () => {
    totals.value = { open: 0, closed: 0 }
    editing.value = null
  },
  { flush: 'sync' },
)
watch(
  [target, status],
  () => {
    change.error.value = ''
    list.reset()
    void list.load()
    void readOther()
  },
  { immediate: true },
)
</script>

<template>
  <PynViewSummary v-if="unsupported">{{ t('milestoneViews.unsupported') }}</PynViewSummary>
  <template v-else>
    <PynViewHeader :title="t('milestoneViews.title')">
      <PynViewAction :href="repoPath(target, 'issues')">{{ t('issueViews.tab') }}</PynViewAction>
    </PynViewHeader>
    <PynMilestoneList
      v-model:editing="editing"
      :milestones="list.items.value"
      :counts="totals"
      :status="status"
      :can-edit="canEdit"
      :loading="!list.loaded.value && !list.error.value"
      :error="list.loaded.value ? undefined : list.error.value || undefined"
      :has-more="list.next.value !== null"
      :loading-more="list.busy.value"
      :busy="save.busy.value || change.busy.value || remove.busy.value"
      :save-error="exists ? undefined : save.error.value || undefined"
      :title-error="exists ? save.error.value || undefined : undefined"
      :state-error="change.error.value || (list.loaded.value && list.error.value) || undefined"
      :delete-error="remove.error.value || undefined"
      @update:status="setStatus"
      @create="create"
      @update="update"
      @close="setState($event, 'closed')"
      @reopen="setState($event, 'open')"
      @delete="onDelete"
      @more="list.more"
    />
  </template>
</template>
