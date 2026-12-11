import { ref } from 'vue'
import { orgPath } from '@avalon-initiative/pyn-common-ui'
import { acceptInvitation, declineInvitation } from '../api/orgs'
import { useAction } from './action.state'
import { refreshOrgs, refreshRepos } from './session-data.state'
import { refreshTopBar } from './top-bar.state'

/** Accept and decline for a list of invitations; `reload` rereads it, `go` opens the joined organization. */
export function useInvitationAnswers(
  reload: () => Promise<unknown>,
  go: (path: string) => unknown,
) {
  const { error, attempt } = useAction()
  const busyOrg = ref('')

  // A failed answer (limit reached, gone, frozen) leaves the list as the server now has it.
  async function answer(org: string, action: () => Promise<void>) {
    busyOrg.value = org
    if (!(await attempt(action))) await reload().catch(() => {})
    busyOrg.value = ''
  }

  const accept = (org: string) =>
    answer(org, async () => {
      await acceptInvitation(org)
      void Promise.all([refreshTopBar(), refreshOrgs(), refreshRepos()])
      await go(orgPath(org))
    })

  const decline = (org: string) =>
    answer(org, async () => {
      await declineInvitation(org)
      void refreshTopBar()
      await reload()
    })

  return { busyOrg, error, attempt, accept, decline }
}
