<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
import { computed, inject, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  PynCommitHeader,
  PynDiffView,
  PynLoading,
  PynPageNotFound,
  PynViewError,
  PynViewNotice,
  repoPath,
  treePath,
  type DiffLayout,
} from '@avalon-initiative/pyn-common-ui'
import { ApiError } from '../api/client'
import { fileLines } from '../api/pulls'
import { commitDiff, getCommit } from '../api/repos'
import { useAction } from '../state/action.state'
import { commitPath, describeCommitError } from '../state/commit.state'
import { repoKey } from '../state/context.state'
import { diffExpander, readLayout, toDiffFile, writeLayout } from '../state/pull-diff.state'
import type { CommitDiff, ServerCommit } from '../types/repo.types'

const { target } = inject(repoKey)!
const route = useRoute()
const hash = computed(() => String(route.params.hash ?? ''))

const commit = ref<ServerCommit | null>(null)
const diff = ref<CommitDiff | null>(null)
const notFound = ref(false)
const layout = ref<DiffLayout>(readLayout())
const filter = ref('')
const page = useAction(true, describeCommitError)
const filesAction = useAction()
const expand = useAction()
const files = computed(() => diff.value?.files.map(toDiffFile))
let seq = 0

watch(layout, writeLayout)

async function load() {
  const mine = ++seq
  const t = target.value
  const id = hash.value
  commit.value = null
  diff.value = null
  notFound.value = false
  await page.attempt(async () => {
    try {
      const c = await getCommit(t, id)
      if (mine === seq) commit.value = c
    } catch (e) {
      if (!(e instanceof ApiError && e.code === 'commit_not_found')) throw e
      if (mine === seq) notFound.value = true
    }
  })
  if (mine !== seq || !commit.value) return
  await filesAction.attempt(async () => {
    const d = await commitDiff(t, commit.value!.id)
    if (mine === seq) diff.value = d
  })
}

const onExpand = diffExpander(
  diff,
  (d, path, start, end) => fileLines(target.value, path, d.commit, start, end),
  expand.attempt,
)

const parentHref = (id: string) => commitPath(target.value, id)
const browseHref = computed(() => commit.value && treePath(target.value, '', commit.value.id))

watch([target, hash], load, { immediate: true })
</script>

<template>
  <PynPageNotFound v-if="notFound" back-label="History" :back-href="repoPath(target, 'history')" />
  <PynViewError v-else-if="!commit && page.error.value">{{ page.error.value }}</PynViewError>
  <PynLoading v-else-if="!commit" variant="block" />
  <template v-else>
    <PynCommitHeader
      :commit="commit"
      :parent-href="parentHref"
      :browse-href="browseHref || undefined"
    />
    <PynViewError v-if="expand.error.value">{{ expand.error.value }}</PynViewError>
    <PynViewNotice v-if="diff?.truncated" tone="warning">
      More files changed than this page lists.
    </PynViewNotice>
    <PynDiffView
      v-model:layout="layout"
      v-model:filter="filter"
      :files="files ?? []"
      :loading="!diff && !filesAction.error.value"
      :error="filesAction.error.value || undefined"
      @expand="onExpand"
    />
  </template>
</template>
