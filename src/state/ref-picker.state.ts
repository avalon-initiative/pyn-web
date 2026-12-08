import { computed } from 'vue'
import { repoPath } from '@avalon-initiative/pyn-common-ui'
import type { RepoContext } from './context.state'

/** The branch and tag picker props the repository pages bind alike. */
export function useRefPicker(repo: RepoContext) {
  return computed(() => ({
    branches: repo.branches?.value,
    branchesLoading: repo.branchesLoading?.value,
    branchesError: repo.branchesError?.value || undefined,
    tags: repo.tags?.value,
    tagsLoading: repo.tagsLoading?.value,
    tagsError: repo.tagsError?.value || undefined,
    tagsHref: repo.tagsHref?.value,
    currentKind: repo.viewing?.kind.value,
    branchesHref: repo.branches?.value?.length
      ? repoPath(repo.target.value, 'branches')
      : undefined,
  }))
}
