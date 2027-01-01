<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { PynAccountSettings } from '@avalon-initiative/pyn-common-ui'
import { useRoute } from 'vue-router'
import { fetchSignInOptions } from '../api/auth'
import { useAgentTokens } from '../state/capabilities.state'
import { accountSections } from '../state/nav.state'

const route = useRoute()
const hasProvider = ref(false)
const { supported: hasAgents } = useAgentTokens()
onMounted(async () => {
  hasProvider.value = !!(await fetchSignInOptions().catch(() => null))?.external
})
const items = computed(() => accountSections(hasProvider.value, !!hasAgents.value))
const LIST_OF: Record<string, string> = { 'token-new': 'tokens', 'agent-new': 'agents' }
const current = computed(() => LIST_OF[String(route.name)] ?? String(route.name ?? ''))
</script>

<template>
  <PynAccountSettings :items="items" :current="current" hide-nav>
    <RouterView />
  </PynAccountSettings>
</template>
