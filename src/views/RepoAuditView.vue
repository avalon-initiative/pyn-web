<script setup lang="ts">
import { type AuditFilter, PynAudit } from '@avalon-initiative/pyn-common-ui'
import { inject, onMounted, ref } from 'vue'
import { listAudit } from '../api/repos'
import { useAuditLog } from '../state/audit.state'
import { repoKey } from '../state/context.state'

const { target } = inject(repoKey)!
const filter = ref<AuditFilter>({ path: '', actor: '', action: '' })
const { entries, next, busy, error, load } = useAuditLog((before) =>
  listAudit(target.value, filter.value, before),
)

const apply = (f: AuditFilter) => {
  filter.value = f
  return load()
}

onMounted(() => load())
</script>

<template>
  <PynAudit
    :entries="entries"
    :filter="filter"
    :has-more="next !== null"
    :busy="busy"
    :error="error"
    @filter="apply"
    @more="load(true)"
  />
</template>
