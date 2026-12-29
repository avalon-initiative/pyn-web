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
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import type { RouteLocationNormalized } from 'vue-router'
import { ApiError } from '../api/client'
import * as api from '../api/milestones'
import { useAction } from '../state/action.state'
import { repoKey, sessionKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'
import { useT } from '../state/i18n.state'
import { milestoneBody, toMilestone } from '../state/milestone.state'
import { usePagedList } from '../state/paged.state'
import { SECURITY_PATH, twoFactorDue } from '../state/two-factor.state'
import { useUnloadGuard } from '../state/unload-guard.state'

const { t } = useT()
const { target, permissions, frozen } = inject(repoKey)!
const me = inject(sessionKey)!.user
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
const changed = ref(false)
// Bumped on each repo or tab switch.
let view = 0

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
    change.error.value = ''
  })
}
const create = (m: NewMilestone) => write(() => api.createMilestone(target.value, milestoneBody(m)))
const update = (m: NewMilestone & { number: number }) =>
  write(() => api.updateMilestone(target.value, m.number, milestoneBody(m)))
async function setState(number: number, state: IssueState) {
  const from = view
  await change.attempt(async () => {
    await api.updateMilestone(target.value, number, { state })
    await reload()
  })
  if (from !== view) change.error.value = ''
}
const onDelete = (number: number) =>
  remove.attempt(async () => {
    await api.deleteMilestone(target.value, number)
    await reload()
    change.error.value = ''
  })

const setStatus = (s: IssueState) =>
  router.replace({ query: { ...route.query, state: s === 'open' ? undefined : s } })

// The library form keeps its own fields, so they are read from the page.
function onInput(event: Event) {
  const form = (event.target as Element).closest('form')
  if (!form) return
  const value = (selector: string) => form.querySelector<HTMLInputElement>(selector)!.value
  const old = list.items.value.find((m) => m.number === editing.value)
  changed.value =
    value('input:not([type=date])').trim() !== (old?.title ?? '') ||
    value('textarea').trim() !== (old?.description ?? '') ||
    value('input[type=date]') !== (old?.dueOn ?? '')
}
const unsent = () => editing.value !== null && changed.value && !save.busy.value
useUnloadGuard(() => !!me.value && unsent())

/** Asks before a changed form is dropped; the new-milestone form stays open across tabs. */
function mayLeave(to: RouteLocationNormalized) {
  const samePage =
    to.name === 'milestones' && ['owner', 'name'].every((k) => to.params[k] === route.params[k])
  const kept = samePage && (editing.value === 'new' || to.query.state === route.query.state)
  const sentAway = !me.value || (!!twoFactorDue.value && to.path === SECURITY_PATH)
  if (kept || sentAway || !unsent()) return true
  if (!window.confirm(t('issueViews.discard'))) return false
  editing.value = null
  return true
}
onBeforeRouteLeave(mayLeave)
onBeforeRouteUpdate(mayLeave)

watch(editing, () => {
  changed.value = false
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
    view++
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
      @input="onInput"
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
