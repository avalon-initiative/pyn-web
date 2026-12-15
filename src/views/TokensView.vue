<script setup lang="ts">
import { PynTokens } from '@avalon-initiative/pyn-common-ui'
import { onMounted, ref } from 'vue'
import { listTokens, revokeToken } from '../api/tokens'
import { useAction } from '../state/action.state'
import { useAgentTokens } from '../state/capabilities.state'
import { newTokenSecret } from '../state/new-secret.state'
import type { TokenInfo } from '@avalon-initiative/pyn-common-ui'

const tokens = ref<TokenInfo[]>([])
const secret = ref(newTokenSecret.value)
const { busy, error, attempt } = useAction()
const { supported } = useAgentTokens()

newTokenSecret.value = ''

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
    :tokens="tokens"
    new-href="/_/settings/tokens/new"
    :secret="secret"
    :busy="busy"
    :agents-href="supported ? '/_/settings/agents' : undefined"
    :error="error"
    @revoke="revoke"
    @dismiss="secret = ''"
  />
</template>
