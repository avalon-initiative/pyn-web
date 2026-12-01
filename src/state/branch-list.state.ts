import { computed, watch } from 'vue'
import type { Ref } from 'vue'
import type { BranchView } from '@avalon-initiative/pyn-common-ui'
import { listBranches } from '../api/repos'
import { usePagedList } from './paged.state'

const FILTERS: BranchView[] = ['yours', 'active', 'stale']

/** The branches page's list: the server filters for the Yours, Active and Stale views, so a view loads its own pages. */
export function useBranchList(
  target: Ref<{ owner: string; name: string }>,
  view: Ref<BranchView>,
  limit?: number,
) {
  const filter = computed(() => FILTERS.find((v) => v === view.value))
  const list = usePagedList((after) => {
    const t = target.value
    return listBranches(t, { after, limit, filter: filter.value }).then((p) => ({
      items: p.branches,
      next: p.next_after,
    }))
  })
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
