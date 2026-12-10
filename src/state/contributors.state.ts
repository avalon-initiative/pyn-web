import { ref, watch, type ComputedRef } from 'vue'
import { commitActivitySince, type RepoRef } from '@avalon-initiative/pyn-common-ui'
import type { CommitPage, ServerCommit } from '../types/repo.types'
import { useAction } from './action.state'

/** One page of recent default-branch commits for Contributors, read once per repository. */
export function useContributorCommits(
  target: ComputedRef<RepoRef>,
  page: (t: RepoRef, since: string) => Promise<CommitPage>,
) {
  const commits = ref<ServerCommit[] | null>(null)
  const truncated = ref(false)
  const { error, attempt } = useAction()
  let wanted = false
  let reads = 0
  // The default branch's `updated_at` as last seen; undefined until then.
  let seen: string | null | undefined

  function read() {
    const mine = ++reads
    wanted = true
    return attempt(async () => {
      try {
        const p = await page(target.value, commitActivitySince(new Date()))
        if (mine !== reads) return
        commits.value = p.commits
        truncated.value = !!p.next_before
      } catch (e) {
        if (mine !== reads) return
        wanted = false
        throw e
      }
    })
  }

  watch(target, () => {
    reads++
    wanted = false
    seen = undefined
    commits.value = null
    truncated.value = false
    error.value = ''
  })

  return {
    commits,
    truncated,
    error,
    load: () => void (wanted || read()),
    /** Reads again once the default branch has moved. */
    see(updatedAt: string | null) {
      const moved = seen !== undefined && seen !== updatedAt
      seen = updatedAt
      if (moved) void read()
    },
  }
}
