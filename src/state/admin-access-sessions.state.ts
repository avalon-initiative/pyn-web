import { ref } from 'vue'
import type { AccessSessionInfo, AccessSessionStart } from '@avalon-initiative/pyn-common-ui'
import { endAccessSession, listAccessSessions, startAccessSession } from '../api/access-sessions'
import { refreshOwnAccessSessions } from './access-session.state'
import { announceAccessChange } from './acting.state'
import { useAction } from './action.state'

/** The administrator's session list and start/end actions; `started` runs once the browser switched. */
export function useAccessSessions(started: () => void) {
  const sessions = ref<AccessSessionInfo[]>([])
  const target = ref('')
  const list = useAction()
  const starting = useAction()

  const refresh = async () => {
    sessions.value = await listAccessSessions()
  }
  return {
    sessions,
    /** The account the start dialog is open for; empty when closed. */
    target,
    busy: list.busy,
    error: list.error,
    starting: starting.busy,
    startError: starting.error,
    load: () => list.attempt(refresh),
    choose: (user: string) => {
      starting.error.value = ''
      target.value = user
    },
    // Nothing is read after a start: the browser is the account now, so the page loads afresh.
    start: (r: AccessSessionStart) =>
      starting.attempt(async () => {
        await startAccessSession(target.value, r)
        announceAccessChange()
        started()
      }),
    end: (id: string) =>
      list.attempt(async () => {
        await endAccessSession(id)
        void refreshOwnAccessSessions()
        await refresh()
      }),
  }
}
