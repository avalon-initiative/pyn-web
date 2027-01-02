import type { TeamBoard } from '@avalon-initiative/pyn-common-ui'
import { computed, ref, watch } from 'vue'
import { listBoards, orgBoard } from '../api/boards'
import { useAction } from './action.state'
import { toBoard } from './board.state'

// The list stands without it: an older server has no sprints.
async function runningSprint(org: string, number: number) {
  try {
    const { sprints } = await orgBoard(org, number).sprints()
    const running = sprints.find((s) => s.state === 'running')
    return running ? { number: running.number, title: running.title } : null
  } catch {
    return null
  }
}

/** The boards a team owns; `shown` is false on a server that has none, or for a non-member. */
export function useTeamBoards(org: () => string, team: () => string) {
  const boards = ref<TeamBoard[]>([])
  const loading = ref(true)
  const { error, missing, attempt } = useAction()
  let seq = 0

  watch(
    [org, team],
    async ([asked, slug]) => {
      const mine = ++seq
      boards.value = []
      loading.value = true
      await attempt(async () => {
        try {
          const owned = (await listBoards(asked)).boards.filter((b) => b.team === slug)
          const found = await Promise.all(
            owned.map(async (b) => ({
              ...toBoard(b, asked, []),
              runningSprint: await runningSprint(asked, b.number),
            })),
          )
          if (mine === seq) boards.value = found
        } catch (e) {
          if (mine === seq) throw e
        }
      })
      if (mine === seq) loading.value = false
    },
    { immediate: true },
  )

  const shown = computed(() => !missing.value)
  return { boards, loading, error, shown }
}
