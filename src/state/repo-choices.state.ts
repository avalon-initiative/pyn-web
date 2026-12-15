import { computed, ref, type Ref } from 'vue'
import type { Schemas } from '../api/schema'

type RepoPage = Schemas['RepoPage']

/** Repositories for a picker, one page at a time; a search loads the rest so the picker filters all of them. */
export function useRepoChoices<T>(
  fetch: (after?: string) => Promise<RepoPage>,
  map: (r: RepoPage['repos'][number]) => T,
  attempt: (action: () => Promise<void>) => Promise<boolean>,
) {
  const items = ref<T[]>([]) as Ref<T[]>
  const cursor = ref<string>()
  const loading = ref(false)
  let generation = 0

  async function page() {
    const mine = generation
    loading.value = true
    try {
      const p = await fetch(cursor.value)
      if (mine !== generation) return
      items.value = [...items.value, ...p.repos.map(map)]
      cursor.value = p.next_after ?? undefined
    } finally {
      if (mine === generation) loading.value = false
    }
  }

  const reset = () => {
    generation++
    items.value = []
    cursor.value = undefined
    return attempt(page)
  }
  const more = () => (loading.value || !cursor.value ? undefined : attempt(page))
  const search = async (query: string) => {
    while (query && cursor.value && !loading.value) if (!(await attempt(page))) return
  }

  return { items, hasMore: computed(() => !!cursor.value), loading, reset, more, search }
}
