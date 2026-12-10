import { computed, ref } from 'vue'
import type { ComputedRef } from 'vue'
import type { DiffLayout, RepoRef } from '@avalon-initiative/pyn-common-ui'
import type * as pullsApi from '../api/pulls'
import type { ServerRepoDiff } from '../types/pull.types'
import {
  diffExpander,
  readLayout,
  readViewed,
  toDiffFile,
  viewedPaths,
  writeViewed,
} from './pull-diff.state'
import type { PullScope } from './pull-scope.state'

/** The changed files of a pull request: the diff, its layout and filter, and which files were viewed. */
export function usePullFiles(opts: {
  api: Pick<typeof pullsApi, 'fileLines' | 'pullDiff'>
  target: ComputedRef<RepoRef>
  scope: PullScope
  viewedKey: ComputedRef<string>
}) {
  const { api, target, scope, viewedKey } = opts
  const diff = ref<ServerRepoDiff | null>(null)
  const files = computed(() => diff.value?.files.map(toDiffFile))
  const viewed = ref<string[]>([])
  const layout = ref<DiffLayout>(readLayout())
  const filter = ref('')
  const filesAction = scope.action()
  const expand = scope.action()

  // The Overview and Files changed tabs share the request in flight.
  let loading: Promise<boolean> | null = null
  function loadFiles(t: RepoRef, n: number) {
    if (loading) return loading
    const made: Promise<boolean> = scope
      .forPull(filesAction, async (stale) => {
        const d = await api.pullDiff(t, n)
        if (stale()) return
        diff.value = d
        viewed.value = viewedPaths(readViewed(viewedKey.value), d.files)
      })
      .finally(() => {
        if (loading === made) loading = null
      })
    return (loading = made)
  }

  /** Forgets the diff, so the next load reads it again. */
  function drop() {
    loading = null
    diff.value = null
  }

  function setViewed(paths: string[]) {
    viewed.value = paths
    if (diff.value) writeViewed(viewedKey.value, paths, diff.value.files)
  }

  const onExpand = diffExpander(
    diff,
    (d, path, start, end) => api.fileLines(target.value, path, d.head_commit, start, end),
    (work) => scope.forPull(expand, work),
  )

  function reset() {
    drop()
    viewed.value = []
    filter.value = ''
  }

  return {
    diff,
    files,
    viewed,
    layout,
    filter,
    filesAction,
    expand,
    loadFiles,
    drop,
    setViewed,
    onExpand,
    reset,
  }
}
