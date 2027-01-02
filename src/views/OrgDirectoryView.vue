<script setup lang="ts">
import { PynContactCard, PynDirectory, PynViewHeader } from '@avalon-initiative/pyn-common-ui'
import type { DirectoryTab } from '@avalon-initiative/pyn-common-ui'
import NotFoundView from './NotFoundView.vue'
import { computed, inject, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ApiError } from '../api/client'
import { orgKey } from '../state/context.state'
import { directoryTeamHref, useContactCard, useDirectory } from '../state/directory.state'
import { useT } from '../state/i18n.state'

const { name } = inject(orgKey)!
const { t } = useT()
const route = useRoute()
const router = useRouter()
const { people, teams } = useDirectory(() => name.value)
const card = useContactCard(() => name.value)

// The tab is in the address, so Back from a team returns to the list of teams.
const tab = computed<DirectoryTab>({
  get: () => (route.query.tab === 'teams' ? 'teams' : 'people'),
  set: (next) =>
    void router.replace({ query: { ...route.query, tab: next === 'teams' ? next : undefined } }),
})
const list = computed(() => (tab.value === 'teams' ? teams : people))
const listOf = (which: DirectoryTab) => (which === 'teams' ? teams : people)
const missing = computed(() => {
  const e = list.value.failure.value
  return e instanceof ApiError && e.status === 404
})

watch(
  tab,
  () => {
    const shown = list.value
    if (!shown.loaded.value && !shown.busy.value) void shown.load()
  },
  { immediate: true },
)
</script>

<template>
  <NotFoundView v-if="missing" />
  <template v-else>
    <PynViewHeader :title="t('directoryViews.title')" />
    <PynDirectory
      v-model:tab="tab"
      :people="people.items.value"
      :teams="teams.items.value"
      :team-href="(slug: string) => directoryTeamHref(name, slug)"
      :loading="list.busy.value && !list.loaded.value"
      :busy="list.busy.value"
      :has-more="!!list.next.value"
      :error="list.error.value || undefined"
      @search="(q: string, which: DirectoryTab) => listOf(which).search(q)"
      @more="(which: DirectoryTab) => listOf(which).more()"
      @person="card.show"
    />
    <PynContactCard v-bind="card.props.value" @close="card.close" />
  </template>
</template>
