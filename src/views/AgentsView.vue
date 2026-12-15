<script setup lang="ts">
import { PynAgents } from '@avalon-initiative/pyn-common-ui'
import type { AgentCreated, AgentInfo, MyLock } from '@avalon-initiative/pyn-common-ui'
import { onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { agentLocks, listAgents } from '../api/agents'
import { releaseLock, takeOver } from '../api/repos'
import { revokeToken } from '../api/tokens'
import { useAction } from '../state/action.state'
import { agentInfo } from '../state/agents.state'
import { useAgentTokens } from '../state/capabilities.state'
import { newAgent } from '../state/new-secret.state'
import { releaseEach } from '../state/my-locks.state'

const { supported } = useAgentTokens()
const router = useRouter()
const agents = ref<AgentInfo[]>([])
// The secret shows once, whatever the reload does.
const created = ref<AgentCreated | undefined>(newAgent.value)
const adding = ref(false)
const { busy, error, attempt } = useAction()

newAgent.value = undefined
watch(adding, (open) => {
  if (!open) return
  adding.value = false
  void router.push('/_/settings/agents/new')
})

async function reload() {
  const [tokens, locks] = await Promise.all([listAgents(), agentLocks()])
  agents.value = tokens.map((t) => agentInfo(t, locks))
}

const load = () => attempt(reload)

const revoke = (id: string) =>
  attempt(async () => {
    await revokeToken(id)
    await reload()
  })

const release = (locks: MyLock[]) =>
  attempt(async () => {
    const failed = await releaseEach(locks, (l) =>
      releaseLock({ owner: l.owner, name: l.name }, l.path),
    )
    await reload()
    if (failed.length)
      throw new Error(`Could not release ${failed.map((f) => f.lock.path).join(', ')}.`)
  })

const take = (_id: string, lock: MyLock) =>
  attempt(async () => {
    await takeOver(lock, lock.path)
    await reload()
  })

const releaseAll = (id: string) => release(agents.value.find((a) => a.id === id)?.locks ?? [])
const releaseOne = (_id: string, lock: MyLock) => release([lock])

onMounted(load)
</script>

<template>
  <PynAgents
    v-if="supported"
    v-model:adding="adding"
    :agents="agents"
    :repos="[]"
    :created="created"
    :busy="busy"
    takeable
    tokens-href="/_/settings/tokens"
    :error="error"
    @revoke="revoke"
    @release-all="releaseAll"
    @release-lock="releaseOne"
    @take-over="take"
    @dismiss="created = undefined"
  />
</template>
