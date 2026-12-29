<script setup lang="ts">
import {
  PynLoading,
  PynViewAction,
  PynViewError,
  PynViewHeader,
  PynViewSummary,
  repoPath,
} from '@avalon-initiative/pyn-common-ui'
import type { Milestone } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ApiError } from '../api/client'
import { getMilestone } from '../api/milestones'
import { useAction } from '../state/action.state'
import { repoKey } from '../state/context.state'
import { useT } from '../state/i18n.state'
import { milestoneSummary, toMilestone } from '../state/milestone.state'
import NotFoundView from './NotFoundView.vue'
import RepoIssuesView from './RepoIssuesView.vue'

const { t } = useT()
const { target } = inject(repoKey)!
const route = useRoute()
const number = computed(() => Number(route.params.number))
const milestone = ref<Milestone | null>(null)
// `milestone_not_found` is a missing milestone; any other 404 is a server without them.
const missing = ref<'milestone' | 'support' | null>(null)
const { error, attempt } = useAction()

let seq = 0
watch(
  [target, number],
  () => {
    const mine = ++seq
    const repo = target.value
    milestone.value = null
    missing.value = null
    void attempt(async () => {
      try {
        const found = await getMilestone(repo, number.value)
        if (mine === seq) milestone.value = toMilestone(found, repo)
      } catch (e) {
        if (mine !== seq) return
        if (!(e instanceof ApiError) || e.status !== 404) throw e
        missing.value = e.code === 'milestone_not_found' ? 'milestone' : 'support'
      }
    })
  },
  { immediate: true },
)
</script>

<template>
  <PynViewSummary v-if="missing === 'support'">{{
    t('milestoneViews.unsupported')
  }}</PynViewSummary>
  <NotFoundView v-else-if="missing" />
  <PynViewError v-else-if="error">{{ error }}</PynViewError>
  <PynLoading v-else-if="!milestone" variant="block" />
  <template v-else>
    <PynViewHeader :title="milestone.title">
      <PynViewAction :href="repoPath(target, 'milestones')">{{
        t('milestoneViews.all')
      }}</PynViewAction>
    </PynViewHeader>
    <PynViewSummary data-milestone-summary>{{ milestoneSummary(milestone, t) }}</PynViewSummary>
    <PynViewSummary v-if="milestone.description">{{ milestone.description }}</PynViewSummary>
    <RepoIssuesView :key="milestone.number" :fixed-milestone="milestone.number" />
  </template>
</template>
