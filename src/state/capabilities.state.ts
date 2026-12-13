import { ref } from 'vue'
import { fetchCapabilities } from '../api/agents'

const agentTokens = ref<boolean | undefined>()
let pending: Promise<void> | undefined

/** Whether the server makes agent tokens; unknown until its capabilities are read, once per page load. */
export function useAgentTokens() {
  pending ??= fetchCapabilities().then((c) => {
    agentTokens.value = !!c.agent_tokens
  })
  return { supported: agentTokens, ready: pending }
}

export function resetCapabilities() {
  agentTokens.value = undefined
  pending = undefined
}
