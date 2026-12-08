import { computed } from 'vue'
import type { Ref } from 'vue'
import type { BranchView, RepoRef } from '@avalon-initiative/pyn-common-ui'
import { listBranches } from '../api/repos'
import { reloadOn, usePagedList } from './paged.state'

const FILTERS: BranchView[] = ['yours', 'active', 'stale']

/** The branches page's list: the server filters for the Yours, Active and Stale views, so a view loads its own pages. */
export function useBranchList(target: Ref<RepoRef>, view: Ref<BranchView>, limit?: number) {
  const filter = computed(() => FILTERS.find((v) => v === view.value))
  const list = usePagedList((after) => {
    const t = target.value
    return listBranches(t, { after, limit, filter: filter.value }).then((p) => ({
      items: p.branches,
      next: p.next_after,
    }))
  })
  reloadOn(list, [target, filter])
  return list
}
