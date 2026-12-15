<script setup lang="ts">
import { PynTokens } from '@avalon-initiative/pyn-common-ui'
import { onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { listTokens, revokeToken } from '../api/tokens'
import { useAction } from '../state/action.state'
import { useAgentTokens } from '../state/capabilities.state'
import { newTokenSecret } from '../state/new-secret.state'
import type { TokenInfo } from '@avalon-initiative/pyn-common-ui'

const router = useRouter()
const tokens = ref<TokenInfo[]>([])
const secret = ref(newTokenSecret.value)
const adding = ref(false)
const { busy, error, attempt } = useAction()
const { supported } = useAgentTokens()

newTokenSecret.value = ''
watch(adding, (open) => {
  if (!open) return
  adding.value = false
  void router.push('/_/settings/tokens/new')
})

const load = () =>
  attempt(async () => {
    tokens.value = await listTokens()
  })

const revoke = (id: string) =>
  attempt(async () => {
    await revokeToken(id)
    tokens.value = await listTokens()
  })

onMounted(load)
</script>

<template>
  <PynTokens
    v-model:adding="adding"
    :tokens="tokens"
    :owners="[]"
    :repos="[]"
    :secret="secret"
    :busy="busy"
    :agents-href="supported ? '/_/settings/agents' : undefined"
    :error="error"
    @revoke="revoke"
    @dismiss="secret = ''"
  />
</template>
