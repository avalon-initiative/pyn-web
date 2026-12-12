import type { Ref } from 'vue'
import { listRepos } from '../api/repos'
import { listStarred } from '../api/profile'
import { usePagedList } from './paged.state'

/**
 * The repositories the viewer has a role in, or one owner's when `owner` is given;
 * `withPublic` adds that owner's public ones, which an older server ignores.
 */
export function useRepoList(owner: Ref<string | undefined>, limit?: number, withPublic = false) {
  return usePagedList((after) =>
    listRepos(owner.value, {
      after,
      limit,
      include: withPublic && owner.value ? 'public' : undefined,
    }).then((p) => ({ items: p.repos, next: p.next_after })),
  )
}

/** What a user starred, newest first. */
export function useStarred(user: Ref<string>, limit?: number) {
  return usePagedList((before) =>
    listStarred(user.value, { before, limit }).then((p) => ({
      items: p.repos.map((s) => s.repo),
      next: p.next_before,
    })),
  )
}
