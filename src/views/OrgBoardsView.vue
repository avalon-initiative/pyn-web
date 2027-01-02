<script setup lang="ts">
import { PynBoardList, isOrgOwner } from '@avalon-initiative/pyn-common-ui'
import type { NewBoard, TeamInfo } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { createBoard, listBoards } from '../api/boards'
import { listTeams } from '../api/teams'
import type { Schemas } from '../api/schema'
import { useAction } from '../state/action.state'
import { ledTeams, toBoard } from '../state/board.state'
import { orgKey, sessionKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'
import { useT } from '../state/i18n.state'
import { useUnloadGuard } from '../state/unload-guard.state'

const { name, org, frozen } = inject(orgKey)!
const { user } = inject(sessionKey)!
const { t } = useT()
const boards = ref<Schemas['Board'][]>([])
const teams = ref<TeamInfo[]>([])
const loaded = ref(false)
const creating = ref(false)
const changed = ref(false)
const list = useAction()
const create = useAction()

const owner = computed(() => isOrgOwner(org.value))
const creatable = computed(() => (owner.value ? teams.value : ledTeams(teams.value, user.value)))
const canCreate = computed(() => canWrite(owner.value || creatable.value.length > 0, frozen.value))
const rows = computed(() => boards.value.map((b) => toBoard(b, name.value, teams.value)))

watch(
  name,
  async (asked) => {
    loaded.value = false
    await list.attempt(async () => {
      // Without the teams, boards show their team's slug and only owners can create.
      const [got, found] = await Promise.all([listBoards(asked), listTeams(asked).catch(() => [])])
      if (asked !== name.value) return
      boards.value = got.boards
      teams.value = found
    })
    loaded.value = true
  },
  { immediate: true },
)

const submit = (b: NewBoard) =>
  create.attempt(async () => {
    const made = await createBoard(name.value, {
      title: b.title,
      description: b.description || null,
      team: b.team,
    })
    boards.value = [...boards.value, made]
  })

watch(creating, () => {
  changed.value = false
  create.error.value = ''
})

const unsent = () => creating.value && changed.value && !create.busy.value
useUnloadGuard(unsent)
onBeforeRouteLeave(() => !unsent() || window.confirm(t('boardViews.discard')))
</script>

<template>
  <PynBoardList
    v-model:creating="creating"
    :boards="rows"
    :can-create="canCreate"
    :teams="creatable"
    :allow-organization="owner"
    :loading="!loaded"
    :error="list.error.value || undefined"
    :busy="create.busy.value"
    :create-error="create.error.value || undefined"
    @create="submit"
    @dirty="changed = $event"
  />
</template>
