<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
import { PynAudit, PynViewHeader, PynViewStack } from '@avalon-initiative/pyn-common-ui'
import { onMounted } from 'vue'
import { listServerAudit } from '../api/admin'
import { useAuditLog } from '../state/audit.state'

const { entries, next, busy, error, load, more } = useAuditLog(listServerAudit)

onMounted(load)
</script>

<template>
  <PynViewStack>
    <PynViewHeader title="Audit Log" />
    <PynAudit
      plain
      :entries="entries"
      :has-more="next !== null"
      :busy="busy"
      :error="error"
      @more="more"
    />
  </PynViewStack>
</template>
