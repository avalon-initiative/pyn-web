<script setup lang="ts">
import { PynAgents } from '@avalon-initiative/pyn-common-ui'
import type {
  AgentCreated,
  AgentFormErrors,
  AgentForm,
  AgentInfo,
  AgentRepo,
  MyLock,
} from '@avalon-initiative/pyn-common-ui'
import { onMounted, ref } from 'vue'
import { agentLocks, createAgent, listAgents } from '../api/agents'
import { allRepos, releaseLock, takeOver } from '../api/repos'
import { revokeToken } from '../api/tokens'
import { useAction } from '../state/action.state'
import { agentInfo, agentProblem, agentRepos, agentRequest } from '../state/agents.state'
import { useAgentTokens } from '../state/capabilities.state'
import { releaseEach } from '../state/my-locks.state'

const { supported } = useAgentTokens()
const agents = ref<AgentInfo[]>([])
const repos = ref<AgentRepo[]>([])
const created = ref<AgentCreated>()
const adding = ref(false)
const errors = ref<AgentFormErrors>({})
const { busy, error, attempt } = useAction()

async function reload() {
  const [tokens, locks] = await Promise.all([listAgents(), agentLocks()])
  agents.value = tokens.map((t) => agentInfo(t, locks))
}

const load = () =>
  attempt(async () => {
    repos.value = agentRepos(await allRepos())
    await reload()
  })

async function create(form: AgentForm) {
  errors.value = {}
  let made: Awaited<ReturnType<typeof createAgent>> | undefined
  await attempt(async () => {
    try {
      made = await createAgent(agentRequest(form))
    } catch (e) {
      const problem = agentProblem(e)
      if (!problem.errors) throw e
      errors.value = problem.errors
    }
  })
  if (!made) return
  // The secret shows once, whatever the reload does.
  created.value = {
    secret: made.token,
    server: globalThis.location.origin,
    repo: form.repositories.repos?.[0],
  }
  adding.value = false
  await attempt(reload)
}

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
    :repos="repos"
    :created="created"
    :busy="busy"
    takeable
    tokens-href="/_/settings/tokens"
    :errors="errors"
    :error="error"
    @create="create"
    @revoke="revoke"
    @release-all="releaseAll"
    @release-lock="releaseOne"
    @take-over="take"
    @dismiss="created = undefined"
  />
</template>
