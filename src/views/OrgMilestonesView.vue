<script setup lang="ts">
import { isOrgOwner } from '@avalon-initiative/pyn-common-ui'
import { computed, inject } from 'vue'
import { orgMilestones } from '../api/milestones'
import { orgKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'
import MilestoneListPanel from './MilestoneListPanel.vue'

const { name, org, frozen } = inject(orgKey)!
const source = computed(() => orgMilestones(name.value))
const canEdit = computed(() => canWrite(isOrgOwner(org.value), frozen.value))
</script>

<template>
  <MilestoneListPanel :source="source" :can-edit="canEdit" />
</template>
