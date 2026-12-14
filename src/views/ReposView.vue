<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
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
import { acting } from '../state/acting.state'
import { sessionKey } from '../state/context.state'
import { useRepoList } from '../state/repo-list.state'
import { inRepoView, repoRows, repoView, repoViewNav } from '../state/repo.state'

const user = inject(sessionKey)!.user
const route = useRoute()
const view = computed(() => repoView(route.query.view))
const nav = repoViewNav()
const list = useRepoList(ref(undefined))
const repos = list.items
const rows = computed(() => repoRows(inRepoView(repos.value, view.value, user.value)))
const loaded = list.loaded
const error = list.error

onMounted(list.load)
</script>

<template>
  <PynViewHeader title="Repositories">
    <PynViewAction href="/_/locks">Your active locks</PynViewAction>
    <PynViewAction v-if="!acting" href="/_/new" primary>New repository</PynViewAction>
  </PynViewHeader>
  <PynPageColumns start side-label="Repository views">
    <template #side>
      <PynSubNav :groups="nav" :current="view" label="Repository views" />
    </template>
    <PynViewError v-if="error && !loaded">{{ error }}</PynViewError>
    <PynLoading v-else-if="!loaded" />
    <template v-else>
      <PynViewError v-if="error">{{ error }}</PynViewError>
      <PynRepoList
        v-if="repos.length"
        :repos="rows"
        empty="No repositories match this view."
        :has-more="!!list.next.value"
        :busy="list.busy.value"
        @more="list.more"
      />
      <PynEmptyState
        v-else
        title="You are not in any repository yet"
        description="Repositories you create or are invited to show up here."
        :primary-label="acting ? undefined : 'Create a repository'"
        :primary-href="acting ? undefined : '/_/new'"
      />
    </template>
  </PynPageColumns>
</template>
