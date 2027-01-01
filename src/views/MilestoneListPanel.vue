<script setup lang="ts">
import { PynMilestoneList, PynViewHeader, PynViewSummary } from '@avalon-initiative/pyn-common-ui'
import type { IssueState, Milestone, NewMilestone } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import type { RouteLocationNormalized } from 'vue-router'
import { ApiError } from '../api/client'
import { useAction } from '../state/action.state'
import { sessionKey } from '../state/context.state'
import { useT } from '../state/i18n.state'
import { milestoneBody, toMilestone } from '../state/milestone.state'
import { usePagedList } from '../state/paged.state'
import { SECURITY_PATH, twoFactorDue } from '../state/two-factor.state'
import { useUnloadGuard } from '../state/unload-guard.state'
import type { MilestoneSource } from '../types/milestone.types'

// The source is a new object when the page moves to another repository or organization.
const props = defineProps<{
  source: MilestoneSource
  canEdit: boolean
  /** Text under an empty list; the library's speaks of a repository. */
  emptyDescription?: string
}>()

const { t } = useT()
const me = inject(sessionKey)!.user
const route = useRoute()
const router = useRouter()

const status = computed<IssueState>(() => (route.query.state === 'closed' ? 'closed' : 'open'))
const totals = ref({ open: 0, closed: 0 })
const editing = ref<number | 'new' | null>(null)
const save = useAction()
const change = useAction()
const remove = useAction()
const exists = ref(false)
const changed = ref(false)
// Bumped on each source or tab switch.
let view = 0

async function read(state: IssueState, after?: string, limit?: number) {
  const source = props.source
  const page = await source.list(state, after, limit)
  if (source === props.source) totals.value[state] = page.total
  return { items: page.milestones.map((m) => toMilestone(m, source.href)), next: page.next_after }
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
const create = (m: NewMilestone) => write(() => props.source.create(milestoneBody(m)))
const update = (m: NewMilestone & { number: number }) =>
  write(() => props.source.update(m.number, milestoneBody(m)))
async function setState(number: number, state: IssueState) {
  const from = view
  await change.attempt(async () => {
    await props.source.update(number, { state })
    await reload()
  })
  if (from !== view) change.error.value = ''
}
const onDelete = (number: number) =>
  remove.attempt(async () => {
    await props.source.remove(number)
    await reload()
    change.error.value = ''
  })

const setStatus = (s: IssueState) =>
  router.replace({ query: { ...route.query, state: s === 'open' ? undefined : s } })

const unsent = () => editing.value !== null && changed.value && !save.busy.value
useUnloadGuard(() => !!me.value && unsent())

/** Asks before a changed form is dropped; the new-milestone form stays open across tabs. */
function mayLeave(to: RouteLocationNormalized) {
  const samePage =
    to.name === route.name && ['owner', 'name'].every((k) => to.params[k] === route.params[k])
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
  () => props.source,
  () => {
    totals.value = { open: 0, closed: 0 }
    editing.value = null
  },
  { flush: 'sync' },
)
watch(
  [() => props.source, status],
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
      <slot name="actions" />
    </PynViewHeader>
    <PynMilestoneList
      v-model:editing="editing"
      :milestones="list.items.value"
      :counts="totals"
      :status="status"
      :can-edit="canEdit"
      :empty-description="emptyDescription"
      :loading="!list.loaded.value && !list.error.value"
      :error="list.loaded.value ? undefined : list.error.value || undefined"
      :has-more="list.next.value !== null"
      :loading-more="list.busy.value"
      :busy="save.busy.value || change.busy.value || remove.busy.value"
      :save-error="exists ? undefined : save.error.value || undefined"
      :title-error="exists ? save.error.value || undefined : undefined"
      :state-error="change.error.value || (list.loaded.value && list.error.value) || undefined"
      :delete-error="remove.error.value || undefined"
      @dirty="changed = $event"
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
