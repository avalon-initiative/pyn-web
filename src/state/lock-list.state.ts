import { computed } from 'vue'
import type { Ref } from 'vue'
import type { LockView, RepoRef } from '@avalon-initiative/pyn-common-ui'
import { listLocks, listMyLocks } from '../api/repos'
import { reloadOn, usePagedList } from './paged.state'

const FILTERS: LockView[] = ['mine', 'expiring', 'stale']

/** A repository's locks: the server filters for the Mine, Expiring and Stale views, so a view loads its own pages. */
export function useRepoLocks(target: Ref<RepoRef>, view: Ref<LockView>, limit?: number) {
  const filter = computed(() => FILTERS.find((v) => v === view.value))
  const list = usePagedList((after) =>
    listLocks(target.value, { after, limit, filter: filter.value }).then((p) => ({
      items: p.locks,
      next: p.next_after,
    })),
  )
  reloadOn(list, [target, filter])
  return list
}

/** The locks the viewer holds across repositories; the server has no view filter here. */
export function useMyLocks(limit?: number) {
  return usePagedList((after) =>
    listMyLocks({ after, limit }).then((p) => ({ items: p.locks, next: p.next_after })),
  )
}
