import { computed, ref } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import { ApiError } from '../api/client'
import { describeError } from './error.state'

export const NOTICES_SHOWN = 4
export const ACTIVITY_PAGE = 10

export interface Card<T> {
  data: Ref<T>
  loading: Ref<boolean>
  error: Ref<string>
  load: () => Promise<void>
}

/** One dashboard card's request: its own loading and error state, so one failure leaves the rest. */
export function useCard<T>(fetch: () => Promise<T>, initial: T, onExpired?: () => void): Card<T> {
  const data = ref(initial) as Ref<T>
  const loading = ref(true)
  const error = ref('')
  async function load() {
    error.value = ''
    try {
      data.value = await fetch()
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onExpired?.()
      error.value = describeError(e)
    } finally {
      loading.value = false
    }
  }
  return { data, loading, error, load }
}

export interface Page<T> {
  items: T[]
  next: number | null
}

export interface PagedCard<T> extends Card<T[]> {
  hasMore: ComputedRef<boolean>
  busy: Ref<boolean>
  more: () => Promise<void>
}

/** A card fed by a newest-first paged request; `more` appends the page older than the last one. */
export function usePagedCard<T>(
  fetch: (before?: number) => Promise<Page<T>>,
  onExpired?: () => void,
): PagedCard<T> {
  const next = ref<number | null>(null)
  const busy = ref(false)
  const card = useCard<T[]>(
    async () => {
      const page = await fetch()
      next.value = page.next
      return page.items
    },
    [],
    onExpired,
  )
  async function more() {
    if (next.value === null || busy.value) return
    busy.value = true
    card.error.value = ''
    try {
      const page = await fetch(next.value)
      card.data.value = [...card.data.value, ...page.items]
      next.value = page.next
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onExpired?.()
      card.error.value = describeError(e)
    } finally {
      busy.value = false
    }
  }
  return { ...card, hasMore: computed(() => next.value !== null), busy, more }
}
