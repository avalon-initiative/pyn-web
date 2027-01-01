<script setup lang="ts">
import {
  PynLoading,
  PynMilestoneHeader,
  PynViewAction,
  PynViewError,
  PynViewSummary,
} from '@avalon-initiative/pyn-common-ui'
import type { IssueState, Milestone, NewMilestone } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute } from 'vue-router'
import type { RouteLocationNormalized } from 'vue-router'
import { ApiError } from '../api/client'
import { useAction } from '../state/action.state'
import { sessionKey } from '../state/context.state'
import { useT } from '../state/i18n.state'
import { milestoneBody, toMilestone } from '../state/milestone.state'
import { SECURITY_PATH, twoFactorDue } from '../state/two-factor.state'
import { useUnloadGuard } from '../state/unload-guard.state'
import type { MilestoneSource } from '../types/milestone.types'
import NotFoundView from './NotFoundView.vue'

// The source is a new object when the page moves to another repository or organization.
const props = defineProps<{
  source: MilestoneSource
  canEdit: boolean
  /** The list of milestones. */
  listHref: string
}>()
defineSlots<{ default(slot: { number: number }): unknown }>()

const { t } = useT()
const me = inject(sessionKey)!.user
const route = useRoute()
const number = computed(() => Number(route.params.number))
const milestone = ref<Milestone | null>(null)
// `milestone_not_found` is a missing milestone; any other 404 is a server without them.
const missing = ref<'milestone' | 'support' | null>(null)
const { error, attempt } = useAction()
const editing = ref(false)
const changed = ref(false)
const save = useAction()
const change = useAction()
const exists = ref(false)

let seq = 0
watch(
  [() => props.source, number],
  () => {
    const mine = ++seq
    const source = props.source
    milestone.value = null
    missing.value = null
    editing.value = false
    exists.value = false
    for (const a of [save, change]) a.error.value = ''
    void attempt(async () => {
      try {
        const found = await source.get(number.value)
        if (mine === seq) milestone.value = toMilestone(found, source.href)
      } catch (e) {
        if (mine !== seq) return
        if (!(e instanceof ApiError) || e.status !== 404) throw e
        missing.value = e.code === 'milestone_not_found' ? 'milestone' : 'support'
      }
    })
  },
  { immediate: true },
)

// Writes the milestone shown; a result for one the page has left is dropped.
async function write(
  action: ReturnType<typeof useAction>,
  body: Parameters<MilestoneSource['update']>[1],
) {
  const mine = seq
  const source = props.source
  await action.attempt(async () => {
    try {
      const saved = await source.update(number.value, body)
      if (mine !== seq) return
      milestone.value = toMilestone(saved, source.href)
      change.error.value = ''
    } catch (e) {
      if (mine !== seq) return
      // `milestone_exists` belongs under the title field.
      exists.value = e instanceof ApiError && e.code === 'milestone_exists'
      throw e
    }
  })
}
function update(m: NewMilestone) {
  exists.value = false
  return write(save, milestoneBody(m))
}
const setState = (state: IssueState) => write(change, { state })

watch(editing, () => {
  changed.value = false
  exists.value = false
  save.error.value = ''
})

const unsent = () => editing.value && changed.value && !save.busy.value
useUnloadGuard(() => !!me.value && unsent())

/** Asks before a changed form is dropped; filtering the issues below keeps it. */
function mayLeave(to: RouteLocationNormalized) {
  const same =
    to.name === route.name &&
    ['owner', 'name', 'number'].every((k) => to.params[k] === route.params[k])
  const sentAway = !me.value || (!!twoFactorDue.value && to.path === SECURITY_PATH)
  return same || sentAway || !unsent() || window.confirm(t('issueViews.discard'))
}
onBeforeRouteLeave(mayLeave)
onBeforeRouteUpdate(mayLeave)
</script>

<template>
  <PynViewSummary v-if="missing === 'support'">{{
    t('milestoneViews.unsupported')
  }}</PynViewSummary>
  <NotFoundView v-else-if="missing" />
  <PynViewError v-else-if="error">{{ error }}</PynViewError>
  <PynLoading v-else-if="!milestone" variant="block" />
  <template v-else>
    <PynViewAction :href="listHref">{{ t('milestoneViews.all') }}</PynViewAction>
    <PynMilestoneHeader
      v-model:editing="editing"
      :milestone="milestone"
      :can-edit="canEdit"
      :busy="save.busy.value || change.busy.value"
      :save-error="exists ? undefined : save.error.value || undefined"
      :title-error="exists ? save.error.value || undefined : undefined"
      :state-error="change.error.value || undefined"
      @dirty="changed = $event"
      @update="update"
      @close="setState('closed')"
      @reopen="setState('open')"
    />
    <slot :number="milestone.number" />
  </template>
</template>
