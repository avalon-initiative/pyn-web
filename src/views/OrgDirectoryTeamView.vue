<script setup lang="ts">
import { PynContactCard, PynDirectoryTeam, PynTeamBoards } from '@avalon-initiative/pyn-common-ui'
import type { DirectoryTeam } from '@avalon-initiative/pyn-common-ui'
import NotFoundView from './NotFoundView.vue'
import { computed, inject, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { getDirectoryTeam } from '../api/directory'
import { useAction } from '../state/action.state'
import { orgKey } from '../state/context.state'
import { useContactCard } from '../state/directory.state'
import { useTeamBoards } from '../state/team-boards.state'

const { name } = inject(orgKey)!
const route = useRoute()
const slug = computed(() => String(route.params.team ?? ''))
const team = ref<DirectoryTeam | null>(null)
const card = useContactCard(() => name.value)
const { error, missing, attempt } = useAction()
const owned = useTeamBoards(
  () => name.value,
  () => slug.value,
)
let seq = 0

watch(
  slug,
  (asked) => {
    const mine = ++seq
    team.value = null
    if (!asked) return
    void attempt(async () => {
      try {
        const found = await getDirectoryTeam(name.value, asked)
        if (mine === seq) team.value = found
      } catch (e) {
        if (mine === seq) throw e
      }
    })
  },
  { immediate: true },
)
</script>

<template>
  <NotFoundView v-if="missing" />
  <template v-else>
    <PynDirectoryTeam
      :team="team"
      :loading="!team && !error"
      :error="error || undefined"
      @person="card.show"
    />
    <PynTeamBoards
      v-if="team && owned.shown.value"
      :boards="owned.boards.value"
      :loading="owned.loading.value"
      :error="owned.error.value || undefined"
    />
    <PynContactCard v-bind="card.props.value" @close="card.close" />
  </template>
</template>
