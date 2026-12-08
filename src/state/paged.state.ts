import { getCurrentInstance, inject, ref, watch } from 'vue'
import type { Ref, WatchSource } from 'vue'
import { ApiError, describeError } from '../api/client'
import { sessionKey } from './context.state'

export type PageOf<T> = { items: T[]; next: string | null }

/** Starts the list over now and whenever a source changes. */
export function reloadOn(
  list: { reset: () => void; load: () => Promise<void> },
  sources: WatchSource[],
) {
  watch(
    sources,
    () => {
      list.reset()
      void list.load()
    },
    { immediate: true },
  )
}

/** Cursor paging of one list. A newer request supersedes an older one, so a slow answer never lands late;
 *  `refresh` rereads the pages already loaded, so Load more survives an action. */
export function usePagedList<T>(read: (cursor: string | undefined) => Promise<PageOf<T>>) {
  const session = getCurrentInstance() ? inject(sessionKey, undefined) : undefined
  const items = ref<T[]>([]) as Ref<T[]>
  const next = ref<string | null>(null)
  const loaded = ref(false)
  const busy = ref(false)
  const error = ref('')
  /** The error behind `error`, for a caller that classifies it. */
  const failure = ref<unknown>(null)
  let seq = 0
  let pages = 0

  async function run(work: (mine: number) => Promise<void>) {
    const mine = ++seq
    busy.value = true
    error.value = ''
    failure.value = null
    try {
      await work(mine)
    } catch (e) {
      if (mine !== seq) return
      if (e instanceof ApiError && e.status === 401) session?.expire()
      failure.value = e
      error.value = describeError(e)
    } finally {
      if (mine === seq) busy.value = false
    }
  }

  const load = () =>
    run(async (mine) => {
      const page = await read(undefined)
      if (mine !== seq) return
      items.value = page.items
      next.value = page.next
      pages = 1
      loaded.value = true
    })

  const more = () => {
    const cursor = next.value
    if (!cursor || busy.value) return Promise.resolve()
    return run(async (mine) => {
      const page = await read(cursor)
      if (mine !== seq) return
      items.value = [...items.value, ...page.items]
      next.value = page.next
      pages++
    })
  }

  const refresh = () =>
    run(async (mine) => {
      const all: T[] = []
      let cursor: string | undefined
      let last: string | null = null
      let got = 0
      while (got < Math.max(pages, 1)) {
        const page = await read(cursor)
        got++
        all.push(...page.items)
        last = page.next
        if (!last) break
        cursor = last
      }
      if (mine !== seq) return
      items.value = all
      next.value = last
      pages = got
      loaded.value = true
    })

  /** Forgets the rows, e.g. when the list's filter or owner changes. */
  function reset() {
    seq++
    items.value = []
    next.value = null
    loaded.value = false
    busy.value = false
    error.value = ''
    failure.value = null
    pages = 0
  }

  return { items, next, loaded, busy, error, failure, load, more, refresh, reset }
}
