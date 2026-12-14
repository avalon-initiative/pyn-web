<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
import {
  PynDiffStat,
  PynDiffView,
  PynLoading,
  PynPullRequestForm,
  PynViewAction,
  PynViewError,
  PynViewNotice,
  PynViewSummary,
  repoPath,
} from '@avalon-initiative/pyn-common-ui'
import type { NewPullRequest } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ApiError } from '../api/client'
import { compareDiff, createPull, fileLines } from '../api/pulls'
import { useAction } from '../state/action.state'
import { repoKey } from '../state/context.state'
import { useCompareDiff } from '../state/compare-diff.state'

const { target, branches, branchesLoading, branchesError, reloadPulls } = inject(repoKey)!
const route = useRoute()
const router = useRouter()
const queryOf = (v: unknown) => (typeof v === 'string' ? v : '')
const base = ref(queryOf(route.query.base))
const head = ref(queryOf(route.query.head))
const create = useAction()
const exists = ref(false)
const existing = ref<{ number: number; href: string } | null>(null)
const defaultBranch = computed(() => branches.value.find((b) => b.isDefault)?.name ?? '')
const baseName = computed(() => base.value || defaultBranch.value)
const pullsHref = computed(() => repoPath(target.value, 'pulls'))

const { diff, files, counts, comparing, layout, filter, load, expand, onExpand } = useCompareDiff({
  api: { compareDiff, fileLines },
  target,
  base,
  head,
  baseName,
  ready: computed(() => !branchesLoading?.value),
})

async function submit(p: NewPullRequest) {
  exists.value = false
  existing.value = null
  const t = target.value
  let refused: unknown = null
  await create.attempt(async () => {
    try {
      const made = await createPull(t, {
        title: p.title,
        body: p.body,
        draft: p.draft,
        base: p.base || undefined,
        head: p.head,
      })
      void reloadPulls?.()
      await router.push(repoPath(t, `pulls/${made.number}`))
    } catch (e) {
      refused = e
      throw e
    }
  })
  if (refused instanceof ApiError && refused.code === 'pull_request_exists') {
    exists.value = true
    const n = refused.pullRequest
    if (n != null) existing.value = { number: n, href: repoPath(t, `pulls/${n}`) }
  }
}
</script>

<template>
  <PynViewNotice v-if="exists" tone="warning" title="A pull request already exists">
    An open pull request already proposes these branches.
    <PynViewAction v-if="existing" :href="existing.href">
      View pull request #{{ existing.number }}
    </PynViewAction>
  </PynViewNotice>
  <PynPullRequestForm
    v-model:base="base"
    v-model:head="head"
    :branches="branches"
    :branches-loading="branchesLoading"
    :branches-error="branchesError || undefined"
    :busy="create.busy.value"
    :error="exists ? undefined : create.error.value || undefined"
    :cancel-href="pullsHref"
    @submit="submit"
  >
    <template #compare>
      <PynLoading v-if="comparing" variant="inline" label="Comparing branches" />
      <PynViewSummary v-else-if="counts">
        <template v-if="counts.files">
          {{ counts.files }} {{ counts.files === 1 ? 'file' : 'files' }} changed{{
            counts.truncated ? ' or more' : ''
          }}
          <PynDiffStat :additions="counts.additions" :deletions="counts.deletions" />
        </template>
        <template v-else>These branches have no changes between them.</template>
      </PynViewSummary>
    </template>
  </PynPullRequestForm>
  <template v-if="head && head !== baseName">
    <PynViewError v-if="expand.error.value">{{ expand.error.value }}</PynViewError>
    <PynViewNotice v-if="diff?.truncated" tone="warning">
      More files changed than this page lists.
    </PynViewNotice>
    <PynDiffView
      v-model:layout="layout"
      v-model:filter="filter"
      :files="files ?? []"
      :loading="comparing"
      :error="load.error.value || undefined"
      @expand="onExpand"
    />
  </template>
</template>
