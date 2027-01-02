<script setup lang="ts">
import {
  PynBoard,
  PynBoardEditDialog,
  PynBoardRoadmap,
  PynBoardSettings,
  PynBoardStatuses,
  PynBoardTable,
  PynBoardViewMenu,
  PynBoardViewTabs,
  PynButton,
  PynConfirmDialog,
  PynDrawer,
  PynFilterBar,
  PynLoading,
  PynSprintBar,
  PynTeamChip,
  PynViewError,
  PynViewHeader,
  PynViewStack,
  PynViewSummary,
  isOrgOwner,
  orgPath,
} from '@avalon-initiative/pyn-common-ui'
import type { BoardIssueRef, SprintFilter, TeamInfo } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getBoardSettings, orgBoard, setBoardSettings } from '../api/boards'
import { listTeams } from '../api/teams'
import { useBoardFilter } from '../state/board-filter.state'
import { useBoardRows } from '../state/board-rows.state'
import { useBoardTabs } from '../state/board-tabs.state'
import { hiddenStatuses, serverGroup, serverSort } from '../state/board-view.state'
import { toBoard, useBoard, useBoardSettings } from '../state/board.state'
import { orgKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'
import { useT } from '../state/i18n.state'
import { isCompleted, recordedStatuses, sprintFilterOf, sprintQuery } from '../state/sprint.state'
import BoardIssuePanel from './BoardIssuePanel.vue'

// Mounted anew for each board.
const props = defineProps<{ org: string; number: number }>()

const { org: owning, frozen } = inject(orgKey)!
const router = useRouter()
const route = useRoute()
const teams = ref<TeamInfo[]>([])
const managing = ref(false)
const editing = ref(false)
const configuring = ref(false)
const { t } = useT()
const source = orgBoard(props.org, props.number)
const tabs = useBoardTabs(source)
const { q, applied, setQuery, view, table, menu, dirty } = tabs
const wanted = () => sprintFilterOf(route.query.sprint)
// The board layout has no grouping, so one does not sort it.
const sort = () =>
  serverSort(view.value.layout === 'board' ? { ...view.value, group: null } : view.value)
const query = () => ({ q: applied.value || undefined, sort: sort() })
const state = useBoard(source, { wanted, query, columnar: () => view.value.layout === 'board' })
const { board, columns, busy, errors } = state
const filter = useBoardFilter(source)
const list = useBoardRows({
  source,
  org: props.org,
  board: () => board.value,
  sprints: () => state.sprints.value,
  refreshSprints: state.refreshSprints,
  active: () => view.value.layout !== 'board',
  query: () => ({
    ...query(),
    sprint: sprintQuery(state.sprint.value),
    group: view.value.layout === 'table' ? serverGroup(view.value) : undefined,
  }),
  editable: () => !frozen.value,
  completed: () => isCompleted(state.sprints.value, state.sprint.value),
})
const shown = computed(() => {
  if (!board.value) return undefined
  const mapped = toBoard(board.value, props.org, teams.value)
  // The status dialog needs every status, as it is now.
  if (managing.value) return mapped
  const statuses = recordedStatuses(mapped.statuses, statusNames.value)
  return { ...mapped, statuses: statuses.filter((s) => !hidden.value.has(s.id)) }
})
// A completed sprint's names, including columns of removed statuses not read yet.
const statusNames = computed(() => {
  const names = new Map(state.recorded.value)
  if (!state.past.value) return names
  for (const { status } of columns.value)
    if (status && !names.has(status) && !board.value?.statuses.some((s) => s.id === status))
      names.set(status, t('boardPage.removedStatus'))
  return names
})
const hidden = computed(() =>
  hiddenStatuses(applied.value, recordedStatuses(board.value?.statuses ?? [], statusNames.value)),
)
const count = computed(() =>
  view.value.layout === 'board'
    ? columns.value.reduce((sum, c) => sum + c.count, 0)
    : list.total.value,
)
const menuFields = computed(() =>
  list.fields.value.map((f) => ({
    key: f.key,
    name: f.name,
    groupable: f.type === 'single',
    sortable: f.key !== 'label',
  })),
)

const openId = ref<string | null>(null)
// A card of the board layout, whose issue no row holds.
const openCard = ref<BoardIssueRef>()
const opened = computed(() => {
  if (view.value.layout === 'board') return openCard.value
  return openId.value ? list.issue(openId.value) : undefined
})
const panelKey = computed(() => opened.value && `${opened.value.name}#${opened.value.number}`)
const close = () => {
  openId.value = null
  openCard.value = undefined
}
const draft = ref('')
const add = async (text: string) => {
  if (await list.add(text)) draft.value = ''
}
// A sprint or status write can move issues the rows show.
const then = async (write: Promise<boolean>) => {
  if ((await write) && view.value.layout !== 'board') await list.load()
}
const canManage = computed(() => canWrite(board.value?.can_manage ?? false, frozen.value))
const deleting = ref<string>()
const askDelete = (id: string) => {
  tabs.clearError()
  deleting.value = id
}
const confirmDelete = async () => {
  await tabs.remove(deleting.value!)
  deleting.value = undefined
}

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
watch(() => view.value.layout, close)
watch(configuring, (open) => open && void automations.load())
// The views decide the layout and filter the first read takes.
void tabs.load().then(() => state.load())
// Only the team's name: without it the slug shows.
void listTeams(props.org)
  .then((found) => (teams.value = found))
  .catch(() => {})
</script>

<template>
  <PynViewError v-if="state.error.value">{{ state.error.value }}</PynViewError>
  <PynLoading v-else-if="!shown" />
  <PynViewStack v-else>
    <PynViewHeader :title="shown.title">
      <PynTeamChip v-if="shown.team" :name="shown.team.name" :href="shown.team.href" />
      <PynButton
        v-if="canManage"
        variant="secondary"
        :label="t('boardPage.actions.edit')"
        data-edit
        @click="editing = true"
      />
      <PynButton
        v-if="canManage"
        variant="secondary"
        :label="t('boardPage.actions.manage')"
        data-manage
        @click="managing = true"
      />
      <PynButton
        v-if="canManageSettings"
        variant="secondary"
        :label="t('boardPage.actions.settings')"
        data-settings
        @click="configuring = true"
      />
    </PynViewHeader>
    <PynViewSummary v-if="shown.description">{{ shown.description }}</PynViewSummary>
    <PynBoardViewTabs
      :active="tabs.active.value"
      :views="tabs.list.value"
      :dirty="dirty"
      :can-manage="canManage"
      @update:active="tabs.select"
      @create="tabs.create"
      @rename="tabs.rename"
      @reorder="tabs.reorder"
      @duplicate="tabs.duplicate"
      @delete="askDelete"
    />
    <PynBoardViewMenu
      v-model:view="menu"
      :fields="menuFields"
      :dirty="dirty"
      :can-manage="canManage"
      :saving="tabs.saving.value"
      @save="tabs.save"
      @discard="tabs.discard"
    />
    <PynViewError v-if="tabs.error.value">{{ tabs.error.value }}</PynViewError>
    <PynFilterBar
      :model-value="q"
      :keys="filter.keys.value"
      :values="filter.values.value"
      :count="count"
      @update:model-value="setQuery"
      @request-values="filter.request"
    />
    <PynBoard
      v-if="view.layout === 'board'"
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
      complete-into-new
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
      :reorderable="!sort() && !frozen"
      openable
      :hide-no-status="hidden.has('none')"
      hide-header
      @open="openCard = $event"
      @reorder="state.reorder"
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
    <template v-else>
      <PynSprintBar
        v-if="state.sprints.value"
        :view="state.sprint.value"
        :sprints="state.sprints.value"
        :can-manage="canManage"
        complete-into-new
        :error="state.sprintsError.value || undefined"
        :busy="state.sprintBusy.value"
        :create-error="errors.sprintCreate.value || undefined"
        :edit-error="errors.sprintEdit.value || undefined"
        :start-error="errors.sprintStart.value || undefined"
        :complete-error="errors.sprintComplete.value || undefined"
        :delete-error="errors.sprintDelete.value || undefined"
        @update:view="showSprint"
        @create="then(state.createSprint($event))"
        @edit="then(state.editSprint($event))"
        @start="then(state.startSprint($event))"
        @complete="then(state.completeSprint($event))"
        @delete="then(state.deleteSprint($event))"
      />
      <PynBoardTable
        v-if="view.layout === 'table'"
        v-model:view="table"
        v-model:open-id="openId"
        v-model:draft="draft"
        :fields="list.fields.value"
        :rows="list.rows.value"
        :loading="list.loading.value"
        :error="list.error.value || undefined"
        :has-more="list.hasMore.value"
        :loading-more="list.loadingMore.value"
        :group-counts="list.groupCounts.value"
        :can-add="!frozen"
        :adding="list.adding.value"
        :add-error="list.addError.value || undefined"
        :add-placeholder="t('boardPage.add.placeholder')"
        @edit="list.edit"
        @rename="list.rename"
        @add="add"
        @open-field="list.open"
        @search-options="list.search"
        @load-more="list.more"
      >
        <template #panel>
          <BoardIssuePanel v-if="opened" :key="openId!" v-bind="opened" />
        </template>
      </PynBoardTable>
      <template v-else>
        <PynBoardRoadmap
          :rows="list.rows.value"
          :sprints="state.sprints.value ?? []"
          :fields="list.fields.value"
          :view="table"
          :loading="list.loading.value"
          :error="list.error.value || undefined"
          :has-more="list.hasMore.value"
          :loading-more="list.loadingMore.value"
          @open="openId = $event"
          @load-more="list.more"
        />
      </template>
      <PynViewError v-if="list.moreError.value">{{ list.moreError.value }}</PynViewError>
      <PynBoardStatuses
        :open="!!canManage && managing"
        :statuses="shown.statuses"
        :busy="busy"
        :add-error="errors.statusAdd.value || undefined"
        :rename-error="errors.statusRename.value || undefined"
        :reorder-error="errors.statusReorder.value || undefined"
        :delete-error="errors.statusDelete.value || undefined"
        :close-error="errors.statusClose.value || undefined"
        @close="managing = false"
        @add="then(state.addStatus($event))"
        @rename="then(state.renameStatus($event))"
        @reorder="then(state.reorderStatuses($event))"
        @delete="then(state.deleteStatus($event))"
        @set-closes="then(state.setStatusCloses($event))"
      />
      <PynBoardEditDialog
        :open="!!canManage && editing"
        :board="shown"
        :busy="busy"
        :error="errors.edit.value || undefined"
        :title-error="errors.title.value || undefined"
        :description-error="errors.description.value || undefined"
        :delete-error="errors.delete.value || undefined"
        @close="editing = false"
        @save="state.edit"
        @delete="destroy"
      />
      <PynBoardSettings
        :open="!!canManageSettings && configuring"
        :settings="automations.settings.value"
        :busy="busy || automations.busy.value"
        :error="automations.error.value || undefined"
        @close="configuring = false"
        @change="automations.update"
      />
    </template>
    <PynConfirmDialog
      :open="!!canManage && !!deleting"
      :title="t('boardPage.views.deleteTitle')"
      :confirm-label="t('boardPage.views.deleteConfirm')"
      :busy="tabs.saving.value"
      danger
      @close="deleting = undefined"
      @confirm="confirmDelete"
    >
      <p>{{ t('boardPage.views.deleteBody', { name: tabs.nameOf(deleting) }) }}</p>
    </PynConfirmDialog>
    <PynDrawer
      :open="view.layout !== 'table' && !!opened"
      :title="
        opened ? t('boardPage.panel.title', { repo: opened.name, number: opened.number }) : ''
      "
      width="28.75rem"
      @close="close"
    >
      <BoardIssuePanel v-if="opened" :key="panelKey" v-bind="opened" />
    </PynDrawer>
  </PynViewStack>
</template>
