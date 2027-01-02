<script setup lang="ts">
import {
  PynBoard,
  PynLoading,
  PynViewError,
  isOrgOwner,
  orgPath,
} from '@avalon-initiative/pyn-common-ui'
import type { SprintFilter, TeamInfo } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getBoardSettings, orgBoard, setBoardSettings } from '../api/boards'
import { listTeams } from '../api/teams'
import { toBoard, useBoard, useBoardSettings } from '../state/board.state'
import { orgKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'
import { sprintFilterOf } from '../state/sprint.state'

// Mounted anew for each board.
const props = defineProps<{ org: string; number: number }>()

const { org: owning, frozen } = inject(orgKey)!
const router = useRouter()
const route = useRoute()
const teams = ref<TeamInfo[]>([])
const managing = ref(false)
const editing = ref(false)
const configuring = ref(false)
const state = useBoard(orgBoard(props.org, props.number), () => sprintFilterOf(route.query.sprint))
const { board, columns, busy, errors } = state
const shown = computed(() => board.value && toBoard(board.value, props.org, teams.value))
const canManage = computed(() => canWrite(board.value?.can_manage ?? false, frozen.value))

const automations = useBoardSettings({
  get: () => getBoardSettings(props.org),
  set: (body) => setBoardSettings(props.org, body),
})
const canManageSettings = computed(() => canWrite(isOrgOwner(owning.value), frozen.value))

const showSprint = (next: SprintFilter) =>
  router.replace({
    query: { ...route.query, sprint: next === 'all' ? undefined : String(next) },
  })

const destroy = async () => {
  if (await state.delete()) await router.push(orgPath(props.org, 'boards'))
}

watch([managing, editing], state.clearErrors)
watch(configuring, (open) => open && void automations.load())
void state.load()
// Only the team's name: without it the slug shows.
void listTeams(props.org)
  .then((found) => (teams.value = found))
  .catch(() => {})
</script>

<template>
  <PynViewError v-if="state.error.value">{{ state.error.value }}</PynViewError>
  <PynLoading v-else-if="!shown" />
  <PynBoard
    v-else
    v-model:managing="managing"
    v-model:editing="editing"
    v-model:configuring="configuring"
    :board="shown"
    :org="org"
    :columns="columns"
    :can-manage="canManage"
    :busy="busy || automations.busy.value"
    :add-error="errors.add.value || undefined"
    :move-error="errors.move.value || undefined"
    :remove-error="errors.remove.value || undefined"
    :status-add-error="errors.statusAdd.value || undefined"
    :status-rename-error="errors.statusRename.value || undefined"
    :status-reorder-error="errors.statusReorder.value || undefined"
    :status-delete-error="errors.statusDelete.value || undefined"
    :status-close-error="errors.statusClose.value || undefined"
    :edit-error="errors.edit.value || undefined"
    :title-error="errors.title.value || undefined"
    :description-error="errors.description.value || undefined"
    :delete-error="errors.delete.value || undefined"
    :sprint="state.sprint.value"
    :sprints="state.sprints.value"
    :sprints-error="state.sprintsError.value || undefined"
    :sprint-busy="state.sprintBusy.value"
    :sprint-create-error="errors.sprintCreate.value || undefined"
    :sprint-edit-error="errors.sprintEdit.value || undefined"
    :sprint-start-error="errors.sprintStart.value || undefined"
    :sprint-complete-error="errors.sprintComplete.value || undefined"
    :sprint-delete-error="errors.sprintDelete.value || undefined"
    :add-to-sprint-error="errors.addToSprint.value || undefined"
    :remove-from-sprint-error="errors.removeFromSprint.value || undefined"
    :can-manage-settings="canManageSettings"
    :settings="automations.settings.value"
    :settings-error="automations.error.value || undefined"
    @add="state.add"
    @move="state.move"
    @remove="state.remove"
    @load-more="state.more"
    @update:sprint="showSprint"
    @add-to-sprint="state.addToSprint"
    @remove-from-sprint="state.removeFromSprint"
    @create-sprint="state.createSprint"
    @edit-sprint="state.editSprint"
    @start-sprint="state.startSprint"
    @complete-sprint="state.completeSprint"
    @delete-sprint="state.deleteSprint"
    @add-status="state.addStatus"
    @rename-status="state.renameStatus"
    @reorder-statuses="state.reorderStatuses"
    @delete-status="state.deleteStatus"
    @set-status-closes="state.setStatusCloses"
    @edit-board="state.edit"
    @delete-board="destroy"
    @update-settings="automations.update"
  />
</template>
