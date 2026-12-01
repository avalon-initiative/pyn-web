import { computed, watch } from 'vue'
import type { Ref } from 'vue'
import type { LockView } from '@avalon-initiative/pyn-common-ui'
import { listLocks, listMyLocks } from '../api/repos'
import { usePagedList } from './paged.state'

const FILTERS: LockView[] = ['mine', 'expiring', 'stale']

/** A repository's locks: the server filters for the Mine, Expiring and Stale views, so a view loads its own pages. */
export function useRepoLocks(
  target: Ref<{ owner: string; name: string }>,
  view: Ref<LockView>,
  limit?: number,
) {
  const filter = computed(() => FILTERS.find((v) => v === view.value))
  const list = usePagedList((after) =>
    listLocks(target.value, { after, limit, filter: filter.value }).then((p) => ({
      items: p.locks,
      next: p.next_after,
    })),
  )
  watch(
    [target, filter],
    () => {
      list.reset()
      void list.load()
    },
    { immediate: true },
  )
  return list
}

/** The locks the viewer holds across repositories; the server has no view filter here. */
export function useMyLocks(limit?: number) {
  return usePagedList((after) =>
    listMyLocks({ after, limit }).then((p) => ({ items: p.locks, next: p.next_after })),
  )
}
