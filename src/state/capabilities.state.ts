import { ref } from 'vue'
import { ApiError } from '../api/client'
import { fetchCapabilities } from '../api/agents'

const agentTokens = ref<boolean | undefined>()
let pending: Promise<void> | undefined

/** Whether the server makes agent tokens; unknown until its capabilities are read, once per page load. */
export function useAgentTokens() {
  if (!pending) {
    const run: Promise<void> = fetchCapabilities().then(
      (c) => {
        agentTokens.value = !!c.agent_tokens
      },
      (e) => {
        // Only a server without the route is known not to support it; any other failure is retried.
        if (e instanceof ApiError && e.status === 404) agentTokens.value = false
        else if (pending === run) pending = undefined
      },
    )
    pending = run
  }
  return { supported: agentTokens, ready: pending as Promise<void> }
}

export function resetCapabilities() {
  agentTokens.value = undefined
  pending = undefined
}
