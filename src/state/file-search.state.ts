import { ref, watch } from 'vue'
import type { Ref, WatchSource } from 'vue'
import { describeError } from '../api/client'

/** Every file of a ref for Go to file, read on the first search and forgotten when a source changes. */
export function useFileSearch(read: () => Promise<string[]>, sources: WatchSource[]) {
  const files: Ref<string[] | undefined> = ref()
  const loading = ref(false)
  const error = ref('')
  let seq = 0

  async function search(query: string) {
    if (!query || loading.value || files.value) return
    const mine = ++seq
    loading.value = true
    error.value = ''
    try {
      const paths = await read()
      if (mine === seq) files.value = paths
    } catch (e) {
      if (mine === seq) error.value = describeError(e)
    } finally {
      if (mine === seq) loading.value = false
    }
  }

  watch(sources, () => {
    seq++
    files.value = undefined
    loading.value = false
    error.value = ''
  })

  return { files, loading, error, search }
}
