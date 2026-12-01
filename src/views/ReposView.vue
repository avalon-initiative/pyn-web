<script setup lang="ts">
import {
  PynEmptyState,
  PynPageColumns,
  PynRepoList,
  PynSubNav,
  PynViewAction,
  PynViewError,
  PynViewHeader,
  PynLoading,
} from '@avalon-initiative/pyn-common-ui'
import { computed, inject, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { listRepos } from '../api/repos'
import { everyPage } from '../api/paging'
import { useAction } from '../state/action.state'
import { sessionKey } from '../state/context.state'
import { inRepoView, repoRows, repoView, repoViewNav, sortRepos } from '../state/repo.state'
import type { RepoDetails } from '../types/repo.types'

const user = inject(sessionKey)!.user
const route = useRoute()
const view = computed(() => repoView(route.query.view))
const nav = repoViewNav()
const repos = ref<RepoDetails[]>([])
const rows = computed(() => repoRows(inRepoView(repos.value, view.value, user.value)))
const loaded = ref(false)
const { error, attempt } = useAction()

onMounted(async () => {
  await attempt(async () => {
    repos.value = sortRepos(
      await everyPage(
        (after) => listRepos(undefined, { after }),
        (p) => p.repos,
      ),
    )
  })
  loaded.value = true
})
</script>

<template>
  <PynViewHeader title="Repositories">
    <PynViewAction href="/_/locks">Your active locks</PynViewAction>
    <PynViewAction href="/_/new" primary>New repository</PynViewAction>
  </PynViewHeader>
  <PynPageColumns start side-label="Repository views">
    <template #side>
      <PynSubNav :groups="nav" :current="view" label="Repository views" />
    </template>
    <PynViewError v-if="error">{{ error }}</PynViewError>
    <PynLoading v-else-if="!loaded" />
    <template v-else>
      <PynRepoList v-if="repos.length" :repos="rows" empty="No repositories match this view." />
      <PynEmptyState
        v-else
        title="You are not in any repository yet"
        description="Repositories you create or are invited to show up here."
        primary-label="Create a repository"
        primary-href="/_/new"
      />
    </template>
  </PynPageColumns>
</template>
