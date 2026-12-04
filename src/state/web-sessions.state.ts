import type { EndSessionRequest, WebSession } from '@avalon-initiative/pyn-common-ui'
import { inject, ref, watch } from 'vue'
import { ApiError } from '../api/client'
import { useAction } from './action.state'
import { sessionKey } from './context.state'

interface SessionRequests {
  list: () => Promise<WebSession[]>
  end: (id: string) => Promise<void>
  endAll: () => Promise<void>
}

/** The account's web sessions; ending this browser's own leaves for the sign-in page. */
export function useWebSessions(requests: SessionRequests) {
  const context = inject(sessionKey, undefined)
  const sessions = ref<WebSession[]>([])
  const ending = ref<string | null>(null)
  const endingAll = ref(false)
  const loading = useAction()
  const acting = useAction()

  const load = () =>
    loading.attempt(async () => {
      sessions.value = await requests.list()
    })

  watch([ending, endingAll], () => (acting.error.value = ''))

  async function end({ id, current }: EndSessionRequest) {
    let signedOut = false
    const ok = await acting.attempt(async () => {
      try {
        await requests.end(id)
        signedOut = current
      } catch (e) {
        if (!(e instanceof ApiError && e.code === 'session_not_found')) throw e
      }
    })
    if (!ok) return
    if (signedOut) return context?.signedOut?.()
    ending.value = null
    await load()
  }

  async function endAll() {
    if (await acting.attempt(requests.endAll)) context?.signedOut?.()
  }

  return {
    sessions,
    ending,
    endingAll,
    loading: loading.busy,
    error: loading.error,
    busy: acting.busy,
    dialogError: acting.error,
    load,
    end,
    endAll,
  }
}
