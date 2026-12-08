<script setup lang="ts">
import { PynAudit, isOrgOwner, orgAuditLabel } from '@avalon-initiative/pyn-common-ui'
import NotFoundView from './NotFoundView.vue'
import { computed, inject, onMounted } from 'vue'
import { listOrgAudit } from '../api/orgs'
import { useAuditLog } from '../state/audit.state'
import { orgKey } from '../state/context.state'

const { name, org } = inject(orgKey)!
const { entries, next, busy, error, load } = useAuditLog((before) =>
  listOrgAudit(name.value, before),
)
const labelled = computed(() =>
  entries.value.map((e) => ({ ...e, action: orgAuditLabel(e.action) })),
)

onMounted(() => {
  if (isOrgOwner(org.value)) load()
})
</script>

<template>
  <PynAudit
    v-if="isOrgOwner(org)"
    plain
    :entries="labelled"
    :has-more="next !== null"
    :busy="busy"
    :error="error"
    @more="load(true)"
  />
  <NotFoundView v-else />
</template>
