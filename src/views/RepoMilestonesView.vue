<script setup lang="ts">
import { PynViewAction, repoPath } from '@avalon-initiative/pyn-common-ui'
import { computed, inject } from 'vue'
import { repoMilestones } from '../api/milestones'
import { repoKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'
import { useT } from '../state/i18n.state'
import MilestoneListPanel from './MilestoneListPanel.vue'

const { t } = useT()
const { target, permissions, frozen } = inject(repoKey)!
const source = computed(() => repoMilestones(target.value))
const canEdit = computed(() => canWrite(permissions.value.includes('checkin'), frozen.value))
</script>

<template>
  <MilestoneListPanel :source="source" :can-edit="canEdit">
    <template #actions>
      <PynViewAction :href="repoPath(target, 'issues')">{{ t('issueViews.tab') }}</PynViewAction>
    </template>
  </MilestoneListPanel>
</template>
