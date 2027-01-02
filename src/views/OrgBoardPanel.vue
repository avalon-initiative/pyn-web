<script setup lang="ts">
import { PynBoard, PynLoading, PynViewError } from '@avalon-initiative/pyn-common-ui'
import type { TeamInfo } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref, watch } from 'vue'
import { orgBoard } from '../api/boards'
import { listTeams } from '../api/teams'
import { toBoard, useBoard } from '../state/board.state'
import { orgKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'

// Mounted anew for each board.
const props = defineProps<{ org: string; number: number }>()

const { frozen } = inject(orgKey)!
const teams = ref<TeamInfo[]>([])
const managing = ref(false)
const state = useBoard(orgBoard(props.org, props.number))
const { board, columns, busy, errors } = state
const shown = computed(() => board.value && toBoard(board.value, props.org, teams.value))
const canManage = computed(() => canWrite(board.value?.can_manage ?? false, frozen.value))

watch(managing, state.clearErrors)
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
    :board="shown"
    :org="org"
    :columns="columns"
    :can-manage="canManage"
    :busy="busy"
    :add-error="errors.add.value || undefined"
    :move-error="errors.move.value || undefined"
    :remove-error="errors.remove.value || undefined"
    :status-add-error="errors.statusAdd.value || undefined"
    :status-rename-error="errors.statusRename.value || undefined"
    :status-reorder-error="errors.statusReorder.value || undefined"
    :status-delete-error="errors.statusDelete.value || undefined"
    @add="state.add"
    @move="state.move"
    @remove="state.remove"
    @load-more="state.more"
    @add-status="state.addStatus"
    @rename-status="state.renameStatus"
    @reorder-statuses="state.reorderStatuses"
    @delete-status="state.deleteStatus"
  />
</template>
