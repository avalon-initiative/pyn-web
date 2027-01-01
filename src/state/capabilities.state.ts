import { computed, ref } from 'vue'
import { ApiError } from '../api/client'
import { fetchCapabilities } from '../api/agents'
import type { Schemas } from '../api/schema'

const capabilities = ref<Partial<Schemas['ServerCapabilities']>>()
let pending: Promise<void> | undefined

/** One flag of the server's capabilities; unknown until they are read, once per page load. */
function useCapability(flag: 'agent_tokens' | 'history_commit_unit') {
  if (!pending) {
    const run: Promise<void> = fetchCapabilities().then(
      (c) => {
        capabilities.value = c
      },
      (e) => {
        // Only a server without the route is known not to support it; any other failure is retried.
        if (e instanceof ApiError && e.status === 404) capabilities.value = {}
        else if (pending === run) pending = undefined
      },
    )
    pending = run
  }
  const supported = computed(() => capabilities.value && !!capabilities.value[flag])
  return { supported, ready: pending as Promise<void> }
}

/** Whether the server makes agent tokens. */
export const useAgentTokens = () => useCapability('agent_tokens')

/** Whether `/history` can page by commit. */
export const useHistoryCommitUnit = () => useCapability('history_commit_unit')

export function resetCapabilities() {
  capabilities.value = undefined
  pending = undefined
}
