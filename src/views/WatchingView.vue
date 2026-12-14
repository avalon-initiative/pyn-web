<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
import { PynViewHeader, PynWatchedRepos, repoSlug } from '@avalon-initiative/pyn-common-ui'
import type { RepoRef, WatchLevel } from '@avalon-initiative/pyn-common-ui'
import { computed, onMounted, ref } from 'vue'
import { deleteWatch, putWatch } from '../api/repos'
import { useAction } from '../state/action.state'
import { useWatching, watchedItems, withLevel } from '../state/watching.state'

const list = useWatching()
const loaded = list.loaded
const pending = ref<string | null>(null)
const { error, attempt } = useAction()
const rows = computed(() => watchedItems(list.items.value, pending.value))

async function change(repo: RepoRef, call: () => Promise<{ level: WatchLevel | null }>) {
  if (pending.value) return
  pending.value = repoSlug(repo)
  await attempt(async () => {
    list.items.value = withLevel(list.items.value, repo, (await call()).level)
  })
  pending.value = null
}

onMounted(list.load)
</script>

<template>
  <PynViewHeader title="Watching" />
  <PynWatchedRepos
    :repos="rows"
    :loading="!loaded && !list.error.value"
    :error="error || list.error.value || undefined"
    :has-more="!!list.next.value"
    :busy="list.busy.value"
    @more="list.more"
    @level="(repo, level) => change(repo, () => putWatch(repo, level))"
    @unwatch="(repo) => change(repo, () => deleteWatch(repo))"
  />
</template>
