import { ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { BranchChange } from '@avalon-initiative/pyn-common-ui'
import type { BranchComparison } from '../types/repo.types'
import { describeError } from '../api/client'
import { useRefresh } from './refresh.state'

type Target = { owner: string; name: string }

/** Compares a non-default branch with the default: on a branch change and on throttled window focus, never on a timer. */
export function useBranchCompare(
  target: Ref<Target>,
  head: Ref<string | undefined>,
  read: (t: Target, head: string) => Promise<BranchComparison>,
) {
  const result = ref<BranchComparison | null>(null)
  const loading = ref(false)
  const error = ref('')

  async function load(): Promise<boolean> {
    const t = target.value
    const h = head.value
    if (!h) return true
    loading.value = result.value === null
    try {
      const r = await read(t, h)
      if (t !== target.value || h !== head.value) return true
      result.value = r
      error.value = ''
      return true
    } catch (e) {
      if (t !== target.value || h !== head.value) return true
      error.value = describeError(e)
      return false
    } finally {
      if (t === target.value && h === head.value) loading.value = false
    }
  }

  const poll = useRefresh(load, { focus: true })
  watch(
    [target, head],
    () => {
      result.value = null
      error.value = ''
      loading.value = false
      void poll.run()
    },
    { immediate: true },
  )

  return { result, loading, error }
}

export const compareChanges = (r: BranchComparison): BranchChange[] =>
  r.changes.map((c) => ({ path: c.path, kind: c.kind }))
