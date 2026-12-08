<script setup lang="ts">
import { PynAudit, PynViewHeader, PynViewStack } from '@avalon-initiative/pyn-common-ui'
import { onMounted } from 'vue'
import { listServerAudit } from '../api/admin'
import { useAuditLog } from '../state/audit.state'

const { entries, next, busy, error, load } = useAuditLog(listServerAudit)

onMounted(() => load())
</script>

<template>
  <PynViewStack>
    <PynViewHeader title="Audit log" />
    <PynAudit
      plain
      :entries="entries"
      :has-more="next !== null"
      :busy="busy"
      :error="error"
      @more="load(true)"
    />
  </PynViewStack>
</template>
