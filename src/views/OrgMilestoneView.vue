<script setup lang="ts">
import { isOrgOwner, orgPath } from '@avalon-initiative/pyn-common-ui'
import { computed, inject } from 'vue'
import { orgMilestones } from '../api/milestones'
import { orgKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'
import MilestoneDetailPanel from './MilestoneDetailPanel.vue'
import OrgMilestoneIssues from './OrgMilestoneIssues.vue'

const { name, org, frozen } = inject(orgKey)!
const source = computed(() => orgMilestones(name.value))
const canEdit = computed(() => canWrite(isOrgOwner(org.value), frozen.value))
</script>

<template>
  <MilestoneDetailPanel
    v-slot="{ number }"
    :source="source"
    :can-edit="canEdit"
    :list-href="orgPath(name, 'milestones')"
  >
    <OrgMilestoneIssues :key="`${name}/${number}`" :org="name" :number="number" />
  </MilestoneDetailPanel>
</template>
