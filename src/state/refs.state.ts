import type { RefHref } from '@avalon-initiative/pyn-common-ui'
import { repoPath } from '@avalon-initiative/pyn-common-ui'
import type { Router } from 'vue-router'

/** Addresses of `!N` and `#N`; a reference without a repository means the one of the current route. */
export const refHrefFor =
  (router: Router): RefHref =>
  ({ kind, number, owner, name }) => {
    const params = router.currentRoute.value.params
    const repo = owner && name ? { owner, name } : { owner: params.owner, name: params.name }
    if (typeof repo.owner !== 'string' || typeof repo.name !== 'string') return undefined
    if (!repo.owner || !repo.name) return undefined
    const page = kind === 'pull' ? 'pulls' : 'issues'
    return repoPath({ owner: repo.owner, name: repo.name }, `${page}/${number}`)
  }
