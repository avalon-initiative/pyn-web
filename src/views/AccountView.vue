<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { PynAccountSettings, accountNavItems } from '@avalon-initiative/pyn-common-ui'
import { useRoute } from 'vue-router'
import { fetchSignInOptions } from '../api/auth'
import { useAgentTokens } from '../state/capabilities.state'

const route = useRoute()
const hasProvider = ref(false)
const { supported: hasAgents } = useAgentTokens()
onMounted(async () => {
  hasProvider.value = !!(await fetchSignInOptions().catch(() => null))?.external
})
const items = computed(() => [
  { id: 'profile-settings', label: 'Profile', href: '/_/settings/profile' },
  { id: 'emails', label: 'Email addresses', href: '/_/settings/emails' },
  { id: 'username', label: 'Username', href: '/_/settings/username' },
  ...accountNavItems(hasProvider.value).flatMap((item) =>
    item.id === 'tokens' && hasAgents.value
      ? [item, { id: 'agents', label: 'Agents', href: '/_/settings/agents' }]
      : [item],
  ),
  { id: 'security', label: 'Security', href: '/_/settings/security' },
  { id: 'delete-account', label: 'Delete account', href: '/_/settings/delete' },
])
const LIST_OF: Record<string, string> = { 'token-new': 'tokens', 'agent-new': 'agents' }
const current = computed(() => LIST_OF[String(route.name)] ?? String(route.name ?? ''))
</script>

<template>
  <PynAccountSettings :items="items" :current="current"><RouterView /></PynAccountSettings>
</template>
