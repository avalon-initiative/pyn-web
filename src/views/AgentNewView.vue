<script setup lang="ts">
import {
  PynAgentForm,
  PynViewAction,
  PynViewHeader,
  PynViewStack,
} from '@avalon-initiative/pyn-common-ui'
import type { AgentForm, AgentFormErrors, AgentRepo } from '@avalon-initiative/pyn-common-ui'
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { createAgent } from '../api/agents'
import { listRepos } from '../api/repos'
import { useAction } from '../state/action.state'
import { agentProblem, agentRepos, agentRequest } from '../state/agents.state'
import { useT } from '../state/i18n.state'
import { useLeaveGuard } from '../state/leave-guard.state'
import { newAgent } from '../state/new-secret.state'
import { useRepoChoices } from '../state/repo-choices.state'

const AGENTS = '/_/settings/agents'
const { t } = useT()
const router = useRouter()
const errors = ref<AgentFormErrors>({})
const { busy, error, attempt } = useAction()
const { touch, settle } = useLeaveGuard(t('tokenPages.leave'))

const repos = useRepoChoices(
  (after) => listRepos(undefined, { after }),
  (r): AgentRepo => ({ ...agentRepos([r])[0]!, visibility: r.visibility }),
  attempt,
)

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
  newAgent.value = {
    secret: made.token,
    server: globalThis.location.origin,
    repo: form.repositories.repos?.[0],
  }
  settle()
  await router.push(AGENTS)
}

onMounted(repos.reset)
</script>

<template>
  <PynViewStack>
    <PynViewHeader :title="t('tokenPages.newAgent')">
      <PynViewAction :href="AGENTS">{{ t('tokenPages.backAgents') }}</PynViewAction>
    </PynViewHeader>
    <div @input="touch" @change="touch">
      <PynAgentForm
        :repos="repos.items.value"
        :has-more-repos="repos.hasMore.value"
        :loading-repos="repos.loading.value"
        :busy="busy"
        :errors="errors"
        :error="error"
        @submit="create"
        @cancel="router.push(AGENTS)"
        @search-repos="repos.search"
        @more-repos="repos.more"
      />
    </div>
  </PynViewStack>
</template>
