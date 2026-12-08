import { computed } from 'vue'
import { exploreRepos } from '../api/repos'
import { ApiError } from '../api/client'
import { usePagedList } from './paged.state'

/** Paging over the public repository list; `refused` is set when the server wants a sign-in for it. */
export function useExplore(pageSize = 30) {
  const { items, next, loaded, busy, error, failure, load, more } = usePagedList(
    (after) =>
      exploreRepos({ after, limit: pageSize }).then((p) => ({
        items: p.repos,
        next: p.next_after ?? null,
      })),
    false,
  )
  const refused = computed(() => failure.value instanceof ApiError && failure.value.status === 401)

  return { repos: items, next, loaded, busy, error, refused, load, more }
}
