<script setup lang="ts">
import {
  PynLoading,
  PynMilestoneHeader,
  PynViewAction,
  PynViewError,
  PynViewSummary,
  repoPath,
} from '@avalon-initiative/pyn-common-ui'
import type { IssueState, Milestone, NewMilestone } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute } from 'vue-router'
import type { RouteLocationNormalized } from 'vue-router'
import { ApiError } from '../api/client'
import { getMilestone, updateMilestone } from '../api/milestones'
import { useAction } from '../state/action.state'
import { repoKey, sessionKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'
import { useT } from '../state/i18n.state'
import { milestoneBody, toMilestone } from '../state/milestone.state'
import { SECURITY_PATH, twoFactorDue } from '../state/two-factor.state'
import { useUnloadGuard } from '../state/unload-guard.state'
import NotFoundView from './NotFoundView.vue'
import RepoIssuesView from './RepoIssuesView.vue'

const { t } = useT()
const { target, permissions, frozen } = inject(repoKey)!
const me = inject(sessionKey)!.user
const route = useRoute()
const number = computed(() => Number(route.params.number))
const milestone = ref<Milestone | null>(null)
// `milestone_not_found` is a missing milestone; any other 404 is a server without them.
const missing = ref<'milestone' | 'support' | null>(null)
const { error, attempt } = useAction()
const canEdit = computed(() => canWrite(permissions.value.includes('checkin'), frozen.value))
const editing = ref(false)
const changed = ref(false)
const save = useAction()
const change = useAction()
const exists = ref(false)

let seq = 0
watch(
  [target, number],
  () => {
    const mine = ++seq
    const repo = target.value
    milestone.value = null
    missing.value = null
    editing.value = false
    exists.value = false
    for (const a of [save, change]) a.error.value = ''
    void attempt(async () => {
      try {
        const found = await getMilestone(repo, number.value)
        if (mine === seq) milestone.value = toMilestone(found, repo)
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
  body: Parameters<typeof updateMilestone>[2],
) {
  const mine = seq
  const repo = target.value
  await action.attempt(async () => {
    try {
      const saved = await updateMilestone(repo, number.value, body)
      if (mine !== seq) return
      milestone.value = toMilestone(saved, repo)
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
    to.name === 'milestone' &&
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
    <PynViewAction :href="repoPath(target, 'milestones')">{{
      t('milestoneViews.all')
    }}</PynViewAction>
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
    <RepoIssuesView :key="milestone.number" :fixed-milestone="milestone.number" />
  </template>
</template>
