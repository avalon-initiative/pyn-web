import { computed, ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { DiffLayout, RepoRef } from '@avalon-initiative/pyn-common-ui'
import type * as pullsApi from '../api/pulls'
import type { ServerRepoDiff } from '../types/pull.types'
import { useAction } from './action.state'
import { diffExpander, readLayout, toDiffFile, writeLayout } from './pull-diff.state'
import { diffCounts } from './pull.state'

/** The diff of base...head for a pull request that does not exist yet; an answer for an older pair or repository is dropped. */
export function useCompareDiff(opts: {
  api: Pick<typeof pullsApi, 'compareDiff' | 'fileLines'>
  target: Ref<RepoRef>
  base: Ref<string>
  head: Ref<string>
  baseName: Ref<string>
}) {
  const { api, target, base, head, baseName } = opts
  const diff = ref<ServerRepoDiff | null>(null)
  const layout = ref<DiffLayout>(readLayout())
  const filter = ref('')
  const load = useAction()
  const expand = useAction()
  const files = computed(() => diff.value?.files.map(toDiffFile))
  const counts = computed(() => (diff.value ? diffCounts(diff.value) : null))
  const comparing = computed(
    () => !!head.value && head.value !== baseName.value && !diff.value && !load.error.value,
  )
  let seq = 0
  let loaded: RepoRef = target.value

  watch(layout, writeLayout)

  watch(
    [target, base, head],
    async () => {
      const mine = ++seq
      const t = target.value
      diff.value = null
      filter.value = ''
      load.error.value = ''
      expand.error.value = ''
      if (!head.value || head.value === baseName.value) return
      await load.attempt(async () => {
        try {
          const d = await api.compareDiff(t, {
            base: base.value || undefined,
            head: head.value,
            merge_base: true,
          })
          if (mine !== seq) return
          loaded = t
          diff.value = d
        } catch (e) {
          if (mine === seq) throw e
        }
      })
    },
    { immediate: true },
  )

  const onExpand = diffExpander(
    diff,
    (d, path, start, end) => api.fileLines(loaded, path, d.head_commit, start, end),
    expand.attempt,
  )

  return { diff, files, counts, comparing, layout, filter, load, expand, onExpand }
}
