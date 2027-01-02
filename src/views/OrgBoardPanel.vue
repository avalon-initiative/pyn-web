<script setup lang="ts">
import {
  PynBoard,
  PynLoading,
  PynViewError,
  isOrgOwner,
  orgPath,
} from '@avalon-initiative/pyn-common-ui'
import type { TeamInfo } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { getBoardSettings, orgBoard, setBoardSettings } from '../api/boards'
import { listTeams } from '../api/teams'
import { toBoard, useBoard, useBoardSettings } from '../state/board.state'
import { orgKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'

// Mounted anew for each board.
const props = defineProps<{ org: string; number: number }>()

const { org: owning, frozen } = inject(orgKey)!
const router = useRouter()
const teams = ref<TeamInfo[]>([])
const managing = ref(false)
const editing = ref(false)
const configuring = ref(false)
const state = useBoard(orgBoard(props.org, props.number))
const { board, columns, busy, errors } = state
const shown = computed(() => board.value && toBoard(board.value, props.org, teams.value))
const canManage = computed(() => canWrite(board.value?.can_manage ?? false, frozen.value))

const automations = useBoardSettings({
  get: () => getBoardSettings(props.org),
  set: (body) => setBoardSettings(props.org, body),
})
const canManageSettings = computed(() => canWrite(isOrgOwner(owning.value), frozen.value))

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
    :can-manage-settings="canManageSettings"
    :settings="automations.settings.value"
    :settings-error="automations.error.value || undefined"
    @add="state.add"
    @move="state.move"
    @remove="state.remove"
    @load-more="state.more"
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
