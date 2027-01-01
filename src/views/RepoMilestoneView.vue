<script setup lang="ts">
import { repoPath } from '@avalon-initiative/pyn-common-ui'
import { computed, inject } from 'vue'
import { repoMilestones } from '../api/milestones'
import { repoKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'
import MilestoneDetailPanel from './MilestoneDetailPanel.vue'
import RepoIssuesView from './RepoIssuesView.vue'

const { target, permissions, frozen } = inject(repoKey)!
const source = computed(() => repoMilestones(target.value))
const canEdit = computed(() => canWrite(permissions.value.includes('checkin'), frozen.value))
</script>

<template>
  <MilestoneDetailPanel
    v-slot="{ number }"
    :source="source"
    :can-edit="canEdit"
    :list-href="repoPath(target, 'milestones')"
  >
    <RepoIssuesView :key="number" :fixed-milestone="number" />
  </MilestoneDetailPanel>
</template>
