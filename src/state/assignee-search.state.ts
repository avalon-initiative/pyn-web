import { computed, ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { IssueTeam, RepoRef } from '@avalon-initiative/pyn-common-ui'
import { listAssignees } from '../api/issues'
import type { Schemas } from '../api/schema'
import { describeError } from './error.state'
import { toTeam } from './issue.state'

/** Who a repository's issues can be assigned to; only read for those who `may` assign. */
export function useAssigneeSearch(opts: {
  target: Readonly<Ref<RepoRef>>
  me: Ref<string>
  may: Readonly<Ref<boolean>>
}) {
  const { target, me, may } = opts
  const found = ref<Schemas['PublicIdentity'][]>([])
  const teamCandidates = ref<IssueTeam[]>([])
  const searched = ref('')
  const searchBusy = ref(false)
  const searchError = ref('')
  let seq = 0

  // The viewer is offered first until a search, even past the first page.
  const candidates = computed(() => {
    if (searched.value || !me.value) return found.value
    const own = found.value.find((a) => a.user === me.value) ?? { user: me.value }
    return [own, ...found.value.filter((a) => a.user !== me.value)]
  })

  // A newer search or repository drops this one's answer.
  async function searchAssignees(query: string) {
    const mine = ++seq
    const t = target.value
    searchBusy.value = true
    searchError.value = ''
    try {
      const page = await listAssignees(t, query)
      if (mine !== seq) return
      searched.value = query
      found.value = page.assignees
      teamCandidates.value = (page.teams ?? []).map((team) => toTeam(team, t.owner))
    } catch (e) {
      if (mine === seq) searchError.value = describeError(e)
    } finally {
      if (mine === seq) searchBusy.value = false
    }
  }

  watch(
    () => [target.value.owner, target.value.name, may.value] as const,
    ([, , allowed]) => {
      seq++
      found.value = []
      teamCandidates.value = []
      searched.value = ''
      searchBusy.value = false
      searchError.value = ''
      if (allowed) void searchAssignees('')
    },
    { immediate: true },
  )

  return { candidates, teamCandidates, searchBusy, searchError, searchAssignees }
}
