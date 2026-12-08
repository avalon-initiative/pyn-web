<script setup lang="ts">
import { PynRoles, PynLoading, PynViewError } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, onMounted, ref } from 'vue'
import { listRoles, setRole } from '../api/repos'
import { useAction } from '../state/action.state'
import { repoKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'
import type { RoleGrant } from '@avalon-initiative/pyn-common-ui'

const { target, permissions, frozen } = inject(repoKey)!
const grants = ref<RoleGrant[]>([])
const loaded = ref(false)
const { busy, error, attempt } = useAction()
const canEdit = computed(() => canWrite(permissions.value.includes('manage_roles'), frozen.value))

const load = async () => {
  grants.value = await listRoles(target.value)
}

// Grants save one at a time; a refusal stops the rest and the reload shows what took.
const save = (changed: RoleGrant[]) =>
  attempt(async () => {
    try {
      for (const g of changed) await setRole(target.value, g.role, g.permissions)
    } finally {
      await load()
    }
  })

onMounted(async () => {
  await attempt(load)
  loaded.value = true
})
</script>

<template>
  <PynRoles
    v-if="loaded"
    :key="JSON.stringify(grants)"
    :grants="grants"
    :can-edit="canEdit"
    :busy="busy"
    :error="error"
    @save="save"
  />
  <PynViewError v-else-if="error">{{ error }}</PynViewError>
  <PynLoading v-else />
</template>
